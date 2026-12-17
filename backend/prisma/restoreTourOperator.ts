import { Prisma, type PrismaClient } from '@prisma/client';
import { closeDb, getPrisma } from '../src/db/prisma.js';
import { calculationService } from '../src/modules/calculations/calculation.service.js';
import { seedDatabase } from './seed.js';

export const TOUR_OPERATOR_BLOCKS = [
  { id: 'blk_logo', type: 'COMPANY_LOGO', label: 'Company Logo', visible: true, order: 1, zone: 'HEADER', alignment: 'left', widthPercent: 20 },
  { id: 'blk_company', type: 'COMPANY_DETAILS', label: 'Company Details', visible: true, order: 2, zone: 'HEADER', alignment: 'left', widthPercent: 50 },
  { id: 'blk_title', type: 'INVOICE_TITLE', label: 'Invoice Title', visible: true, order: 3, zone: 'HEADER', alignment: 'right', widthPercent: 30, styleVariant: 'PILL_BADGE', customText: 'TAX INVOICE' },
  { id: 'blk_meta', type: 'INVOICE_METADATA', label: 'Invoice Metadata', visible: true, order: 4, zone: 'HEADER', alignment: 'right', widthPercent: 30 },
  { id: 'blk_customer', type: 'CUSTOMER_DETAILS', label: 'Customer Details', visible: true, order: 5, zone: 'BODY', alignment: 'left', widthPercent: 50, styleVariant: 'PANEL_MUTED', customText: 'BILLED TO (CLIENT / CUSTOMER):' },
  {
    id: 'blk_booking',
    type: 'DYNAMIC_PANEL',
    label: 'Booking & Itinerary Summary',
    visible: true,
    order: 6,
    zone: 'BODY',
    alignment: 'left',
    widthPercent: 50,
    styleVariant: 'PANEL_MUTED',
    customText: 'BOOKING & ITINERARY SUMMARY:',
    mappedFieldKeys: [
      'package_name',
      'booking_reference',
      'travel_departure_date',
      'return_date',
      'number_of_guests',
      'adults_count',
      'children_count',
    ],
  },
  { id: 'blk_table', type: 'PRODUCT_TABLE', label: 'Service Details Table', visible: true, order: 7, zone: 'BODY', alignment: 'left', widthPercent: 100, styleVariant: 'PANEL_MUTED' },
  { id: 'blk_pay', type: 'PAYMENT_DETAILS', label: 'Official Bank Payment Details', visible: true, order: 8, zone: 'BODY', alignment: 'left', widthPercent: 50, styleVariant: 'PANEL_ACCENT', customText: 'Official Bank Payment & Settlement Details:' },
  { id: 'blk_tax', type: 'TAX_SUMMARY', label: 'GST & Total Summary', visible: true, order: 9, zone: 'BODY', alignment: 'right', widthPercent: 50, styleVariant: 'PANEL_MUTED' },
  { id: 'blk_terms', type: 'TERMS_AND_CONDITIONS', label: 'Terms & Conditions', visible: true, order: 10, zone: 'FOOTER', alignment: 'left', widthPercent: 65 },
  { id: 'blk_sig', type: 'SIGNATURE_AREA', label: 'Authorized Signatory', visible: true, order: 11, zone: 'FOOTER', alignment: 'right', widthPercent: 35 },
  { id: 'blk_footer', type: 'FOOTER', label: 'Footer', visible: true, order: 12, zone: 'FOOTER', alignment: 'center', widthPercent: 100, customText: 'This is an authentic computer-generated GST tax invoice.' },
];

export const TOUR_REPEATER_COLS = [
  { key: 'productId', label: 'Tour Service / Catalog', type: 'product_lookup', visible: true, showInPdf: false },
  { key: 'itemName', label: 'Service Description', type: 'text', required: true, visible: true, showInPdf: true },
  { key: 'hsnSac', label: 'SAC Code', type: 'text', required: true, visible: true, showInPdf: true, defaultValue: '998552' },
  { key: 'quantity', label: 'Qty', type: 'number', required: true, visible: true, showInPdf: false, defaultValue: 1 },
  { key: 'unit', label: 'Unit', type: 'text', visible: true, showInPdf: false, defaultValue: 'PKG' },
  { key: 'unitPrice', label: 'Rate', type: 'number', required: true, visible: true, showInPdf: false },
  { key: 'discountValue', label: 'Discount', type: 'number', visible: true, showInPdf: false, defaultValue: 0 },
  { key: 'gstRate', label: 'GST %', type: 'dropdown', visible: true, showInPdf: false, options: ['0', '5', '12', '18', '28'], defaultValue: 5 },
  { key: 'taxableAmount', label: 'Taxable Value', type: 'calculated', visible: true, showInPdf: true },
  { key: 'lineTotal', label: 'Line Total', type: 'calculated', visible: true, showInPdf: false },
];

export async function restoreTourOperatorToPostgres(prisma: PrismaClient) {
  // Ensure base roles, categories, and templates exist idempotently without clearing any existing rows
  await seedDatabase(prisma);

  // Sync placeholder Demo Company to the original Apex Tech company profile without overwriting customized settings
  const company = await prisma.companySetting.findFirst();
  if (company && company.companyName === 'Demo Company') {
    await prisma.companySetting.update({
      where: { id: company.id },
      data: {
        companyName: 'Apex Tech Solutions',
        registeredName: 'Apex Tech Solutions Private Limited',
        gstin: '29AABCA1234D1Z5',
        pan: 'AABCA1234D',
        address: '4th Floor, Prestige Meridian II, MG Road, Bengaluru, Karnataka',
        stateCode: '29',
        stateName: 'Karnataka',
        pinCode: '560001',
        phone: '+91 80 4123 8900',
        email: 'billing@apextech.in',
        website: 'https://apextech.in',
        upiId: 'apextech.billing@icici',
        signatoryName: 'Vikram Deshmukh',
        bankDetails: {
          bankName: 'ICICI Bank Ltd.',
          accountName: 'Apex Tech Solutions Pvt Ltd',
          accountNumberMasked: 'XXXX-XXXX-4821',
          ifsc: 'ICIC0000047',
          branch: 'MG Road, Bengaluru',
        },
        invoiceDefaults: {
          ...((company.invoiceDefaults as Record<string, unknown>) || {}),
          defaultCurrency: 'INR',
          financialYearStartMonth: 4,
          defaultPaymentTerms: 'Payment due within 15 days from invoice date via NEFT/RTGS/UPI.',
          defaultFooter: 'Subject to Bengaluru jurisdiction. Thank you for your business!',
          roundingMode: 'HALF_UP',
          amountInWordsFormat: 'INDIAN',
          accentColor: '#155EEF',
          defaultThemeMode: 'light',
        },
      },
    });
  }

  // Idempotently ensure the Tour Operator GST Tax Invoice template & active version configuration match reference design
  const gstCat = await prisma.templateCategory.findUniqueOrThrow({ where: { code: 'GST_TAX_INVOICE' } });
  const tmUser = await prisma.user.findFirst({
    where: { role: { code: { in: ['TEMPLATE_MANAGER', 'COMPANY_ADMIN'] } }, deletedAt: null },
  });
  const actorUser = await prisma.user.findFirst({
    where: { role: { code: 'COMPANY_ADMIN' }, deletedAt: null },
  }) || tmUser;

  if (!tmUser || !actorUser) {
    throw new Error('Required seed users not found in PostgreSQL.');
  }

  const tourTmpl = await prisma.template.upsert({
    where: { code: 'TOUR_OPERATOR_GST_V1' },
    update: {
      name: 'Tour Operator GST Tax Invoice',
      description: 'A4 Tour Operator invoice with Booking & Itinerary Summary panel, SAC 998552 service table, green bank settlement panel, and flexible GST rates.',
      categoryId: gstCat.id,
      status: 'PUBLISHED',
      supportsGst: true,
      defaultCurrency: 'INR',
      paperSize: 'A4',
      accentColor: '#0B6E4F',
      deletedAt: null,
    },
    create: {
      code: 'TOUR_OPERATOR_GST_V1',
      name: 'Tour Operator GST Tax Invoice',
      description: 'A4 Tour Operator invoice with Booking & Itinerary Summary panel, SAC 998552 service table, green bank settlement panel, and flexible GST rates.',
      categoryId: gstCat.id,
      status: 'PUBLISHED',
      supportsGst: true,
      defaultCurrency: 'INR',
      paperSize: 'A4',
      accentColor: '#0B6E4F',
      createdById: tmUser.id,
    },
  });

  if (tourTmpl.activeVersionId) {
    await prisma.templateVersion.update({
      where: { id: tourTmpl.activeVersionId },
      data: {
        status: 'PUBLISHED',
        layoutConfig: TOUR_OPERATOR_BLOCKS as unknown as Prisma.InputJsonValue,
      },
    });
    await prisma.templateField.updateMany({
      where: { templateVersionId: tourTmpl.activeVersionId, fieldKey: 'items' },
      data: { repeaterColumns: TOUR_REPEATER_COLS as unknown as Prisma.InputJsonValue },
    });
  }

  // Upsert Tour Operator service catalog items (SAC 998552, 5% GST)
  const tourServices = [
    {
      sku: 'TOUR-HOTEL-998552',
      name: 'Hotel Accommodation',
      description: 'Luxury houseboat and hotel accommodation with breakfast & dinner',
      hsnSac: '998552',
      category: 'Tour Operator Services',
      unit: 'PKG',
      sellingPrice: 15000,
      costPrice: 12000,
      gstRate: 5,
    },
    {
      sku: 'TOUR-SIGHT-998552',
      name: 'Local Sightseeing',
      description: 'Private cab sightseeing across Srinagar, Gulmarg & Pahalgam',
      hsnSac: '998552',
      category: 'Tour Operator Services',
      unit: 'PKG',
      sellingPrice: 5000,
      costPrice: 3800,
      gstRate: 5,
    },
    {
      sku: 'TOUR-XFER-998552',
      name: 'Guided Transfers and Meals',
      description: 'Airport pickup/drop, local guide assistance & curated meal plan',
      hsnSac: '998552',
      category: 'Tour Operator Services',
      unit: 'PKG',
      sellingPrice: 5000,
      costPrice: 3900,
      gstRate: 5,
    },
  ];

  const productBySku = new Map<string, string>();
  for (const svc of tourServices) {
    const prod = await prisma.product.upsert({
      where: { sku: svc.sku },
      update: {
        name: svc.name,
        description: svc.description,
        hsnSac: svc.hsnSac,
        category: svc.category,
        unit: svc.unit,
        sellingPrice: svc.sellingPrice,
        costPrice: svc.costPrice,
        gstRate: svc.gstRate,
        taxPreference: 'TAXABLE',
        isActive: true,
      },
      create: {
        ...svc,
        taxPreference: 'TAXABLE',
        isActive: true,
      },
    });
    productBySku.set(svc.sku, prod.id);
  }

  // Upsert Customer Rahul Sharma
  const rahul = await prisma.customer.upsert({
    where: { customerCode: 'CUST-TOUR-RAHUL' },
    update: {
      name: 'Rahul Sharma',
      customerType: 'B2B',
      email: 'rahul.sharma@example.com',
      mobileNumber: '9876543210',
      gstin: '11OWOAV6661MQZI',
      billingAddress: 'MG Road, Bengaluru, Karnataka',
      stateCode: '29',
      stateName: 'Karnataka',
      pinCode: '522004',
      isArchived: false,
      deletedAt: null,
    },
    create: {
      customerCode: 'CUST-TOUR-RAHUL',
      name: 'Rahul Sharma',
      customerType: 'B2B',
      email: 'rahul.sharma@example.com',
      mobileNumber: '9876543210',
      gstin: '11OWOAV6661MQZI',
      billingAddress: 'MG Road, Bengaluru, Karnataka',
      stateCode: '29',
      stateName: 'Karnataka',
      pinCode: '522004',
    },
  });

  // Create sample DRAFT invoice for Rahul Sharma (KSH-2026-001) idempotently without finalizing
  const refreshedTemplate = await prisma.template.findUniqueOrThrow({ where: { id: tourTmpl.id } });
  const versionId = refreshedTemplate.activeVersionId!;
  const existingDrafts = await prisma.invoice.findMany({
    where: { templateId: tourTmpl.id, customerId: rahul.id },
  });
  const matchingDraft = existingDrafts.find(
    (inv) => (inv.dynamicFieldValues as Record<string, unknown>)?.booking_reference === 'KSH-2026-001'
  );

  let sampleDraftId = matchingDraft?.id;
  if (!matchingDraft) {
    const activeCompany = await prisma.companySetting.findFirstOrThrow();
    const rawItems = [
      {
        productId: productBySku.get('TOUR-HOTEL-998552'),
        itemName: 'Hotel Accommodation',
        description: 'Luxury houseboat and hotel accommodation with breakfast & dinner',
        hsnSac: '998552',
        quantity: 1,
        unit: 'PKG',
        unitPrice: 15000,
        discountType: 'NONE' as const,
        discountValue: 0,
        gstRate: 5,
        taxTreatment: 'TAXABLE' as const,
        isTaxInclusive: false,
      },
      {
        productId: productBySku.get('TOUR-SIGHT-998552'),
        itemName: 'Local Sightseeing',
        description: 'Private cab sightseeing across Srinagar, Gulmarg & Pahalgam',
        hsnSac: '998552',
        quantity: 1,
        unit: 'PKG',
        unitPrice: 5000,
        discountType: 'NONE' as const,
        discountValue: 0,
        gstRate: 5,
        taxTreatment: 'TAXABLE' as const,
        isTaxInclusive: false,
      },
      {
        productId: productBySku.get('TOUR-XFER-998552'),
        itemName: 'Guided Transfers and Meals',
        description: 'Airport pickup/drop, local guide assistance & curated meal plan',
        hsnSac: '998552',
        quantity: 1,
        unit: 'PKG',
        unitPrice: 5000,
        discountType: 'NONE' as const,
        discountValue: 0,
        gstRate: 5,
        taxTreatment: 'TAXABLE' as const,
        isTaxInclusive: false,
      },
    ];

    const calc = calculationService.calculate({
      companyStateCode: activeCompany.stateCode,
      placeOfSupplyCode: rahul.stateCode,
      currencyCode: 'INR',
      isReverseCharge: false,
      supportsGst: true,
      invoiceDiscountType: 'NONE',
      invoiceDiscountValue: 0,
      additionalCharges: 0,
      roundingMode: 'HALF_UP',
      items: rawItems,
      customCalculations: [],
    });

    const draft = await prisma.invoice.create({
      data: {
        templateId: tourTmpl.id,
        templateVersionId: versionId,
        customerId: rahul.id,
        createdById: actorUser.id,
        documentStatus: 'DRAFT',
        paymentStatus: 'UNPAID',
        invoiceDate: new Date('2026-12-16'),
        dueDate: new Date('2027-01-10'),
        placeOfSupplyCode: rahul.stateCode,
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
          package_name: 'Kashmir Honeymoon Special',
          booking_reference: 'KSH-2026-001',
          travel_departure_date: '2027-01-20',
          return_date: '2027-01-26',
          number_of_guests: 2,
          adults_count: 2,
          has_children: false,
          children_count: 0,
          reconciliation_channel: 'UPI',
          buyer_gstin: rahul.gstin || '',
        },
        notes: 'Kashmir Honeymoon Special package booking (Draft sample).',
        termsAndConditions: 'Payment due within 15 days from invoice date via NEFT/RTGS/UPI.',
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
    sampleDraftId = draft.id;
  }

  return {
    templateId: tourTmpl.id,
    activeVersionId: versionId,
    customerId: rahul.id,
    sampleDraftId,
    createdNewDraft: !matchingDraft,
  };
}

const isDirectRun = process.argv[1]?.includes('restoreTourOperator');
if (isDirectRun) {
  getPrisma()
    .then((prisma) => restoreTourOperatorToPostgres(prisma))
    .then((res) => {
      console.log('RESTORE_TOUR_OPERATOR_RESULT:', JSON.stringify(res, null, 2));
      return closeDb();
    })
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('Restore Tour Operator failed:', err);
      process.exit(1);
    });
}
