import fs from 'node:fs/promises';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedDatabase } from '../../prisma/seed.js';
import { createApp } from '../app.js';
import { env } from '../config/env.js';
import { closeDb, getPrisma, initInMemoryTestDb } from '../db/prisma.js';
import { closePdfBrowser } from '../modules/pdf/pdf.service.js';

describe('Template Engine, Concurrency-Safe Invoice Lifecycle, Chromium PDF & Payments', () => {
  const app = createApp();
  let adminToken = '';
  let tmToken = '';
  let amToken = '';
  let empToken = '';
  let customerId = '';
  let productId = '';
  let customTemplateId = '';

  beforeAll(async () => {
    env.LOCAL_STORAGE_DIR = './.test-storage-private';
    const prisma = await initInMemoryTestDb();
    await seedDatabase(prisma);

    const login = async (email: string) => {
      const res = await request(app)
        .post('/api/auth/login')
        .send({ email, password: env.SEED_DEFAULT_PASSWORD });
      return res.body.data.accessToken as string;
    };

    adminToken = await login(env.SEED_DEFAULT_ADMIN_EMAIL);
    tmToken = await login('templates@apextech.in');
    amToken = await login('accounts@apextech.in');
    empToken = await login('operator@apextech.in');

    const custRes = await request(app).get('/api/customers').set('Authorization', `Bearer ${empToken}`);
    customerId = custRes.body.data[0].id;
    const prodRes = await request(app).get('/api/products').set('Authorization', `Bearer ${empToken}`);
    productId = prodRes.body.data[0].id;
  });

  afterAll(async () => {
    await closePdfBrowser();
    await closeDb();
    await fs.rm(path.resolve(process.cwd(), './.test-storage-private'), { recursive: true, force: true });
  });

  it('creates, validates, publishes, and versions a dynamic template without code changes', async () => {
    const createRes = await request(app)
      .post('/api/templates')
      .set('Authorization', `Bearer ${tmToken}`)
      .send({
        code: 'DYNAMIC_QA_V1',
        name: 'QA Dynamic Test Template',
        category: 'GST_TAX_INVOICE',
        supportsGst: true,
        defaultCurrency: 'INR',
        paperSize: 'A4',
        sections: [
          { sectionKey: 'party', title: 'Party Info', sectionType: 'STANDARD', displayOrder: 1, columns: 2 },
          { sectionKey: 'items', title: 'Items', sectionType: 'REPEATER', displayOrder: 2, columns: 1 },
        ],
        fields: [
          {
            sectionKey: 'party',
            fieldKey: 'customer_registration_type',
            label: 'Customer Type',
            fieldType: 'radio',
            isRequired: true,
            displayOrder: 1,
          },
          {
            sectionKey: 'party',
            fieldKey: 'buyer_gstin',
            label: 'Buyer GSTIN',
            fieldType: 'gstin',
            isRequired: true,
            displayOrder: 2,
            visibilityRule: {
              operator: 'AND',
              conditions: [{ field: 'customer_registration_type', op: 'eq', value: 'BUSINESS' }],
            },
          },
          { sectionKey: 'items', fieldKey: 'items', label: 'Line Items', fieldType: 'repeater', isRequired: true, displayOrder: 1 },
        ],
        calculations: [
          {
            calcKey: 'grand_total',
            formulaName: 'Grand Total',
            formulaType: 'GST_ENGINE',
            outputFieldKey: 'grandTotal',
            expressionAst: 'ROUND(taxableAmount + totalTaxAmount, 0)',
            executionOrder: 1,
          },
        ],
        pdfMappings: [
          { sourceKey: 'company.companyName', pdfElementId: 'blk_company', label: 'Company', isRequiredMapping: true },
          { sourceKey: 'customer.name', pdfElementId: 'blk_customer', label: 'Customer', isRequiredMapping: true },
        ],
      });

    expect(createRes.status).toBe(201);
    customTemplateId = createRes.body.data.id;

    // Publish template
    const pubRes = await request(app)
      .post(`/api/templates/${customTemplateId}/publish`)
      .set('Authorization', `Bearer ${tmToken}`)
      .send({ changeNote: 'Ready for billing' });
    expect(pubRes.status).toBe(200);
    expect(pubRes.body.data.status).toBe('PUBLISHED');

    // Dynamic form schema endpoint returns compiled schema + autofill
    const schemaRes = await request(app)
      .get(`/api/templates/${customTemplateId}/form-schema`)
      .set('Authorization', `Bearer ${empToken}`);
    expect(schemaRes.status).toBe(200);
    expect(schemaRes.body.data.fields).toHaveLength(3);
  });

  it('enforces conditional validation, concurrency-safe numbering, immutable snapshots, and generates real Chromium PDF', async () => {
    // 1. Create draft omitting required buyer_gstin when BUSINESS -> Finalize must fail 422
    const badDraft = await request(app)
      .post('/api/invoices')
      .set('Authorization', `Bearer ${empToken}`)
      .send({
        templateId: customTemplateId,
        customerId,
        invoiceDate: '2026-12-15',
        placeOfSupplyCode: '27',
        dynamicFieldValues: { customer_registration_type: 'BUSINESS' },
        items: [{ productId, itemName: 'ERP License', hsnSac: '998314', quantity: 1, unit: 'LIC', unitPrice: 10000, gstRate: 18 }],
      });
    expect(badDraft.status).toBe(201);

    const failFin = await request(app)
      .post(`/api/invoices/${badDraft.body.data.id}/finalize`)
      .set('Authorization', `Bearer ${empToken}`);
    expect(failFin.status).toBe(422);

    // 2. Fix conditional field and finalize
    await request(app)
      .put(`/api/invoices/${badDraft.body.data.id}`)
      .set('Authorization', `Bearer ${empToken}`)
      .send({
        templateId: customTemplateId,
        customerId,
        invoiceDate: '2026-12-15',
        placeOfSupplyCode: '27',
        dynamicFieldValues: { customer_registration_type: 'BUSINESS', buyer_gstin: '27AABCO5678E1Z2' },
        items: [{ productId, itemName: 'ERP License', hsnSac: '998314', quantity: 1, unit: 'LIC', unitPrice: 10000, gstRate: 18 }],
      });

    const finRes = await request(app)
      .post(`/api/invoices/${badDraft.body.data.id}/finalize`)
      .set('Authorization', `Bearer ${empToken}`);
    expect(finRes.status).toBe(200);
    expect(finRes.body.data.documentStatus).toBe('ISSUED');
    expect(finRes.body.data.invoiceNumber).toMatch(/^INV\/2026-27\/\d{4}$/);
    const issuedId = finRes.body.data.id as string;

    // 3. Issued invoice cannot be silently modified (409)
    const editIssued = await request(app)
      .put(`/api/invoices/${issuedId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        templateId: customTemplateId,
        customerId,
        invoiceDate: '2026-12-15',
        items: [{ itemName: 'Tampered', hsnSac: '9983', quantity: 1, unit: 'NOS', unitPrice: 1 }],
      });
    expect(editIssued.status).toBe(409);

    // 4. DB-level immutability trigger protects invoice_snapshots
    const prisma = await getPrisma();
    await expect(
      prisma.$executeRaw`UPDATE invoice_snapshots SET amount_in_words = 'Tampered' WHERE invoice_id = ${issuedId}::uuid`
    ).rejects.toThrow();

    // 5. Concurrent finalization of 4 drafts produces 4 distinct unique numbers
    const drafts = await Promise.all(
      [1, 2, 3, 4].map(() =>
        request(app)
          .post('/api/invoices')
          .set('Authorization', `Bearer ${empToken}`)
          .send({
            templateId: customTemplateId,
            customerId,
            invoiceDate: '2026-12-15',
            placeOfSupplyCode: '29',
            dynamicFieldValues: { customer_registration_type: 'INDIVIDUAL' },
            items: [{ itemName: 'Concurrent Item', hsnSac: '9983', quantity: 1, unit: 'NOS', unitPrice: 1000, gstRate: 18 }],
          })
      )
    );
    const finResults = await Promise.all(
      drafts.map((d) =>
        request(app)
          .post(`/api/invoices/${d.body.data.id}/finalize`)
          .set('Authorization', `Bearer ${empToken}`)
      )
    );
    const numbers = finResults.map((r) => r.body.data.invoiceNumber as string);
    expect(new Set(numbers).size).toBe(4);

    // 6. Real Playwright/Chromium PDF generation & signed private download
    const pdfMeta = await request(app)
      .get(`/api/invoices/${issuedId}/pdf`)
      .set('Authorization', `Bearer ${empToken}`);
    expect(pdfMeta.status).toBe(200);
    const downloadPath = pdfMeta.body.data.downloadPath as string;

    // Unsigned download blocked (401)
    const fileId = pdfMeta.body.data.fileId as string;
    const unsignedRes = await request(app).get(`/api/files/${fileId}/download`);
    expect(unsignedRes.status).toBe(401);

    // Signed download returns real %PDF binary
    const signedRes = await request(app).get(downloadPath);
    expect(signedRes.status).toBe(200);
    expect(signedRes.headers['content-type']).toContain('application/pdf');
    expect(Buffer.from(signedRes.body).subarray(0, 4).toString()).toBe('%PDF');

    // 7. Partial payment, over-outstanding rejection, full payment, reversal, and reports
    // Grand total of issuedId = 10000 + 18% IGST = 11800
    const badPay = await request(app)
      .post(`/api/invoices/${issuedId}/payments`)
      .set('Authorization', `Bearer ${amToken}`)
      .send({ paymentDate: '2026-12-15', amount: 25000, paymentMethod: 'UPI' });
    expect(badPay.status).toBe(422);

    const p1 = await request(app)
      .post(`/api/invoices/${issuedId}/payments`)
      .set('Authorization', `Bearer ${amToken}`)
      .send({ paymentDate: '2026-12-15', amount: 5000, paymentMethod: 'UPI', transactionReference: 'UPI-1' });
    expect(p1.status).toBe(201);

    const p2 = await request(app)
      .post(`/api/invoices/${issuedId}/payments`)
      .set('Authorization', `Bearer ${amToken}`)
      .send({ paymentDate: '2026-12-15', amount: 6800, paymentMethod: 'BANK_TRANSFER', transactionReference: 'NEFT-2' });
    expect(p2.status).toBe(201);

    const paidInv = await request(app).get(`/api/invoices/${issuedId}`).set('Authorization', `Bearer ${amToken}`);
    expect(paidInv.body.data.paymentStatus).toBe('PAID');
    expect(paidInv.body.data.outstandingAmount).toBe(0);

    // Receipt PDF generation
    const receiptRes = await request(app)
      .get(`/api/payments/${p1.body.data.id}/receipt`)
      .set('Authorization', `Bearer ${amToken}`);
    expect(receiptRes.status).toBe(200);
    const receiptFile = await request(app).get(receiptRes.body.data.downloadPath);
    expect(receiptFile.status).toBe(200);
    expect(Buffer.from(receiptFile.body).subarray(0, 4).toString()).toBe('%PDF');

    // Reverse p2 -> status returns to PARTIALLY_PAID
    const revRes = await request(app)
      .post(`/api/payments/${p2.body.data.id}/reverse`)
      .set('Authorization', `Bearer ${amToken}`)
      .send({ reason: 'Cheque/NEFT bounced' });
    expect(revRes.status).toBe(200);

    const afterRevInv = await request(app).get(`/api/invoices/${issuedId}`).set('Authorization', `Bearer ${amToken}`);
    expect(afterRevInv.body.data.paymentStatus).toBe('PARTIALLY_PAID');
    expect(afterRevInv.body.data.outstandingAmount).toBe(6800);

    // Sales & GST reports
    const salesRep = await request(app).get('/api/reports/sales').set('Authorization', `Bearer ${amToken}`);
    expect(salesRep.status).toBe(200);
    expect(salesRep.body.data.salesSummary.totalInvoiced).toBeGreaterThan(0);

    const gstRep = await request(app).get('/api/reports/gst').set('Authorization', `Bearer ${amToken}`);
    expect(gstRep.status).toBe(200);
    expect(gstRep.body.data.disclaimer).toContain('Operational summary');
  });
});
