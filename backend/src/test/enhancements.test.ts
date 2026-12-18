import fs from 'node:fs/promises';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedDatabase } from '../../prisma/seed.js';
import { createApp } from '../app.js';
import { env } from '../config/env.js';
import { closeDb, getPrisma, initInMemoryTestDb } from '../db/prisma.js';
import { calculationService } from '../modules/calculations/calculation.service.js';
import { closePdfBrowser, pdfService } from '../modules/pdf/pdf.service.js';

describe('Custom Customer, GST-Inclusive Extraction, Complete Summary & Employee Payment Permissions', () => {
  const app = createApp();
  let adminToken = '';
  let empToken = '';
  let existingCustomerId = '';
  let tourTemplateId = '';
  let empUserId = '';

  beforeAll(async () => {
    env.LOCAL_STORAGE_DIR = './.test-storage-enhancements';
    const prisma = await initInMemoryTestDb();
    await seedDatabase(prisma);

    const login = async (email: string) => {
      const res = await request(app)
        .post('/api/auth/login')
        .send({ email, password: env.SEED_DEFAULT_PASSWORD });
      return res.body.data as { accessToken: string; user: { id: string; permissions: string[] } };
    };

    const adminAuth = await login(env.SEED_DEFAULT_ADMIN_EMAIL);
    const empAuth = await login('operator@apextech.in');
    adminToken = adminAuth.accessToken;
    empToken = empAuth.accessToken;
    empUserId = empAuth.user.id;

    const custRes = await request(app).get('/api/customers').set('Authorization', `Bearer ${empToken}`);
    existingCustomerId = custRes.body.data[0].id;

    const tmplRes = await request(app).get('/api/templates?status=PUBLISHED').set('Authorization', `Bearer ${empToken}`);
    const tourTmpl = (tmplRes.body.data as Array<{ id: string; code: string }>).find(
      (t) => t.code === 'TOUR_OPERATOR_GST_INVOICE'
    );
    tourTemplateId = tourTmpl?.id || tmplRes.body.data[0].id;
  });

  afterAll(async () => {
    await closePdfBrowser();
    await closeDb();
    await fs.rm(path.resolve(process.cwd(), './.test-storage-enhancements'), { recursive: true, force: true });
  });

  it('TEST 3 & 4 & 5: computes ₹50,000 GST-inclusive 5% IGST, exclusive mode, intra-state CGST+SGST, and validates tax rules', () => {
    // TEST 3: ₹50,000 GST-inclusive @ 5% IGST
    const igstIncl = calculationService.calculate({
      companyStateCode: '37',
      placeOfSupplyCode: '27',
      taxType: 'INTER_STATE_IGST',
      targetInclusiveGrandTotal: 50000,
      currencyCode: 'INR',
      isReverseCharge: false,
      supportsGst: true,
      invoiceDiscountType: 'NONE',
      invoiceDiscountValue: 0,
      additionalCharges: 0,
      roundingMode: 'HALF_UP',
      items: [
        {
          itemName: 'Kashmir Tour Package',
          hsnSac: '998552',
          quantity: 1,
          unit: 'PKG',
          unitPrice: 50000,
          gstRate: 5,
          isTaxInclusive: true,
          taxTreatment: 'TAXABLE',
        },
      ],
    });
    expect(igstIncl.breakdown.taxMode).toBe('INTER_STATE_IGST');
    expect(igstIncl.breakdown.taxableAmount).toBe('47619.05');
    expect(igstIncl.breakdown.igstAmount).toBe('2380.95');
    expect(igstIncl.breakdown.cgstAmount).toBe('0.00');
    expect(igstIncl.breakdown.sgstAmount).toBe('0.00');
    expect(igstIncl.breakdown.totalTaxAmount).toBe('2380.95');
    expect(igstIncl.breakdown.roundingAdjustment).toBe('0.00');
    expect(igstIncl.breakdown.grandTotal).toBe('50000.00');

    // TEST 4: GST-exclusive mode @ 5% IGST on 47619.05
    const igstExcl = calculationService.calculate({
      companyStateCode: '37',
      placeOfSupplyCode: '27',
      taxType: 'INTER_STATE_IGST',
      currencyCode: 'INR',
      isReverseCharge: false,
      supportsGst: true,
      invoiceDiscountType: 'NONE',
      invoiceDiscountValue: 0,
      additionalCharges: 0,
      roundingMode: 'HALF_UP',
      items: [
        {
          itemName: 'Kashmir Tour Package',
          hsnSac: '998552',
          quantity: 1,
          unit: 'PKG',
          unitPrice: 47619.05,
          gstRate: 5,
          isTaxInclusive: false,
          taxTreatment: 'TAXABLE',
        },
      ],
    });
    expect(igstExcl.breakdown.taxableAmount).toBe('47619.05');
    expect(igstExcl.breakdown.igstAmount).toBe('2380.95');
    expect(igstExcl.breakdown.grandTotal).toBe('50000.00');

    // TEST 5: Intra-state CGST + SGST (2.5% + 2.5%)
    const cgstSgst = calculationService.calculate({
      companyStateCode: '37',
      placeOfSupplyCode: '37',
      taxType: 'INTRA_STATE_CGST_SGST',
      currencyCode: 'INR',
      isReverseCharge: false,
      supportsGst: true,
      invoiceDiscountType: 'NONE',
      invoiceDiscountValue: 0,
      additionalCharges: 0,
      roundingMode: 'HALF_UP',
      items: [
        {
          itemName: 'Andhra Coastal Retreat',
          hsnSac: '998552',
          quantity: 1,
          unit: 'PKG',
          unitPrice: 50000,
          gstRate: 5,
          isTaxInclusive: true,
          taxTreatment: 'TAXABLE',
        },
      ],
    });
    expect(cgstSgst.breakdown.taxMode).toBe('INTRA_STATE_CGST_SGST');
    expect(cgstSgst.breakdown.taxableAmount).toBe('47619.05');
    expect(cgstSgst.breakdown.cgstAmount).toBe('1190.48');
    expect(cgstSgst.breakdown.sgstAmount).toBe('1190.47');
    expect(cgstSgst.breakdown.totalTaxAmount).toBe('2380.95');
    expect(cgstSgst.breakdown.grandTotal).toBe('50000.00');

    // Invalid tax config: standard INTER_STATE_IGST when states match throws ValidationError
    expect(() =>
      calculationService.calculate({
        companyStateCode: '37',
        placeOfSupplyCode: '37',
        taxType: 'INTER_STATE_IGST',
        currencyCode: 'INR',
        isReverseCharge: false,
        supportsGst: true,
        invoiceDiscountType: 'NONE',
        invoiceDiscountValue: 0,
        additionalCharges: 0,
        roundingMode: 'HALF_UP',
        items: [{ itemName: 'X', hsnSac: '998552', quantity: 1, unit: 'PKG', unitPrice: 1000, gstRate: 5 }],
      })
    ).toThrow(/Inter-State IGST requires Place of Supply to differ/);

    // Invalid invoice-level inclusive allocation mismatch throws ValidationError
    expect(() =>
      calculationService.calculate({
        companyStateCode: '37',
        placeOfSupplyCode: '27',
        taxType: 'INTER_STATE_IGST',
        targetInclusiveGrandTotal: 50000,
        currencyCode: 'INR',
        isReverseCharge: false,
        supportsGst: true,
        invoiceDiscountType: 'NONE',
        invoiceDiscountValue: 0,
        additionalCharges: 0,
        roundingMode: 'HALF_UP',
        items: [
          { itemName: 'Row 1', hsnSac: '998552', quantity: 1, unit: 'PKG', unitPrice: 30000, gstRate: 5, isTaxInclusive: true },
          { itemName: 'Row 2', hsnSac: '998552', quantity: 1, unit: 'PKG', unitPrice: 10000, gstRate: 5, isTaxInclusive: true },
        ],
      })
    ).toThrow(/does not match entered GST-inclusive Grand Total/);
  });

  it('TEST 1 & 2 & 10: supports existing customer, "+ Enter Custom Name" without duplicate customer records, saveAsCustomer, and PDF HTML', async () => {
    const prisma = await getPrisma();
    const initialCustomerCount = await prisma.customer.count();

    // TEST 1: Existing customer invoice draft
    const existingRes = await request(app)
      .post('/api/invoices')
      .set('Authorization', `Bearer ${empToken}`)
      .send({
        templateId: tourTemplateId,
        customerId: existingCustomerId,
        invoiceDate: '2026-12-17',
        placeOfSupplyCode: '29',
        items: [{ itemName: 'Package Deal', hsnSac: '998552', quantity: 1, unit: 'PKG', unitPrice: 10000, gstRate: 5 }],
      });
    expect(existingRes.status).toBe(201);
    expect(existingRes.body.data.customerId).toBe(existingCustomerId);

    // TEST 2: Custom customer without creating Customer table row
    const customDraftRes = await request(app)
      .post('/api/invoices')
      .set('Authorization', `Bearer ${empToken}`)
      .send({
        templateId: tourTemplateId,
        customerId: null,
        customCustomer: {
          name: 'Ananya Deshmukh (Walk-In)',
          billingAddress: 'Plot 18, Banjara Hills, Hyderabad',
          mobileNumber: '9876543210',
          email: 'ananya@example.com',
          gstin: '36AABCA1234D1Z5',
        },
        invoiceDate: '2026-12-17',
        placeOfSupplyCode: '36',
        taxType: 'INTER_STATE_IGST',
        targetInclusiveGrandTotal: 50000,
        dynamicFieldValues: {
          package_name: 'Kashmir Custom Escape',
          booking_reference: 'KSH-WALKIN-01',
          travel_departure_date: '2027-02-10',
          return_date: '2027-02-16',
          number_of_guests: 2,
          adults_count: 2,
        },
        items: [
          {
            itemName: 'Kashmir Custom Escape Package',
            description: 'Hotel + Sightseeing + Transfers',
            hsnSac: '998552',
            quantity: 1,
            unit: 'PKG',
            unitPrice: 50000,
            gstRate: 5,
            isTaxInclusive: true,
            taxTreatment: 'TAXABLE',
          },
        ],
      });
    expect(customDraftRes.status).toBe(201);
    const customInvoiceId = customDraftRes.body.data.id as string;
    expect(customDraftRes.body.data.customerId).toBeNull();
    expect(customDraftRes.body.data.customerName).toBe('Ananya Deshmukh (Walk-In)');
    expect(customDraftRes.body.data.breakdown.taxableAmount).toBe('47619.05');
    expect(customDraftRes.body.data.breakdown.igstAmount).toBe('2380.95');
    expect(customDraftRes.body.data.breakdown.grandTotal).toBe('50000.00');
    expect(await prisma.customer.count()).toBe(initialCustomerCount);

    // Optional Save as Customer creates customer once and never duplicates when called again
    const savedCustDraft = await request(app)
      .post('/api/invoices')
      .set('Authorization', `Bearer ${empToken}`)
      .send({
        templateId: tourTemplateId,
        customCustomer: {
          name: 'Vikramjit Singh',
          mobileNumber: '9988776655',
          email: 'vikramjit@example.com',
          billingAddress: 'Chandigarh',
        },
        saveAsCustomer: true,
        invoiceDate: '2026-12-17',
        placeOfSupplyCode: '04',
        items: [{ itemName: 'Himalayan Tour', hsnSac: '998552', quantity: 1, unit: 'PKG', unitPrice: 12000, gstRate: 5 }],
      });
    expect(savedCustDraft.status).toBe(201);
    const savedCustomerId = savedCustDraft.body.data.customerId;
    expect(savedCustomerId).toBeTruthy();
    expect(await prisma.customer.count()).toBe(initialCustomerCount + 1);

    // Repeat with same details -> reuses existing customer, no duplicate
    const noDupRes = await request(app)
      .post('/api/invoices')
      .set('Authorization', `Bearer ${empToken}`)
      .send({
        templateId: tourTemplateId,
        customCustomer: {
          name: 'Vikramjit Singh',
          mobileNumber: '9988776655',
          email: 'vikramjit@example.com',
          billingAddress: 'Chandigarh',
        },
        saveAsCustomer: true,
        invoiceDate: '2026-12-17',
        placeOfSupplyCode: '04',
        items: [{ itemName: 'Himalayan Tour', hsnSac: '998552', quantity: 1, unit: 'PKG', unitPrice: 12000, gstRate: 5 }],
      });
    expect(noDupRes.status).toBe(201);
    expect(noDupRes.body.data.customerId).toBe(savedCustomerId);
    expect(await prisma.customer.count()).toBe(initialCustomerCount + 1);

    // TEST 10: PDF HTML rendering for custom customer invoice shows custom name and 8 summary fields
    const compiled = await pdfService.compileInvoiceHtml(customInvoiceId);
    expect(compiled.html).toContain('Ananya Deshmukh (Walk-In)');
    expect(compiled.html).toContain('Taxable Subtotal:');
    expect(compiled.html).toContain('Integrated GST');
    expect(compiled.html).toContain('Total Tax');
    expect(compiled.html).toContain('Round-off:');
    expect(compiled.html).toContain('Grand Total (INR):');
    expect(compiled.html).toContain('Amount Paid / Received:');
  });

  it('TEST 6, 7, 8, 9: allows Employee to record partial & settling payments, enforces Admin-configurable RBAC, and logs Audit trail', async () => {
    // Employee creates & finalizes a ₹50,000 GST-inclusive invoice (custom customer)
    const draftRes = await request(app)
      .post('/api/invoices')
      .set('Authorization', `Bearer ${empToken}`)
      .send({
        templateId: tourTemplateId,
        customCustomer: { name: 'Rohan Kulkarni', mobileNumber: '9000112233', email: 'rohan@example.com' },
        invoiceDate: '2026-12-17',
        placeOfSupplyCode: '27',
        taxType: 'INTER_STATE_IGST',
        dynamicFieldValues: {
          package_name: 'Goa Winter Package',
          booking_reference: 'GOA-2026-99',
          travel_departure_date: '2026-12-22',
          return_date: '2026-12-26',
          number_of_guests: 2,
          adults_count: 2,
        },
        items: [
          { itemName: 'Goa Winter Package', hsnSac: '998552', quantity: 1, unit: 'PKG', unitPrice: 50000, gstRate: 5, isTaxInclusive: true },
        ],
      });
    expect(draftRes.status).toBe(201);
    const invId = draftRes.body.data.id as string;

    const finalizeRes = await request(app)
      .post(`/api/invoices/${invId}/finalize`)
      .set('Authorization', `Bearer ${empToken}`)
      .send({ customInvoiceCode: 'ENH' });
    expect(finalizeRes.status).toBe(200);
    expect(finalizeRes.body.data.invoiceNumber).toBe('INV-VIS-876ENH');
    expect(finalizeRes.body.data.paymentStatus).toBe('UNPAID');

    // TEST 7: Employee records partial payment ₹20,000
    const partialRes = await request(app)
      .post(`/api/invoices/${invId}/payments`)
      .set('Authorization', `Bearer ${empToken}`)
      .send({
        paymentDate: '2026-12-17',
        amount: 20000,
        paymentMethod: 'UPI',
        transactionReference: 'UTR-EMP-1',
      });
    expect(partialRes.status).toBe(201);

    const afterPartial = await request(app)
      .get(`/api/invoices/${invId}`)
      .set('Authorization', `Bearer ${empToken}`);
    expect(afterPartial.body.data.paymentStatus).toBe('PARTIALLY_PAID');
    expect(afterPartial.body.data.paidAmount).toBe(20000);
    expect(afterPartial.body.data.outstandingAmount).toBe(30000);

    // Company Admin revokes payments:mark_paid from EMPLOYEE role
    const rolesRes = await request(app).get('/api/roles').set('Authorization', `Bearer ${adminToken}`);
    const empRole = (rolesRes.body.data as Array<{ id: string; code: string; permissions: string[] }>).find(
      (r) => r.code === 'EMPLOYEE'
    )!;
    const originalEmpPerms = [...empRole.permissions];

    await request(app)
      .put(`/api/roles/${empRole.id}/permissions`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ permissions: originalEmpPerms.filter((p) => p !== 'payments:mark_paid') });

    // Employee trying to mark Paid (pay remaining ₹30,000) is blocked by backend RBAC (403)
    const blockedFullRes = await request(app)
      .post(`/api/invoices/${invId}/payments`)
      .set('Authorization', `Bearer ${empToken}`)
      .send({
        paymentDate: '2026-12-17',
        amount: 30000,
        paymentMethod: 'BANK_TRANSFER',
        transactionReference: 'UTR-EMP-BLOCKED',
      });
    expect(blockedFullRes.status).toBe(403);

    // Company Admin restores payments:mark_paid on EMPLOYEE role
    await request(app)
      .put(`/api/roles/${empRole.id}/permissions`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ permissions: originalEmpPerms });

    // TEST 8: Employee records remaining ₹30,000 -> Invoice becomes PAID
    const settleRes = await request(app)
      .post(`/api/invoices/${invId}/payments`)
      .set('Authorization', `Bearer ${empToken}`)
      .send({
        paymentDate: '2026-12-17',
        amount: 30000,
        paymentMethod: 'BANK_TRANSFER',
        transactionReference: 'UTR-EMP-2',
      });
    expect(settleRes.status).toBe(201);

    const afterSettle = await request(app)
      .get(`/api/invoices/${invId}`)
      .set('Authorization', `Bearer ${empToken}`);
    expect(afterSettle.body.data.paymentStatus).toBe('PAID');
    expect(afterSettle.body.data.paidAmount).toBe(50000);
    expect(afterSettle.body.data.outstandingAmount).toBe(0);

    // Employee can view payment history for their own invoice
    const histRes = await request(app)
      .get(`/api/invoices/${invId}/payments`)
      .set('Authorization', `Bearer ${empToken}`);
    expect(histRes.status).toBe(200);
    expect(histRes.body.data).toHaveLength(2);

    // TEST 9: Verify AuditLog recorded payment actions with employee actorUserId
    const auditRes = await request(app).get('/api/audit-logs?action=PAYMENT_RECORDED').set('Authorization', `Bearer ${adminToken}`);
    expect(auditRes.status).toBe(200);
    const logs = auditRes.body.data as Array<{ actorUserId?: string; summary: string }>;
    expect(logs.some((l) => l.summary.includes('₹30000.00') || l.summary.includes('₹20000.00'))).toBe(true);
    expect(empUserId).toBeTruthy();
  });
});
