import fs from 'node:fs/promises';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedDatabase } from '../../prisma/seed.js';
import { createApp } from '../app.js';
import { env } from '../config/env.js';
import { closeDb, initInMemoryTestDb } from '../db/prisma.js';
import { calculationService } from '../modules/calculations/calculation.service.js';
import { closePdfBrowser } from '../modules/pdf/pdf.service.js';

describe('Master Prompt 4 — Workflows, Financial Edge Cases, Security, Multi-page PDF & Backup/Restore', () => {
  const app = createApp();
  let adminToken = '';
  let amToken = '';
  let empToken = '';
  let employeeRoleId = '';
  let templateId = '';
  let customerId = '';

  beforeAll(async () => {
    env.LOCAL_STORAGE_DIR = './.test-storage-mp4';
    const prisma = await initInMemoryTestDb();
    await seedDatabase(prisma);

    const login = async (email: string) => {
      const res = await request(app)
        .post('/api/auth/login')
        .send({ email, password: env.SEED_DEFAULT_PASSWORD });
      return res.body.data.accessToken as string;
    };

    adminToken = await login(env.SEED_DEFAULT_ADMIN_EMAIL);
    amToken = await login('accounts@apextech.in');
    empToken = await login('operator@apextech.in');

    const rolesRes = await request(app).get('/api/roles').set('Authorization', `Bearer ${adminToken}`);
    employeeRoleId = rolesRes.body.data.find((r: { code: string }) => r.code === 'EMPLOYEE').id;

    const tmplRes = await request(app).get('/api/templates').set('Authorization', `Bearer ${empToken}`);
    const stdTmpl = tmplRes.body.data.find((t: { code: string }) => t.code === 'GST_TAX_B2B_V1') ?? tmplRes.body.data[0];
    templateId = stdTmpl.id;

    const custRes = await request(app).get('/api/customers').set('Authorization', `Bearer ${empToken}`);
    customerId = custRes.body.data[0].id;
  });

  afterAll(async () => {
    await closePdfBrowser();
    await closeDb();
    await fs.rm(path.resolve(process.cwd(), './.test-storage-mp4'), { recursive: true, force: true });
  });

  it('Workflow A: Admin provisions employee, configures role permissions, and deactivates user revoking session', async () => {
    const empRes = await request(app)
      .post('/api/employees')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        employeeId: 'EMP-QA-901',
        name: 'Priya QA',
        email: 'priya.qa@apextech.in',
        department: 'Billing',
        designation: 'Billing Associate',
        roleId: employeeRoleId,
        initialPassword: 'StrongUser@2026',
      });
    expect(empRes.status).toBe(201);
    const newEmpId = empRes.body.data.id as string;

    // New employee logs in
    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'priya.qa@apextech.in', password: 'StrongUser@2026' });
    expect(loginRes.status).toBe(200);
    const priyaToken = loginRes.body.data.accessToken as string;

    // Permitted: templates gallery; Denied: audit logs
    expect((await request(app).get('/api/templates').set('Authorization', `Bearer ${priyaToken}`)).status).toBe(200);
    expect((await request(app).get('/api/audit-logs').set('Authorization', `Bearer ${priyaToken}`)).status).toBe(403);

    // Admin deactivates employee -> existing token immediately rejected (401)
    const deactRes = await request(app)
      .put(`/api/employees/${newEmpId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'INACTIVE' });
    expect(deactRes.status).toBe(200);

    const postDeact = await request(app).get('/api/templates').set('Authorization', `Bearer ${priyaToken}`);
    expect(postDeact.status).toBe(401);
  });

  it('Financial & GST Edge Cases: mixed rates, decimal qty, high value, zero rate, invalid inputs', () => {
    // Mixed GST rates (5%, 12%, 18%, 28%) + decimal quantity + high value
    const mixed = calculationService.calculate({
      companyStateCode: '29',
      placeOfSupplyCode: '29',
      currencyCode: 'INR',
      isReverseCharge: false,
      supportsGst: true,
      invoiceDiscountType: 'NONE',
      invoiceDiscountValue: 0,
      additionalCharges: 125.5,
      roundingMode: 'HALF_UP',
      items: [
        { itemName: 'Grain 5%', hsnSac: '1001', quantity: 2.375, unit: 'KG', unitPrice: 120.4, gstRate: 5 },
        { itemName: 'Device 12%', hsnSac: '8517', quantity: 1, unit: 'NOS', unitPrice: 1000000, gstRate: 12 },
        { itemName: 'Exempt Book', hsnSac: '4901', quantity: 10, unit: 'PCS', unitPrice: 0, gstRate: 0, taxTreatment: 'EXEMPT' },
        { itemName: 'Small Fractional', hsnSac: '9983', quantity: 1, unit: 'NOS', unitPrice: 0.01, gstRate: 18 },
      ],
    });
    expect(Number(mixed.breakdown.grandTotal)).toBeGreaterThan(1120000);
    expect(mixed.breakdown.cgstAmount).toBe(mixed.breakdown.sgstAmount);

    // Invalid inputs rejected
    expect(() =>
      calculationService.calculate({
        companyStateCode: '29',
        placeOfSupplyCode: '29',
        currencyCode: 'INR',
        isReverseCharge: false,
        supportsGst: true,
        invoiceDiscountType: 'PERCENT',
        invoiceDiscountValue: 150,
        additionalCharges: 0,
        roundingMode: 'HALF_UP',
        items: [{ itemName: 'Item', hsnSac: '9983', quantity: 1, unit: 'NOS', unitPrice: 100 }],
      })
    ).toThrow(/invalid invoice-level discount/i);

    expect(() =>
      calculationService.calculate({
        companyStateCode: '29',
        placeOfSupplyCode: '29',
        currencyCode: 'INR',
        isReverseCharge: false,
        supportsGst: true,
        invoiceDiscountType: 'NONE',
        invoiceDiscountValue: 0,
        additionalCharges: 0,
        roundingMode: 'HALF_UP',
        items: [{ itemName: 'Item', hsnSac: '9983', quantity: 0, unit: 'NOS', unitPrice: 100 }],
      })
    ).toThrow(/quantity must be positive/i);
  });

  it('Security & Multi-Page PDF: rejects disguised upload, verifies honest SMTP disabled response, generates 30-item multi-page PDF', async () => {
    // Disguised text uploaded as application/pdf must fail magic-byte check (422)
    const badUpload = await request(app)
      .post('/api/files/upload')
      .set('Authorization', `Bearer ${empToken}`)
      .attach('file', Buffer.from('NOT_A_REAL_PDF_SCRIPT'), {
        filename: 'fake.pdf',
        contentType: 'application/pdf',
      });
    expect(badUpload.status).toBe(422);

    // Create 30-item invoice with long descriptions -> finalize -> render multi-page PDF
    const manyItems = Array.from({ length: 30 }).map((_, idx) => ({
      itemName: `Enterprise Compliance Line Item #${idx + 1}`,
      description: 'Extended detailed specification covering multi-line wrapping, HSN compliance, and tabular pagination across pages.',
      hsnSac: '998314',
      quantity: idx + 1,
      unit: 'NOS',
      unitPrice: 1250,
      gstRate: idx % 2 === 0 ? 18 : 12,
    }));

    const draftRes = await request(app)
      .post('/api/invoices')
      .set('Authorization', `Bearer ${empToken}`)
      .send({
        templateId,
        customerId,
        invoiceDate: '2026-12-15',
        placeOfSupplyCode: '27',
        dynamicFieldValues: { customer_registration_type: 'BUSINESS', buyer_gstin: '27AABCO5678E1Z2', enable_shipping: false },
        items: manyItems,
      });
    expect(draftRes.status).toBe(201);

    const finRes = await request(app)
      .post(`/api/invoices/${draftRes.body.data.id}/finalize`)
      .set('Authorization', `Bearer ${empToken}`);
    expect(finRes.status).toBe(200);

    const pdfMeta = await request(app)
      .get(`/api/invoices/${draftRes.body.data.id}/pdf`)
      .set('Authorization', `Bearer ${empToken}`);
    expect(pdfMeta.status).toBe(200);

    const pdfBin = await request(app).get(pdfMeta.body.data.downloadPath);
    expect(pdfBin.status).toBe(200);
    expect(Buffer.from(pdfBin.body).subarray(0, 4).toString()).toBe('%PDF');
    expect(Buffer.from(pdfBin.body).length).toBeGreaterThan(15000);

    // Email share without SMTP configured returns honest 503 (never fake success)
    const shareRes = await request(app)
      .post(`/api/invoices/${draftRes.body.data.id}/share`)
      .set('Authorization', `Bearer ${empToken}`)
      .send({ email: 'client@example.com' });
    expect(shareRes.status).toBe(503);
    expect(shareRes.body.error.code).toBe('SMTP_NOT_CONFIGURED');

    // Audit logs never expose passwords or secret keys
    const auditRes = await request(app).get('/api/audit-logs').set('Authorization', `Bearer ${adminToken}`);
    expect(auditRes.status).toBe(200);
    const serialized = JSON.stringify(auditRes.body.data);
    expect(serialized).not.toContain(env.SEED_DEFAULT_PASSWORD);
    expect(serialized).not.toContain('StrongUser@2026');
    expect(serialized).not.toContain(env.JWT_ACCESS_SECRET);

    // Cancelled invoice excluded from sales report totals
    const preCancelSales = (await request(app).get('/api/reports/sales').set('Authorization', `Bearer ${amToken}`)).body.data.salesSummary.totalInvoiced;
    await request(app)
      .post(`/api/invoices/${draftRes.body.data.id}/cancel`)
      .set('Authorization', `Bearer ${amToken}`)
      .send({ reason: 'Test void verification' });
    const postCancelSales = (await request(app).get('/api/reports/sales').set('Authorization', `Bearer ${amToken}`)).body.data.salesSummary.totalInvoiced;
    expect(postCancelSales).toBeLessThan(preCancelSales);
  });

  it('Database Backup & Restore Verification: dumps PostgreSQL data directory and restores cleanly into separate DB', async () => {
    const pgSource = new PGlite();
    await pgSource.waitReady;
    const ddl = await fs.readFile(path.resolve(process.cwd(), 'src/db/migrations/0001_init_schema.sql'), 'utf8');
    await pgSource.exec(ddl);
    await pgSource.query(
      `INSERT INTO roles (code, name, is_system) VALUES ('TEST_ROLE', 'Backup Test Role', true)`
    );
    const dumpBlob = await pgSource.dumpDataDir('none');
    await pgSource.close();

    // Restore into a completely fresh PostgreSQL instance
    const pgRestored = new PGlite({ loadDataDir: dumpBlob });
    await pgRestored.waitReady;
    const rows = await pgRestored.query<{ code: string; name: string }>(
      `SELECT code, name FROM roles WHERE code = 'TEST_ROLE'`
    );
    expect(rows.rows).toHaveLength(1);
    expect(rows.rows[0].name).toBe('Backup Test Role');
    await pgRestored.close();
  });
});
