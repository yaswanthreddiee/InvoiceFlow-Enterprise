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
      .set('Authorization', `Bearer ${empToken}`)
      .send({ customInvoiceCode: '001' });
    expect(finRes.status).toBe(200);
    expect(finRes.body.data.documentStatus).toBe('ISSUED');
    expect(finRes.body.data.invoiceNumber).toBe('INV-VIS-876001');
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

  it('enforces INV-VIS-876 + 3-char custom code uniqueness, omits Discount in PDF, formats custom customer cleanly, and enforces Paid validation', async () => {
    // 1. Saved draft does NOT consume an invoice number
    const draftOnly = await request(app)
      .post('/api/invoices')
      .set('Authorization', `Bearer ${empToken}`)
      .send({
        templateId: tourTemplateId,
        customCustomer: { name: 'yaswanth' },
        invoiceDate: '2026-12-18',
        placeOfSupplyCode: '37',
        dynamicFieldValues: {
          package_name: 'Goa Holiday Package',
          booking_reference: 'GOA-876-01',
          travel_departure_date: '2027-01-10',
          return_date: '2027-01-14',
          number_of_guests: 2,
          adults_count: 2,
        },
        items: [
          {
            itemName: 'Goa Holiday Package',
            description: 'Holiday Tour Package: Hotel Accommodation, Sightseeing, Guided Transfers & Meal Plan',
            hsnSac: '998552',
            quantity: 1,
            unit: 'PKG',
            unitPrice: 50000,
            gstRate: 5,
            isTaxInclusive: true,
          },
        ],
      });
    expect(draftOnly.status).toBe(201);
    expect(draftOnly.body.data.invoiceNumber).toBeNull();
    // Change 1: Custom customer address without street does NOT have leading comma
    expect(draftOnly.body.data.customerAddress).toBe('Andhra Pradesh');

    // Change 8: Reject invalid custom code lengths (< 3, > 3, invalid chars)
    for (const invalidCode of ['', 'AB', 'ABCD', 'A-1']) {
      const badCodeRes = await request(app)
        .post(`/api/invoices/${draftOnly.body.data.id}/finalize`)
        .set('Authorization', `Bearer ${empToken}`)
        .send({
          customInvoiceCode: invalidCode,
          initialPayment: {
            paymentStatus: 'PAID',
            amount: 50000,
            paymentMethod: 'UPI',
            paymentDate: '2026-12-18',
          },
        });
      expect(badCodeRes.status).toBe(422);
    }

    // Change 6: Cannot mark Paid with insufficient/zero payment amount
    const badPaidFin = await request(app)
      .post(`/api/invoices/${draftOnly.body.data.id}/finalize`)
      .set('Authorization', `Bearer ${empToken}`)
      .send({
        customInvoiceCode: 'ABC',
        initialPayment: {
          paymentStatus: 'PAID',
          amount: 1000,
          paymentMethod: 'UPI',
          paymentDate: '2026-12-18',
        },
      });
    expect(badPaidFin.status).toBe(422);

    // Finalize with lowercase 'abc' -> normalizes to uppercase INV-VIS-876ABC
    const fin1 = await request(app)
      .post(`/api/invoices/${draftOnly.body.data.id}/finalize`)
      .set('Authorization', `Bearer ${empToken}`)
      .send({
        customInvoiceCode: 'abc',
        initialPayment: {
          paymentStatus: 'PAID',
          amount: 50000,
          paymentMethod: 'UPI',
          transactionReference: 'UTR-VIS-ABC',
          paymentDate: '2026-12-18',
        },
      });
    expect(fin1.status).toBe(200);
    expect(fin1.body.data.invoiceNumber).toBe('INV-VIS-876ABC');
    expect(fin1.body.data.paymentStatus).toBe('PAID');
    expect(fin1.body.data.paidAmount).toBe(50000);
    expect(fin1.body.data.outstandingAmount).toBe(0);

    // Verify compiled PDF HTML has clean address, INV-VIS-876ABC, default description, and no Discount column
    const htmlRes = await pdfService.compileInvoiceHtml(fin1.body.data.id);
    expect(htmlRes.html).toContain('INV-VIS-876ABC');
    expect(htmlRes.html).toContain('Holiday Tour Package: Hotel Accommodation, Sightseeing, Guided Transfers &amp; Meal Plan');
    expect(htmlRes.html).toContain('yaswanth');
    expect(htmlRes.html).not.toContain(', Andhra Pradesh');
    expect(htmlRes.html).not.toContain('<th>Disc</th>');
    expect(htmlRes.html).not.toContain('<th>Discount</th>');

    // Verify complete invoice number appears in invoice history
    const listRes = await request(app).get('/api/invoices').set('Authorization', `Bearer ${empToken}`);
    expect(listRes.status).toBe(200);
    expect(listRes.body.data.some((inv: { invoiceNumber: string }) => inv.invoiceNumber === 'INV-VIS-876ABC')).toBe(true);

    // Change 8: Reject duplicate custom code ABC (409 Conflict) while accepting distinct X7P -> INV-VIS-876X7P
    const dupDraft = await request(app)
      .post('/api/invoices')
      .set('Authorization', `Bearer ${empToken}`)
      .send({
        templateId: tourTemplateId,
        customerId: localCustomerId,
        invoiceDate: '2026-12-18',
        placeOfSupplyCode: '29',
        dynamicFieldValues: {
          package_name: 'Duplicate Code Check',
          booking_reference: 'DUP-01',
          travel_departure_date: '2027-02-01',
          return_date: '2027-02-05',
          number_of_guests: 2,
          adults_count: 2,
        },
        items: [
          {
            itemName: 'Duplicate Code Check',
            hsnSac: '998552',
            quantity: 1,
            unit: 'PKG',
            unitPrice: 25000,
            gstRate: 5,
            isTaxInclusive: true,
          },
        ],
      });
    expect(dupDraft.status).toBe(201);

    const dupFin = await request(app)
      .post(`/api/invoices/${dupDraft.body.data.id}/finalize`)
      .set('Authorization', `Bearer ${empToken}`)
      .send({
        customInvoiceCode: 'ABC',
        initialPayment: {
          paymentStatus: 'PAID',
          amount: 25000,
          paymentMethod: 'UPI',
          paymentDate: '2026-12-18',
        },
      });
    expect(dupFin.status).toBe(409);

    // Concurrent finalization of same custom code -> only one succeeds, the other gets 409 Conflict
    const secondDraft = await request(app)
      .post('/api/invoices')
      .set('Authorization', `Bearer ${empToken}`)
      .send({
        templateId: tourTemplateId,
        customerId: localCustomerId,
        invoiceDate: '2026-12-18',
        placeOfSupplyCode: '29',
        dynamicFieldValues: {
          package_name: 'Concurrent Same Code',
          booking_reference: 'CONC-X7P',
          travel_departure_date: '2027-02-01',
          return_date: '2027-02-05',
          number_of_guests: 2,
          adults_count: 2,
        },
        items: [
          {
            itemName: 'Concurrent Same Code',
            hsnSac: '998552',
            quantity: 1,
            unit: 'PKG',
            unitPrice: 25000,
            gstRate: 5,
            isTaxInclusive: true,
          },
        ],
      });
    const [r1, r2] = await Promise.all([
      request(app)
        .post(`/api/invoices/${dupDraft.body.data.id}/finalize`)
        .set('Authorization', `Bearer ${empToken}`)
        .send({
          customInvoiceCode: 'x7p',
          initialPayment: { paymentStatus: 'PAID', amount: 25000, paymentMethod: 'UPI', paymentDate: '2026-12-18' },
        }),
      request(app)
        .post(`/api/invoices/${secondDraft.body.data.id}/finalize`)
        .set('Authorization', `Bearer ${empToken}`)
        .send({
          customInvoiceCode: 'X7P',
          initialPayment: { paymentStatus: 'PAID', amount: 25000, paymentMethod: 'UPI', paymentDate: '2026-12-18' },
        }),
    ]);
    const statuses = [r1.status, r2.status].sort();
    expect(statuses).toEqual([200, 409]);
    const winner = r1.status === 200 ? r1 : r2;
    expect(winner.body.data.invoiceNumber).toBe('INV-VIS-876X7P');

    // Previously generated invoice number INV-VIS-876ABC is preserved
    const prevInv = await request(app)
      .get(`/api/invoices/${fin1.body.data.id}`)
      .set('Authorization', `Bearer ${empToken}`);
    expect(prevInv.body.data.invoiceNumber).toBe('INV-VIS-876ABC');
  });

  it('supports atomic save-and-finalize with idempotency, creates 4 consecutive Paid invoices reliably, and blocks incomplete payments', async () => {
    const basePayload = {
      templateId: tourTemplateId,
      customCustomer: { name: 'Single Click Traveler', stateCode: '37', stateName: 'Andhra Pradesh' },
      invoiceDate: '2026-12-18',
      placeOfSupplyCode: '37',
      dynamicFieldValues: {
        package_name: 'Andaman Coral Escape',
        booking_reference: 'AND-101',
        travel_departure_date: '2027-03-01',
        return_date: '2027-03-06',
        number_of_guests: 2,
        adults_count: 2,
      },
      items: [
        {
          itemName: 'Andaman Coral Escape',
          description: 'Holiday Tour Package: Hotel Accommodation, Sightseeing, Guided Transfers & Meal Plan',
          hsnSac: '998552',
          quantity: 1,
          unit: 'PKG',
          unitPrice: 40000,
          gstRate: 5,
          isTaxInclusive: true,
        },
      ],
    };

    // TEST 4: Incomplete or UNPAID settlement on Tour Operator save-and-finalize must fail cleanly
    const unpaidReject = await request(app)
      .post('/api/invoices/save-and-finalize')
      .set('Authorization', `Bearer ${empToken}`)
      .send({
        ...basePayload,
        customInvoiceCode: 'P00',
        initialPayment: { paymentStatus: 'UNPAID', amount: 0, paymentMethod: 'CC' },
      });
    expect(unpaidReject.status).toBe(422);

    const shortPayReject = await request(app)
      .post('/api/invoices/save-and-finalize')
      .set('Authorization', `Bearer ${empToken}`)
      .send({
        ...basePayload,
        customInvoiceCode: 'P00',
        initialPayment: { paymentStatus: 'PAID', amount: 20000, paymentMethod: 'CC' },
      });
    expect(shortPayReject.status).toBe(422);

    // TEST 1, 2, 8: Concurrent / retried save-and-finalize with the same idempotencyKey creates ONLY 1 invoice & 1 payment
    const idempKey = 'fin-test-idemp-key-001';
    const [retryA, retryB] = await Promise.all([
      request(app)
        .post('/api/invoices/save-and-finalize')
        .set('Authorization', `Bearer ${empToken}`)
        .send({
          ...basePayload,
          customInvoiceCode: 'P01',
          idempotencyKey: idempKey,
          initialPayment: { paymentStatus: 'PAID', amount: 40000, paymentMethod: 'CC', paymentDate: '2026-12-18' },
        }),
      request(app)
        .post('/api/invoices/save-and-finalize')
        .set('Authorization', `Bearer ${empToken}`)
        .send({
          ...basePayload,
          customInvoiceCode: 'P01',
          idempotencyKey: idempKey,
          initialPayment: { paymentStatus: 'PAID', amount: 40000, paymentMethod: 'CC', paymentDate: '2026-12-18' },
        }),
    ]);
    expect(retryA.status).toBe(201);
    expect(retryB.status).toBe(201);
    expect(retryA.body.data.id).toBe(retryB.body.data.id);
    expect(retryA.body.data.invoiceNumber).toBe('INV-VIS-876P01');
    expect(retryA.body.data.documentStatus).toBe('ISSUED');
    expect(retryA.body.data.paymentStatus).toBe('PAID');
    expect(retryA.body.data.paidAmount).toBe(40000);
    expect(retryA.body.data.outstandingAmount).toBe(0);

    // Only 1 payment record exists for this invoice
    const pays = await request(app)
      .get(`/api/invoices/${retryA.body.data.id}/payments`)
      .set('Authorization', `Bearer ${empToken}`);
    expect(pays.status).toBe(200);
    expect(pays.body.data).toHaveLength(1);

    // TEST 3 & 7 & 9: 3 more consecutive invoices (total 4) all persist PAID cleanly and generate PDF
    for (const suffix of ['P02', 'P03', 'P04']) {
      const res = await request(app)
        .post('/api/invoices/save-and-finalize')
        .set('Authorization', `Bearer ${empToken}`)
        .send({
          ...basePayload,
          customInvoiceCode: suffix,
          idempotencyKey: `fin-test-idemp-${suffix}`,
          initialPayment: { paymentStatus: 'PAID', amount: 40000, paymentMethod: 'UPI', paymentDate: '2026-12-18' },
        });
      expect(res.status).toBe(201);
      expect(res.body.data.invoiceNumber).toBe(`INV-VIS-876${suffix}`);
      expect(res.body.data.paymentStatus).toBe('PAID');
      expect(res.body.data.paidAmount).toBe(40000);

      // Re-fetch persisted invoice (simulating details refresh)
      const fetched = await request(app)
        .get(`/api/invoices/${res.body.data.id}`)
        .set('Authorization', `Bearer ${empToken}`);
      expect(fetched.body.data.paymentStatus).toBe('PAID');
      expect(fetched.body.data.documentStatus).toBe('ISSUED');
    }

    // PDF generation succeeds for the atomically issued invoice
    const pdfRes = await request(app)
      .get(`/api/invoices/${retryA.body.data.id}/pdf`)
      .set('Authorization', `Bearer ${empToken}`);
    expect(pdfRes.status).toBe(200);
    const pdfBin = await request(app).get(pdfRes.body.data.downloadPath);
    expect(pdfBin.status).toBe(200);
    expect(Buffer.from(pdfBin.body).subarray(0, 4).toString()).toBe('%PDF');
  });

  it('enforces Tour Operator booking date rules (Return Date > Invoice Date & Travel Departure) on API requests', async () => {
    const baseInvalid = {
      templateId: tourTemplateId,
      customerId: localCustomerId,
      invoiceDate: '2026-12-18',
      placeOfSupplyCode: '29',
      items: [{ itemName: 'Date Rule Check', hsnSac: '998552', quantity: 1, unit: 'PKG', unitPrice: 15000, gstRate: 5, isTaxInclusive: true }],
    };

    // Return Date equal to Invoice Date -> rejected (422)
    const equalToInv = await request(app)
      .post('/api/invoices')
      .set('Authorization', `Bearer ${empToken}`)
      .send({
        ...baseInvalid,
        dynamicFieldValues: {
          package_name: 'Date Rule Check',
          booking_reference: 'DT-01',
          travel_departure_date: '2026-12-18',
          return_date: '2026-12-18',
          number_of_guests: 2,
          adults_count: 2,
        },
      });
    expect(equalToInv.status).toBe(422);

    // Return Date earlier than Invoice Date -> rejected (422)
    const beforeInv = await request(app)
      .post('/api/invoices')
      .set('Authorization', `Bearer ${empToken}`)
      .send({
        ...baseInvalid,
        dynamicFieldValues: {
          package_name: 'Date Rule Check',
          booking_reference: 'DT-02',
          travel_departure_date: '2026-12-19',
          return_date: '2026-12-17',
          number_of_guests: 2,
          adults_count: 2,
        },
      });
    expect(beforeInv.status).toBe(422);

    // Travel Departure earlier than Invoice Date -> rejected (422)
    const depBeforeInv = await request(app)
      .post('/api/invoices')
      .set('Authorization', `Bearer ${empToken}`)
      .send({
        ...baseInvalid,
        dynamicFieldValues: {
          package_name: 'Date Rule Check',
          booking_reference: 'DT-03',
          travel_departure_date: '2026-12-17',
          return_date: '2026-12-22',
          number_of_guests: 2,
          adults_count: 2,
        },
      });
    expect(depBeforeInv.status).toBe(422);

    // Valid dates: Invoice 2026-12-18, Departure 2026-12-20, Return 2026-12-24 -> succeeds (201)
    const validRes = await request(app)
      .post('/api/invoices')
      .set('Authorization', `Bearer ${empToken}`)
      .send({
        ...baseInvalid,
        dynamicFieldValues: {
          package_name: 'Date Rule Check',
          booking_reference: 'DT-04',
          travel_departure_date: '2026-12-20',
          return_date: '2026-12-24',
          number_of_guests: 2,
          adults_count: 2,
        },
      });
    expect(validRes.status).toBe(201);
  });

  it('supports Admin-only bulk draft deletion with dependent file cleanup, blocks employee deletion, and preserves issued invoices', async () => {
    const draftPayload = {
      templateId: tourTemplateId,
      customerId: localCustomerId,
      invoiceDate: '2026-12-18',
      placeOfSupplyCode: '29',
      dynamicFieldValues: {
        package_name: 'Disposable Draft Tour',
        booking_reference: 'DEL-01',
        travel_departure_date: '2026-12-20',
        return_date: '2026-12-23',
        number_of_guests: 2,
        adults_count: 2,
      },
      items: [{ itemName: 'Disposable Draft Tour', hsnSac: '998552', quantity: 1, unit: 'PKG', unitPrice: 12000, gstRate: 5, isTaxInclusive: true }],
    };

    const d1 = await request(app).post('/api/invoices').set('Authorization', `Bearer ${adminToken}`).send(draftPayload);
    const d2 = await request(app).post('/api/invoices').set('Authorization', `Bearer ${adminToken}`).send(draftPayload);
    expect(d1.status).toBe(201);
    expect(d2.status).toBe(201);
    const draftId1 = d1.body.data.id as string;
    const draftId2 = d2.body.data.id as string;

    // Generate a PDF on draft 1 to verify StoredFile cleanup on deletion
    const draftPdf = await request(app).get(`/api/invoices/${draftId1}/pdf`).set('Authorization', `Bearer ${adminToken}`);
    expect(draftPdf.status).toBe(200);
    const storedFileId = draftPdf.body.data.fileId as string;
    expect(storedFileId).toBeTruthy();

    // Also create an ISSUED invoice that must NOT be deleted by bulk-delete
    const issuedRes = await request(app)
      .post('/api/invoices/save-and-finalize')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        ...draftPayload,
        customInvoiceCode: 'Z99',
        idempotencyKey: 'bulk-del-issued-guard',
        initialPayment: { paymentStatus: 'PAID', amount: 12000, paymentMethod: 'UPI', paymentDate: '2026-12-18' },
      });
    expect(issuedRes.status).toBe(201);
    const issuedId = issuedRes.body.data.id as string;

    // Ordinary employee cannot bulk-delete drafts -> 403 FORBIDDEN
    const empDelete = await request(app)
      .post('/api/invoices/bulk-delete')
      .set('Authorization', `Bearer ${empToken}`)
      .send({ ids: [draftId1] });
    expect(empDelete.status).toBe(403);

    // Admin attempting to bulk-delete ONLY an issued invoice -> rejected (409)
    const issuedOnlyDel = await request(app)
      .post('/api/invoices/bulk-delete')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ ids: [issuedId] });
    expect(issuedOnlyDel.status).toBe(409);

    // Admin bulk-deletes both drafts (+ ignores issuedId safely in skipped) -> 200
    const adminBulkDel = await request(app)
      .post('/api/invoices/bulk-delete')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ ids: [draftId1, draftId2, issuedId] });
    expect(adminBulkDel.status).toBe(200);
    expect(adminBulkDel.body.data.deletedCount).toBe(2);
    expect(adminBulkDel.body.data.deletedIds).toEqual(expect.arrayContaining([draftId1, draftId2]));
    expect(adminBulkDel.body.data.skipped).toHaveLength(1);
    expect(adminBulkDel.body.data.skipped[0].id).toBe(issuedId);

    // Verify drafts & dependent StoredFile are removed, while Issued invoice & AuditLog remain intact
    const prisma = await getPrisma();
    expect(await prisma.invoice.findUnique({ where: { id: draftId1 } })).toBeNull();
    expect(await prisma.invoice.findUnique({ where: { id: draftId2 } })).toBeNull();
    expect(await prisma.storedFile.findUnique({ where: { id: storedFileId } })).toBeNull();
    const stillIssued = await prisma.invoice.findUnique({ where: { id: issuedId } });
    expect(stillIssued?.documentStatus).toBe('ISSUED');
    const delAudit = await prisma.auditLog.findFirst({ where: { action: 'BULK_DRAFT_INVOICES_DELETED' } });
    expect(delAudit).toBeTruthy();

    // Admin controlled bulk Void / Cancel on the issued invoice -> marks CANCELLED
    const bulkCancelRes = await request(app)
      .post('/api/invoices/bulk-cancel')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ ids: [issuedId], reason: 'Test void workflow for issued invoice' });
    expect(bulkCancelRes.status).toBe(200);
    expect(bulkCancelRes.body.data.cancelledCount).toBe(1);
    const afterCancel = await prisma.invoice.findUnique({ where: { id: issuedId } });
    expect(afterCancel?.documentStatus).toBe('CANCELLED');
  });
});
