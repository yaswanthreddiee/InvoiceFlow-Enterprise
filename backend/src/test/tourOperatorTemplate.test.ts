import fs from 'node:fs/promises';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedDatabase } from '../../prisma/seed.js';
import { createApp } from '../app.js';
import { env } from '../config/env.js';
import { closeDb, initInMemoryTestDb } from '../db/prisma.js';
import { calculationService } from '../modules/calculations/calculation.service.js';
import { closePdfBrowser, pdfService } from '../modules/pdf/pdf.service.js';

describe('Tour Operator GST Tax Invoice Template & Lifecycle', () => {
  const app = createApp();
  let adminToken = '';
  let amToken = '';
  let empToken = '';
  let tourTemplateId = '';
  let localCustomerId = '';

  beforeAll(async () => {
    env.LOCAL_STORAGE_DIR = './.test-storage-tour';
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

    const tmplRes = await request(app).get('/api/templates').set('Authorization', `Bearer ${empToken}`);
    const tourTmpl = tmplRes.body.data.find((t: { code: string }) => t.code === 'TOUR_OPERATOR_GST_V1');
    expect(tourTmpl).toBeTruthy();
    tourTemplateId = tourTmpl.id;

    // Select intra-state Karnataka customer so CGST+SGST applies cleanly
    const custRes = await request(app).get('/api/customers').set('Authorization', `Bearer ${empToken}`);
    const kaCust = custRes.body.data.find((c: { stateCode: string }) => c.stateCode === '29') ?? custRes.body.data[0];
    localCustomerId = kaCust.id;
  });

  afterAll(async () => {
    await closePdfBrowser();
    await closeDb();
    await fs.rm(path.resolve(process.cwd(), './.test-storage-tour'), { recursive: true, force: true });
  });

  it('computes 5% tax-inclusive Tour Package and mixed-rate IGST accurately via Decimal calculation engine', () => {
    // 1. ₹50,000 tax-inclusive @ 5% intra-state (2.5% CGST + 2.5% SGST)
    const resIntra = calculationService.calculate({
      companyStateCode: '37',
      placeOfSupplyCode: '37',
      currencyCode: 'INR',
      isReverseCharge: false,
      supportsGst: true,
      invoiceDiscountType: 'NONE',
      invoiceDiscountValue: 0,
      additionalCharges: 0,
      roundingMode: 'HALF_UP',
      items: [
        {
          itemName: 'Kashmir Honeymoon Special',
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

    expect(resIntra.breakdown.taxMode).toBe('INTRA_STATE_CGST_SGST');
    expect(resIntra.breakdown.taxableAmount).toBe('47619.05');
    expect(Number(resIntra.breakdown.cgstAmount)).toBeCloseTo(1190.48, 2);
    expect(Number(resIntra.breakdown.totalTaxAmount)).toBeCloseTo(2380.95, 2);
    expect(resIntra.breakdown.grandTotal).toBe('50000.00');

    // 2. Inter-state multi-row (5% tour package + 18% add-on concierge) -> IGST
    const resInter = calculationService.calculate({
      companyStateCode: '29',
      placeOfSupplyCode: '27',
      currencyCode: 'INR',
      isReverseCharge: false,
      supportsGst: true,
      invoiceDiscountType: 'NONE',
      invoiceDiscountValue: 0,
      additionalCharges: 500,
      roundingMode: 'HALF_UP',
      items: [
        { itemName: 'Holiday Package', hsnSac: '998552', quantity: 1, unit: 'PKG', unitPrice: 40000, gstRate: 5 },
        { itemName: 'Airport VIP Transfer', hsnSac: '998559', quantity: 2, unit: 'TRP', unitPrice: 2500, gstRate: 18 },
      ],
    });
    expect(resInter.breakdown.taxMode).toBe('INTER_STATE_IGST');
    expect(resInter.breakdown.taxableAmount).toBe('45000.00');
    expect(resInter.breakdown.igstAmount).toBe('2900.00'); // 2000 + 900
    expect(resInter.breakdown.cgstAmount).toBe('0.00');
    expect(resInter.breakdown.grandTotal).toBe('48400.00');
  });

  it('creates, validates conditional booking fields, finalizes, records payment, and generates A4 multi-row Tour Operator PDF', async () => {
    // Update company bank & default SAC via admin so Section A/F reflect company profile
    await request(app)
      .put('/api/company')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        invoiceDefaults: { defaultSacCode: '998552', roundingMode: 'HALF_UP' },
      });

    // Conditional rule validation check: has_children=true without children_count must reject on FINALIZE (422)
    const badDraft = await request(app)
      .post('/api/invoices')
      .set('Authorization', `Bearer ${empToken}`)
      .send({
        templateId: tourTemplateId,
        customerId: localCustomerId,
        invoiceDate: '2026-11-01',
        placeOfSupplyCode: '29',
        dynamicFieldValues: {
          package_name: 'Kashmir Honeymoon Special: Dal Lake Luxury Houseboat & Gulmarg Snow Wonderland',
          booking_reference: '#AV-630086',
          travel_departure_date: '2027-01-17',
          return_date: '2027-01-23',
          number_of_guests: 3,
          adults_count: 2,
          has_children: true,
        },
        items: [
          {
            itemName: 'Kashmir Honeymoon Special: Dal Lake Luxury Houseboat & Gulmarg Snow Wonderland',
            description: 'Holiday Tour Package: Hotel Accommodation, Sightseeing, Guided Transfers & Meal Plan',
            hsnSac: '998552',
            quantity: 1,
            unit: 'PKG',
            unitPrice: 50000,
            gstRate: 5,
            isTaxInclusive: true,
          },
          {
            itemName: 'Gondola Phase II Cable Car & Shikara Sunset Cruise',
            description: 'Guided Gondola priority tickets and private Shikara excursion',
            hsnSac: '998552',
            quantity: 2,
            unit: 'PAX',
            unitPrice: 2000,
            gstRate: 5,
            isTaxInclusive: false,
          },
        ],
      });
    expect(badDraft.status).toBe(201);

    const failFin = await request(app)
      .post(`/api/invoices/${badDraft.body.data.id}/finalize`)
      .set('Authorization', `Bearer ${empToken}`);
    expect(failFin.status).toBe(422);

    // Fix conditional field & finalize
    const updRes = await request(app)
      .put(`/api/invoices/${badDraft.body.data.id}`)
      .set('Authorization', `Bearer ${empToken}`)
      .send({
        templateId: tourTemplateId,
        customerId: localCustomerId,
        invoiceDate: '2026-11-01',
        placeOfSupplyCode: '29',
        dynamicFieldValues: {
          package_name: 'Kashmir Honeymoon Special: Dal Lake Luxury Houseboat & Gulmarg Snow Wonderland',
          booking_reference: '#AV-630086',
          travel_departure_date: '2027-01-17',
          return_date: '2027-01-23',
          number_of_guests: 3,
          adults_count: 2,
          has_children: true,
          children_count: 1,
          reconciliation_channel: 'CC',
        },
        items: [
          {
            itemName: 'Kashmir Honeymoon Special: Dal Lake Luxury Houseboat & Gulmarg Snow Wonderland',
            description: 'Holiday Tour Package: Hotel Accommodation, Sightseeing, Guided Transfers & Meal Plan',
            hsnSac: '998552',
            quantity: 1,
            unit: 'PKG',
            unitPrice: 50000,
            gstRate: 5,
            isTaxInclusive: true,
          },
          {
            itemName: 'Gondola Phase II Cable Car & Shikara Sunset Cruise',
            description: 'Guided Gondola priority tickets and private Shikara excursion',
            hsnSac: '998552',
            quantity: 2,
            unit: 'PAX',
            unitPrice: 2000,
            gstRate: 5,
            isTaxInclusive: false,
          },
        ],
        termsAndConditions: '1. Tax invoice issued under Tour Operator Services (SAC 998552) as per GST rules.\n2. This is an authentic computer-generated GST tax invoice.',
      });
    expect(updRes.status).toBe(200);

    const finRes = await request(app)
      .post(`/api/invoices/${badDraft.body.data.id}/finalize`)
      .set('Authorization', `Bearer ${empToken}`);
    expect(finRes.status).toBe(200);
    expect(finRes.body.data.documentStatus).toBe('ISSUED');
    const invoiceId = finRes.body.data.id as string;
    const grandTotal = finRes.body.data.breakdown.grandTotal;

    // Record full payment so PDF shows PAID ✓ and Amount Paid
    const payRes = await request(app)
      .post(`/api/invoices/${invoiceId}/payments`)
      .set('Authorization', `Bearer ${amToken}`)
      .send({
        paymentDate: '2026-11-01',
        amount: Number(grandTotal),
        paymentMethod: 'CARD',
        transactionReference: 'CC-TOUR-8812',
      });
    expect(payRes.status).toBe(201);

    // Inspect compiled HTML for Tour Operator sections & columns
    const compiled = await pdfService.compileInvoiceHtml(invoiceId);
    expect(compiled.html).toContain('BOOKING &amp; ITINERARY SUMMARY:');
    expect(compiled.html).toContain('#AV-630086');
    expect(compiled.html).toContain('Service Description');
    expect(compiled.html).toContain('SAC Code');
    expect(compiled.html).toContain('Taxable Value');
    expect(compiled.html).toContain('Official Bank Payment &amp; Settlement Details:');
    expect(compiled.html).toContain('PAID ✓');
    expect(compiled.html).toContain('[Digital Seal &amp; Signature]');
    // Unapplicable IGST must be omitted for intra-state invoice
    expect(compiled.html).not.toContain('Integrated GST (IGST');

    // Generate actual Chromium A4 PDF
    const pdfMeta = await request(app)
      .get(`/api/invoices/${invoiceId}/pdf`)
      .set('Authorization', `Bearer ${empToken}`);
    expect(pdfMeta.status).toBe(200);
    const pdfBin = await request(app).get(pdfMeta.body.data.downloadPath);
    expect(pdfBin.status).toBe(200);
    expect(Buffer.from(pdfBin.body).subarray(0, 4).toString()).toBe('%PDF');
    expect(Buffer.from(pdfBin.body).length).toBeGreaterThan(20000);
  });
});
