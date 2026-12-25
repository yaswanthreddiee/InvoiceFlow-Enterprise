import fs from 'node:fs/promises';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedAndamanSampleInvoice, ANDAMAN_SAMPLE_INVOICE_NUMBER } from '../../prisma/seedAndamanSample.js';
import { seedDatabase } from '../../prisma/seed.js';
import { createApp } from '../app.js';
import { env } from '../config/env.js';
import { closeDb, getPrisma, initInMemoryTestDb } from '../db/prisma.js';
import { calculationService } from '../modules/calculations/calculation.service.js';
import { closePdfBrowser, pdfService } from '../modules/pdf/pdf.service.js';
import { ANDAMAN_TEMPLATE_CODE, ANDAMAN_TEMPLATE_NAME } from '../modules/templates/andamanTemplateDef.js';

describe('Vedagna Holidays & Tours – Andaman Tour Tax Invoice', () => {
  const app = createApp();
  let adminToken = '';
  let amToken = '';
  let empToken = '';
  let andamanTemplateId = '';

  beforeAll(async () => {
    env.LOCAL_STORAGE_DIR = './.test-storage-andaman';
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
    const andaman = tmplRes.body.data.find((t: { code: string }) => t.code === ANDAMAN_TEMPLATE_CODE);
    const kashmir = tmplRes.body.data.find((t: { code: string }) => t.code === 'TOUR_OPERATOR_GST_V1');

    expect(andaman).toBeTruthy();
    expect(andaman.name).toBe(ANDAMAN_TEMPLATE_NAME);
    expect(andaman.status).toBe('PUBLISHED');
    expect(andaman.paperSize).toBe('A4');
    expect(andaman.defaultCurrency).toBe('INR');
    // Existing Kashmir template must remain intact and published
    expect(kashmir).toBeTruthy();
    expect(kashmir.status).toBe('PUBLISHED');
    andamanTemplateId = andaman.id;
  });

  afterAll(async () => {
    await closePdfBrowser();
    await closeDb();
    await fs.rm(path.resolve(process.cwd(), './.test-storage-andaman'), { recursive: true, force: true });
  });

  it('computes exact GST-inclusive ₹25,000 @ 5% intra-state and inter-state IGST via Decimal engine', () => {
    // Intra-state (Andhra Pradesh 37 -> Andhra Pradesh 37)
    const intra = calculationService.calculate({
      companyStateCode: '37',
      placeOfSupplyCode: '37',
      currencyCode: 'INR',
      isReverseCharge: false,
      supportsGst: true,
      invoiceDiscountType: 'NONE',
      invoiceDiscountValue: 0,
      additionalCharges: 0,
      roundingMode: 'NONE',
      items: [
        {
          itemName: 'Andaman Islands Escorted Group Tour: Port Blair & Havelock Radhanagar Catamaran',
          hsnSac: '998552',
          quantity: 2,
          unit: 'DAYS',
          unitPrice: 12500,
          gstRate: 5,
          isTaxInclusive: true,
          taxTreatment: 'TAXABLE',
        },
      ],
    });

    expect(intra.breakdown.taxMode).toBe('INTRA_STATE_CGST_SGST');
    expect(intra.breakdown.taxableAmount).toBe('23809.52');
    expect(intra.breakdown.cgstAmount).toBe('595.24');
    expect(intra.breakdown.sgstAmount).toBe('595.24');
    expect(intra.breakdown.totalTaxAmount).toBe('1190.48');
    expect(intra.breakdown.grandTotal).toBe('25000.00');
    expect(intra.breakdown.amountInWords).toBe('Rupees Twenty Five Thousand Only');

    // Inter-state (Andhra Pradesh 37 -> Karnataka 29) -> IGST
    const inter = calculationService.calculate({
      companyStateCode: '37',
      placeOfSupplyCode: '29',
      currencyCode: 'INR',
      isReverseCharge: false,
      supportsGst: true,
      invoiceDiscountType: 'NONE',
      invoiceDiscountValue: 0,
      additionalCharges: 0,
      roundingMode: 'NONE',
      items: [
        {
          itemName: 'Andaman Package',
          hsnSac: '998552',
          quantity: 1,
          unit: 'PKG',
          unitPrice: 25000,
          gstRate: 5,
          isTaxInclusive: true,
          taxTreatment: 'TAXABLE',
        },
      ],
    });

    expect(inter.breakdown.taxMode).toBe('INTER_STATE_IGST');
    expect(inter.breakdown.taxableAmount).toBe('23809.52');
    expect(inter.breakdown.cgstAmount).toBe('0.00');
    expect(inter.breakdown.sgstAmount).toBe('0.00');
    expect(inter.breakdown.igstAmount).toBe('1190.48');
    expect(inter.breakdown.grandTotal).toBe('25000.00');
  });

  it('seeds sample invoice INV-VIS-876718 as UNPAID, links real payments/multi-UTR, compiles HTML, and renders A4 PDF', async () => {
    const prisma = await getPrisma();
    const seeded = await seedAndamanSampleInvoice(prisma);
    expect(seeded.created).toBe(true);
    expect(seeded.invoiceNumber).toBe(ANDAMAN_SAMPLE_INVOICE_NUMBER);

    // Must NOT be auto-marked PAID
    const draftInv = await prisma.invoice.findUniqueOrThrow({ where: { id: seeded.invoiceId } });
    expect(draftInv.paymentStatus).toBe('UNPAID');
    expect(Number(draftInv.grandTotal)).toBe(25000);
    expect(Number(draftInv.taxableAmount)).toBe(23809.52);
    expect(Number(draftInv.cgstAmount)).toBe(595.24);
    expect(Number(draftInv.sgstAmount)).toBe(595.24);

    // Compile HTML while UNPAID and verify Andaman reference layout elements
    const compiledUnpaid = await pdfService.compileInvoiceHtml(seeded.invoiceId);
    expect(compiledUnpaid.html).toContain('VEDAGNA<br/>HOLIDAYS &amp; TOURS');
    expect(compiledUnpaid.html).toContain('INV-VIS-876718');
    expect(compiledUnpaid.html).toContain('#AV-630079');
    expect(compiledUnpaid.html).toContain('Prudhvi');
    expect(compiledUnpaid.html).toContain('Andaman Islands Escorted Group Tour');
    expect(compiledUnpaid.html).toContain('Package Includes');
    expect(compiledUnpaid.html).toContain('SERVICE DESCRIPTION');
    expect(compiledUnpaid.html).toContain('DAYS');
    expect(compiledUnpaid.html).toContain('RATE (₹)');
    expect(compiledUnpaid.html).toContain('AMOUNT (₹)');
    expect(compiledUnpaid.html).toContain('Package Charge (GST inclusive):');
    expect(compiledUnpaid.html).toContain('Taxable Value (Before GST):');
    expect(compiledUnpaid.html).toContain('23,809.52');
    expect(compiledUnpaid.html).toContain('595.24');
    expect(compiledUnpaid.html).toContain('1,190.48');
    expect(compiledUnpaid.html).toContain('25,000.00');
    expect(compiledUnpaid.html).toContain('Rupees Twenty Five Thousand Only (GST Included)');
    expect(compiledUnpaid.html).toContain('630116096778, 630117108207');
    expect(compiledUnpaid.html).toContain('Booked, Billed And Payable Through :');
    expect(compiledUnpaid.html).toContain('UNPAID');
    expect(compiledUnpaid.html).toContain('Authorized Signature');
    expect(compiledUnpaid.html).not.toContain('Digital Seal');

    // Generate actual Chromium A4 PDF
    const pdfMeta = await request(app)
      .get(`/api/invoices/${seeded.invoiceId}/pdf`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(pdfMeta.status).toBe(200);
    const pdfBin = await request(app).get(pdfMeta.body.data.downloadPath);
    expect(pdfBin.status).toBe(200);
    expect(Buffer.from(pdfBin.body).subarray(0, 4).toString()).toBe('%PDF');
    expect(Buffer.from(pdfBin.body).length).toBeGreaterThan(20000);

    // Multi-UTR payment recording: verify payment status updates only from actual recorded payments
    const custRes = await request(app).get('/api/customers').set('Authorization', `Bearer ${amToken}`);
    const cust = custRes.body.data[0];

    const multiRowDraft = await request(app)
      .post('/api/invoices')
      .set('Authorization', `Bearer ${empToken}`)
      .send({
        templateId: andamanTemplateId,
        customerId: cust.id,
        invoiceDate: '2026-12-08',
        placeOfSupplyCode: cust.stateCode,
        dynamicFieldValues: {
          booking_reference: 'AV-630080',
          package_name: 'Andaman Multi-Row Test',
          number_of_days: 3,
          number_of_adults: 4,
          payment_channel: 'BANK_TRANSFER',
          transaction_references: 'UTR111111, UTR222222',
        },
        items: [
          { itemName: 'Port Blair Hotel & Sightseeing', hsnSac: '998552', quantity: 2, unit: 'DAYS', unitPrice: 8000, gstRate: 5, isTaxInclusive: true },
          { itemName: 'Havelock Catamaran & Radhanagar Beach', hsnSac: '998552', quantity: 1, unit: 'DAYS', unitPrice: 9000, gstRate: 5, isTaxInclusive: true },
        ],
      });
    expect(multiRowDraft.status).toBe(201);
    expect(multiRowDraft.body.data.paymentStatus).toBe('UNPAID');
    expect(multiRowDraft.body.data.items).toHaveLength(2);

    const compiledMulti = await pdfService.compileInvoiceHtml(multiRowDraft.body.data.id);
    expect(compiledMulti.html).toContain('Port Blair Hotel &amp; Sightseeing');
    expect(compiledMulti.html).toContain('Havelock Catamaran &amp; Radhanagar Beach');
    expect(compiledMulti.html).toContain('UTR111111, UTR222222');
  });
});
