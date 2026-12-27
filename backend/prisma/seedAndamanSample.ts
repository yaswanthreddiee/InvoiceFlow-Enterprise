import { type PrismaClient } from '@prisma/client';
import { closeDb, getPrisma } from '../src/db/prisma.js';
import { calculationService } from '../src/modules/calculations/calculation.service.js';
import {
  ANDAMAN_DEFAULT_TERMS,
  ANDAMAN_TEMPLATE_CODE,
  seedAndamanTemplate,
} from '../src/modules/templates/andamanTemplateDef.js';
import { seedDatabase } from './seed.js';

export const ANDAMAN_SAMPLE_INVOICE_NUMBER = 'INV-VIS-876718';

/**
 * Seeds the reusable Andaman Tour Operator template and creates the sample
 * invoice (INV-VIS-876718 for Prudhvi) strictly in a local/test database.
 */
export async function seedAndamanSampleInvoice(prisma: PrismaClient) {
  await seedDatabase(prisma);

  const tmUser = await prisma.user.findFirst({
    where: { role: { code: { in: ['TEMPLATE_MANAGER', 'COMPANY_ADMIN'] } }, deletedAt: null },
  });
  const actorUser =
    (await prisma.user.findFirst({
      where: { role: { code: 'COMPANY_ADMIN' }, deletedAt: null },
    })) || tmUser;

  if (!tmUser || !actorUser) {
    throw new Error('Required admin/template manager user not found');
  }

  const template = await seedAndamanTemplate(prisma, tmUser.id);
  const refreshedTemplate = await prisma.template.findUniqueOrThrow({
    where: { id: template.id },
  });
  if (!refreshedTemplate.activeVersionId) {
    throw new Error(`Active version missing on ${ANDAMAN_TEMPLATE_CODE}`);
  }

  // Upsert sample customer Prudhvi (local/test only)
  const prudhvi = await prisma.customer.upsert({
    where: { customerCode: 'CUST-ANDAMAN-PRUDHVI' },
    update: {
      name: 'Prudhvi',
      customerType: 'B2C',
      mobileNumber: '+91 8142255544',
      billingAddress:
        '170/02/38, Shivaji Colony, Garacharama, Sri Vijaya Puram, Andaman and Nicobar Islands 744105',
      stateCode: '37',
      stateName: 'Andhra Pradesh',
      pinCode: '744105',
      isArchived: false,
      deletedAt: null,
    },
    create: {
      customerCode: 'CUST-ANDAMAN-PRUDHVI',
      name: 'Prudhvi',
      customerType: 'B2C',
      mobileNumber: '+91 8142255544',
      billingAddress:
        '170/02/38, Shivaji Colony, Garacharama, Sri Vijaya Puram, Andaman and Nicobar Islands 744105',
      stateCode: '37',
      stateName: 'Andhra Pradesh',
      pinCode: '744105',
    },
  });

  const existing = await prisma.invoice.findUnique({
    where: { invoiceNumber: ANDAMAN_SAMPLE_INVOICE_NUMBER },
  });
  if (existing) {
    return {
      templateId: refreshedTemplate.id,
      customerId: prudhvi.id,
      invoiceId: existing.id,
      invoiceNumber: existing.invoiceNumber,
      created: false,
    };
  }

  // Calculate intra-state AP (37) so CGST 2.5% + SGST 2.5% matches the Andaman reference sample accurately.
  const calc = calculationService.calculate({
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
        itemName:
          'Andaman Islands Escorted Group Tour: Port Blair & Havelock Radhanagar Catamaran – 1 night accommodation (2 × Super Deluxe rooms, 6 Adults).',
        description: '',
        hsnSac: '998552',
        quantity: 1,
        unit: 'DAYS',
        unitPrice: 25000,
        discountType: 'NONE',
        discountValue: 0,
        gstRate: 5,
        taxTreatment: 'TAXABLE',
        isTaxInclusive: true,
      },
    ],
  });

  const created = await prisma.invoice.create({
    data: {
      invoiceNumber: ANDAMAN_SAMPLE_INVOICE_NUMBER,
      templateId: refreshedTemplate.id,
      templateVersionId: refreshedTemplate.activeVersionId,
      customerId: prudhvi.id,
      createdById: actorUser.id,
      documentStatus: 'DRAFT',
      paymentStatus: 'UNPAID',
      invoiceDate: new Date('2026-11-23'),
      dueDate: new Date('2026-12-08'),
      placeOfSupplyCode: '37',
      isReverseCharge: false,
      currencyCode: 'INR',
      exchangeRate: 1,
      invoiceDiscountType: 'NONE',
      invoiceDiscountValue: 0,
      subtotalAmount: Number(calc.breakdown.subtotalAmount),
      discountAmount: Number(calc.breakdown.discountAmount),
      taxableAmount: Number(calc.breakdown.taxableAmount),
      cgstAmount: Number(calc.breakdown.cgstAmount),
      sgstAmount: Number(calc.breakdown.sgstAmount),
      igstAmount: Number(calc.breakdown.igstAmount),
      utgstAmount: Number(calc.breakdown.utgstAmount),
      additionalCharges: Number(calc.breakdown.additionalCharges),
      roundingAdjustment: Number(calc.breakdown.roundingAdjustment),
      grandTotal: Number(calc.breakdown.grandTotal),
      paidAmount: 0,
      outstandingAmount: Number(calc.breakdown.grandTotal),
      dynamicFieldValues: {
        booking_reference: '#AV-630079',
        country_of_residence: 'India',
        package_name: 'Andaman Islands Escorted Group Tour: Port Blair & Havelock Radhanagar Catamaran',
        package_contact_number: '+91 8142255544',
        sac_code: '998552',
        checkin_datetime: '8 December 2026, 12:00 PM',
        checkout_datetime: '9 December 2026, 11:00 AM',
        travel_dates: '8–9 December 2026',
        number_of_days: 1,
        rate_per_day: 25000,
        number_of_nights: 1,
        number_of_rooms: 2,
        room_type: 'Super Deluxe',
        number_of_adults: 6,
        has_children_extra_beds: false,
        children_extra_beds: '0 / 0',
        buyer_gstin: '37AABCV8500F1Z2 / AABCV8500F',
        payment_channel: 'Credit Card (CC)',
        transaction_references: '630116096778, 630117108207',
        settlement_bank_account: 'HDFC Bank A/C 50200112126581',
        tour_name: 'Andaman Islands',
        package_includes: '1 night / 2 × Super Deluxe rooms; 6 adults.',
        guest_details: '6 Adults (Lead: Prudhvi)',
        room_information: '2 × Super Deluxe rooms',
      },
      notes: 'Sample Andaman Tour Operator GST Tax Invoice (local/test environment only).',
      termsAndConditions: ANDAMAN_DEFAULT_TERMS,
      items: {
        create: calc.items.map((item, idx) => ({
          productId: item.productId || null,
          lineOrder: idx + 1,
          itemName: item.itemName,
          description: item.description ?? null,
          hsnSac: item.hsnSac,
          quantity: item.quantity,
          unit: item.unit,
          unitPrice: item.unitPrice,
          discountType: item.discountType,
          discountValue: item.discountValue,
          discountAmount: item.discountAmount,
          gstRate: item.gstRate,
          taxTreatment: item.taxTreatment,
          isTaxInclusive: item.isTaxInclusive,
          taxableAmount: item.taxableAmount,
          cgstAmount: item.cgstAmount,
          sgstAmount: item.sgstAmount,
          igstAmount: item.igstAmount,
          utgstAmount: item.utgstAmount,
          lineTotal: item.lineTotal,
          customColumns: {},
        })),
      },
    },
  });

  return {
    templateId: refreshedTemplate.id,
    customerId: prudhvi.id,
    invoiceId: created.id,
    invoiceNumber: created.invoiceNumber,
    created: true,
    breakdown: calc.breakdown,
  };
}

const isDirectRun = process.argv[1]?.includes('seedAndamanSample');
if (isDirectRun) {
  const dbUrl = process.env.DATABASE_URL || '';
  if (dbUrl.includes('.neon.tech') && process.env.USE_EMBEDDED_PG !== 'true') {
    console.error(
      'ABORTED: Refusing to seed sample Andaman invoice into a remote Neon database. Use local/embedded PG only.'
    );
    process.exit(1);
  }
  getPrisma()
    .then((prisma) => seedAndamanSampleInvoice(prisma))
    .then((res) => {
      console.log('SEED_ANDAMAN_SAMPLE_RESULT:', JSON.stringify(res, null, 2));
      return closeDb();
    })
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('Seed Andaman sample failed:', err);
      process.exit(1);
    });
}
