import { Prisma, type PrismaClient } from '@prisma/client';

export const ANDAMAN_TEMPLATE_CODE = 'VEDAGNA_ANDAMAN_TOUR_GST_V1';
export const ANDAMAN_TEMPLATE_NAME = 'Vedagna Holidays & Tours – Andaman Tour Tax Invoice';
export const ANDAMAN_TEMPLATE_DESCRIPTION =
  'A4 GST-inclusive Tax Invoice template for Vedagna Holidays & Tours (Andaman & Islands Tour Packages) with Customer & Tour Details, Package & Itinerary summary, 5-column Service Description table, Payment Information with multi-UTR support, GST-inclusive breakdown, and Bank Details footer.';

export const ANDAMAN_DEFAULT_TERMS = [
  '1. Guest Identification: All guests must carry valid government-issued photo identification (Aadhaar / Passport / Voter ID / Driving License) during hotel check-in, ferry boarding, and island excursions.',
  '2. Credit Card Payments: Credit card payments are subject to bank/payment gateway verification and applicable processing terms. Chargebacks without prior written notice are not accepted.',
  '3. Hotel Check-in & Sightseeing: Standard hotel check-in/check-out times apply as specified above. Early check-in or late check-out is subject to availability. Sightseeing and ferry/catamaran schedules may be adjusted due to weather, tide, or local authority advisories.',
  '4. Personal Expenses: Personal expenses such as laundry, telephone, beverages, tips, optional water sports, camera fees, and items not expressly listed under Package Includes are payable directly by the guest.',
  '5. Tour Operator GST Information: Tax invoice issued under Tour Operator Services (SAC 998552) at the applicable GST rate (GST-inclusive pricing). Subject to Guntur, Andhra Pradesh jurisdiction.',
].join('\n');

export const ANDAMAN_PDF_BLOCKS = [
  { id: 'blk_logo', type: 'COMPANY_LOGO', label: 'Company Logo', visible: true, order: 1, zone: 'HEADER', alignment: 'left', widthPercent: 18 },
  {
    id: 'blk_company',
    type: 'COMPANY_DETAILS',
    label: 'Company Details',
    visible: true,
    order: 2,
    zone: 'HEADER',
    alignment: 'left',
    widthPercent: 52,
    customText: 'VEDAGNA HOLIDAYS & TOURS',
  },
  {
    id: 'blk_title',
    type: 'INVOICE_TITLE',
    label: 'Invoice Title',
    visible: true,
    order: 3,
    zone: 'HEADER',
    alignment: 'right',
    widthPercent: 30,
    styleVariant: 'PILL_BADGE',
    customText: 'TAX INVOICE',
  },
  {
    id: 'blk_meta',
    type: 'INVOICE_METADATA',
    label: 'Invoice Metadata',
    visible: true,
    order: 4,
    zone: 'HEADER',
    alignment: 'right',
    widthPercent: 30,
  },
  {
    id: 'blk_customer',
    type: 'CUSTOMER_DETAILS',
    label: 'Customer Details',
    visible: true,
    order: 5,
    zone: 'BODY',
    alignment: 'left',
    widthPercent: 48,
    styleVariant: 'PANEL_MUTED',
    customText: 'BILL TO (CUSTOMER DETAILS):',
  },
  {
    id: 'blk_tour_details',
    type: 'DYNAMIC_PANEL',
    label: 'Tour & Booking Details',
    visible: true,
    order: 6,
    zone: 'BODY',
    alignment: 'left',
    widthPercent: 52,
    styleVariant: 'PANEL_MUTED',
    customText: 'TOUR & BOOKING DETAILS:',
    mappedFieldKeys: [
      'booking_reference',
      'package_name',
      'sac_code',
      'travel_dates',
      'checkin_datetime',
      'checkout_datetime',
      'number_of_days',
      'rate_per_day',
      'number_of_rooms',
      'room_type',
      'number_of_adults',
      'children_extra_beds',
      'package_contact_number',
      'country_of_residence',
    ],
  },
  {
    id: 'blk_itinerary',
    type: 'DYNAMIC_PANEL',
    label: 'Package & Itinerary',
    visible: true,
    order: 7,
    zone: 'BODY',
    alignment: 'left',
    widthPercent: 100,
    styleVariant: 'PANEL_MUTED',
    customText: 'PACKAGE & ITINERARY:',
    mappedFieldKeys: [
      'tour_name',
      'number_of_nights',
      'package_includes',
      'guest_details',
      'room_information',
    ],
  },
  {
    id: 'blk_table',
    type: 'PRODUCT_TABLE',
    label: 'Service Description Table',
    visible: true,
    order: 8,
    zone: 'BODY',
    alignment: 'left',
    widthPercent: 100,
    styleVariant: 'PANEL_MUTED',
  },
  {
    id: 'blk_pay',
    type: 'PAYMENT_DETAILS',
    label: 'Payment Information & Bank Details',
    visible: true,
    order: 9,
    zone: 'BODY',
    alignment: 'left',
    widthPercent: 50,
    styleVariant: 'PANEL_ACCENT',
    customText: 'Booked, Billed and Payable Through:',
  },
  {
    id: 'blk_tax',
    type: 'TAX_SUMMARY',
    label: 'GST-Inclusive Summary',
    visible: true,
    order: 10,
    zone: 'BODY',
    alignment: 'right',
    widthPercent: 50,
    styleVariant: 'PANEL_MUTED',
  },
  {
    id: 'blk_terms',
    type: 'TERMS_AND_CONDITIONS',
    label: 'Terms & Conditions',
    visible: true,
    order: 11,
    zone: 'FOOTER',
    alignment: 'left',
    widthPercent: 65,
    customText: 'Terms & Conditions:',
  },
  {
    id: 'blk_sig',
    type: 'SIGNATURE_AREA',
    label: 'Authorized Signature',
    visible: true,
    order: 12,
    zone: 'FOOTER',
    alignment: 'right',
    widthPercent: 35,
    customText: 'Authorized Signature',
  },
  {
    id: 'blk_footer',
    type: 'FOOTER',
    label: 'Document Footer',
    visible: true,
    order: 13,
    zone: 'FOOTER',
    alignment: 'center',
    widthPercent: 100,
    customText: 'This is a computer-generated GST tax invoice.',
  },
];

export const ANDAMAN_REPEATER_COLS = [
  { key: 'productId', label: 'Tour Service / Catalog', type: 'product_lookup', visible: true, showInPdf: false },
  { key: 'itemName', label: 'Service Description', type: 'text', required: true, visible: true, showInPdf: true },
  { key: 'hsnSac', label: 'SAC Code', type: 'text', required: true, visible: true, showInPdf: false, defaultValue: '998552' },
  { key: 'quantity', label: 'Days', type: 'number', required: true, visible: true, showInPdf: true, defaultValue: 1 },
  { key: 'unit', label: 'Unit', type: 'text', visible: true, showInPdf: false, defaultValue: 'DAYS' },
  { key: 'unitPrice', label: 'Rate (₹)', type: 'number', required: true, visible: true, showInPdf: true },
  { key: 'gstRate', label: 'GST %', type: 'dropdown', visible: true, showInPdf: false, options: ['0', '5', '12', '18', '28'], defaultValue: 5 },
  { key: 'taxableAmount', label: 'Taxable Value', type: 'calculated', visible: true, showInPdf: false },
  { key: 'lineTotal', label: 'Amount (₹)', type: 'calculated', visible: true, showInPdf: true },
];

export async function seedAndamanTemplate(prisma: PrismaClient, tmUserId: string) {
  const gstCat = await prisma.templateCategory.findUniqueOrThrow({ where: { code: 'GST_TAX_INVOICE' } });

  const existing = await prisma.template.findUnique({ where: { code: ANDAMAN_TEMPLATE_CODE } });
  if (existing) {
    return existing;
  }

  // Ensure a non-restrictive template-specific invoice sequence exists
  await prisma.invoiceSequence.upsert({
    where: { sequenceKey: ANDAMAN_TEMPLATE_CODE },
    update: {},
    create: {
      sequenceKey: ANDAMAN_TEMPLATE_CODE,
      prefix: 'INV-VIS-',
      suffix: '',
      financialYear: '',
      startingNumber: 876718,
      nextNumber: 876718,
      digitCount: 6,
      resetRule: 'NEVER',
      isActive: true,
    },
  });

  const tmpl = await prisma.template.create({
    data: {
      code: ANDAMAN_TEMPLATE_CODE,
      name: ANDAMAN_TEMPLATE_NAME,
      description: ANDAMAN_TEMPLATE_DESCRIPTION,
      categoryId: gstCat.id,
      status: 'PUBLISHED',
      supportsGst: true,
      defaultCurrency: 'INR',
      paperSize: 'A4',
      accentColor: '#0B6E4F',
      createdById: tmUserId,
    },
  });

  const ver = await prisma.templateVersion.create({
    data: {
      templateId: tmpl.id,
      versionNumber: 1,
      status: 'PUBLISHED',
      layoutConfig: ANDAMAN_PDF_BLOCKS as unknown as Prisma.InputJsonValue,
      createdById: tmUserId,
      publishedById: tmUserId,
      publishedAt: new Date(),
      changeNote: 'Initial published Vedagna Holidays & Tours Andaman Tour Tax Invoice template',
    },
  });

  await prisma.template.update({
    where: { id: tmpl.id },
    data: { activeVersionId: ver.id },
  });

  const secCustomerTour = await prisma.templateSection.create({
    data: {
      templateVersionId: ver.id,
      sectionKey: 'customer_tour_details',
      title: 'Customer & Tour Details',
      sectionType: 'STANDARD',
      displayOrder: 1,
      columns: 2,
    },
  });

  const secItinerary = await prisma.templateSection.create({
    data: {
      templateVersionId: ver.id,
      sectionKey: 'package_itinerary',
      title: 'Package & Itinerary',
      sectionType: 'STANDARD',
      displayOrder: 2,
      columns: 2,
    },
  });

  const secPayment = await prisma.templateSection.create({
    data: {
      templateVersionId: ver.id,
      sectionKey: 'payment_information',
      title: 'Payment Information',
      sectionType: 'STANDARD',
      displayOrder: 3,
      columns: 2,
    },
  });

  const secServices = await prisma.templateSection.create({
    data: {
      templateVersionId: ver.id,
      sectionKey: 'service_details',
      title: 'Service Description Table',
      sectionType: 'REPEATER',
      displayOrder: 4,
      columns: 1,
    },
  });

  await prisma.templateField.createMany({
    data: [
      // Section 1: Customer & Tour Details
      { templateVersionId: ver.id, sectionId: secCustomerTour.id, fieldKey: 'booking_reference', label: 'Booking Reference Number', fieldType: 'text', placeholder: 'e.g., AV-630079', isRequired: true, includeInPdf: true, displayOrder: 1, colSpan: 6 },
      { templateVersionId: ver.id, sectionId: secCustomerTour.id, fieldKey: 'package_name', label: 'Package Name', fieldType: 'text', placeholder: 'Enter tour package name', isRequired: true, includeInPdf: true, displayOrder: 2, colSpan: 6 },
      { templateVersionId: ver.id, sectionId: secCustomerTour.id, fieldKey: 'country_of_residence', label: 'Country of Residence', fieldType: 'text', placeholder: 'India', isRequired: false, includeInPdf: true, displayOrder: 3, colSpan: 4, defaultValue: 'India' },
      { templateVersionId: ver.id, sectionId: secCustomerTour.id, fieldKey: 'package_contact_number', label: 'Package Contact Number', fieldType: 'phone', placeholder: '+91 ...', isRequired: false, includeInPdf: true, displayOrder: 4, colSpan: 4 },
      { templateVersionId: ver.id, sectionId: secCustomerTour.id, fieldKey: 'sac_code', label: 'SAC Code', fieldType: 'text', placeholder: '998552', isRequired: true, includeInPdf: true, displayOrder: 5, colSpan: 4, defaultValue: '998552' },
      { templateVersionId: ver.id, sectionId: secCustomerTour.id, fieldKey: 'checkin_datetime', label: 'Check-in Date & Time', fieldType: 'text', placeholder: 'e.g., 08 Dec 2026, 12:00 PM', isRequired: false, includeInPdf: true, displayOrder: 6, colSpan: 6 },
      { templateVersionId: ver.id, sectionId: secCustomerTour.id, fieldKey: 'checkout_datetime', label: 'Check-out Date & Time', fieldType: 'text', placeholder: 'e.g., 09 Dec 2026, 10:00 AM', isRequired: false, includeInPdf: true, displayOrder: 7, colSpan: 6 },
      { templateVersionId: ver.id, sectionId: secCustomerTour.id, fieldKey: 'travel_dates', label: 'Travel Dates', fieldType: 'text', placeholder: 'e.g., 8–9 December 2026', isRequired: false, includeInPdf: true, displayOrder: 8, colSpan: 4 },
      { templateVersionId: ver.id, sectionId: secCustomerTour.id, fieldKey: 'number_of_days', label: 'Number of Days', fieldType: 'number', isRequired: true, includeInPdf: true, displayOrder: 9, colSpan: 4, defaultValue: 1, validationRules: { min: 1 } },
      { templateVersionId: ver.id, sectionId: secCustomerTour.id, fieldKey: 'rate_per_day', label: 'Rate Per Day (₹)', fieldType: 'number', isRequired: false, includeInPdf: true, displayOrder: 10, colSpan: 4, validationRules: { min: 0 } },
      { templateVersionId: ver.id, sectionId: secCustomerTour.id, fieldKey: 'number_of_rooms', label: 'Number of Rooms', fieldType: 'number', isRequired: false, includeInPdf: true, displayOrder: 11, colSpan: 4, validationRules: { min: 1 } },
      { templateVersionId: ver.id, sectionId: secCustomerTour.id, fieldKey: 'room_type', label: 'Room Type', fieldType: 'text', placeholder: 'e.g., Super Deluxe', isRequired: false, includeInPdf: true, displayOrder: 12, colSpan: 4 },
      { templateVersionId: ver.id, sectionId: secCustomerTour.id, fieldKey: 'number_of_adults', label: 'Number of Adults', fieldType: 'number', isRequired: true, includeInPdf: true, displayOrder: 13, colSpan: 4, defaultValue: 1, validationRules: { min: 1 } },
      { templateVersionId: ver.id, sectionId: secCustomerTour.id, fieldKey: 'has_children_extra_beds', label: 'Include Children / Extra Beds', fieldType: 'checkbox', isRequired: false, includeInPdf: false, displayOrder: 14, colSpan: 4, defaultValue: false },
      {
        templateVersionId: ver.id,
        sectionId: secCustomerTour.id,
        fieldKey: 'children_extra_beds',
        label: 'Children / Extra Beds',
        fieldType: 'text',
        placeholder: 'e.g., 1 Child (Extra Bed)',
        isRequired: false,
        includeInPdf: true,
        displayOrder: 15,
        colSpan: 4,
        visibilityRule: { operator: 'AND', conditions: [{ field: 'has_children_extra_beds', op: 'eq', value: true }] },
      },
      { templateVersionId: ver.id, sectionId: secCustomerTour.id, fieldKey: 'buyer_gstin', label: 'GSTIN / PAN', fieldType: 'text', placeholder: 'Optional customer GSTIN or PAN', isRequired: false, includeInPdf: true, displayOrder: 16, colSpan: 4 },

      // Section 2: Package & Itinerary
      { templateVersionId: ver.id, sectionId: secItinerary.id, fieldKey: 'tour_name', label: 'Tour Name', fieldType: 'text', placeholder: 'Tour title / route', isRequired: false, includeInPdf: true, displayOrder: 1, colSpan: 6 },
      { templateVersionId: ver.id, sectionId: secItinerary.id, fieldKey: 'number_of_nights', label: 'Number of Nights', fieldType: 'number', isRequired: false, includeInPdf: true, displayOrder: 2, colSpan: 6, validationRules: { min: 0 } },
      { templateVersionId: ver.id, sectionId: secItinerary.id, fieldKey: 'package_includes', label: 'Package Includes', fieldType: 'textarea', placeholder: 'Hotel accommodation, ferry/catamaran transfers, sightseeing, breakfast, assistance...', isRequired: false, includeInPdf: true, displayOrder: 3, colSpan: 12 },
      { templateVersionId: ver.id, sectionId: secItinerary.id, fieldKey: 'guest_details', label: 'Guest Details', fieldType: 'textarea', placeholder: 'e.g., 6 Adults (Lead guest & accompanying travelers)', isRequired: false, includeInPdf: true, displayOrder: 4, colSpan: 6 },
      { templateVersionId: ver.id, sectionId: secItinerary.id, fieldKey: 'room_information', label: 'Room Information', fieldType: 'textarea', placeholder: 'e.g., 2 Super Deluxe Rooms, CP Plan', isRequired: false, includeInPdf: true, displayOrder: 5, colSpan: 6 },

      // Section 3: Payment Information (Status is strictly driven by recorded payments)
      {
        templateVersionId: ver.id,
        sectionId: secPayment.id,
        fieldKey: 'payment_channel',
        label: 'Payment Channel',
        fieldType: 'dropdown',
        isRequired: false,
        includeInPdf: true,
        displayOrder: 1,
        colSpan: 6,
        optionsConfig: [
          { label: 'UPI', value: 'UPI' },
          { label: 'Credit Card (CC)', value: 'CREDIT_CARD' },
          { label: 'Debit Card', value: 'DEBIT_CARD' },
          { label: 'NEFT / RTGS Bank Transfer', value: 'BANK_TRANSFER' },
          { label: 'Net Banking', value: 'NET_BANKING' },
          { label: 'Cash', value: 'CASH' },
          { label: 'Payment Gateway', value: 'GATEWAY' },
        ],
      },
      { templateVersionId: ver.id, sectionId: secPayment.id, fieldKey: 'settlement_bank_account', label: 'Settlement Bank Account', fieldType: 'text', placeholder: 'Bank name / A/C ending', isRequired: false, includeInPdf: true, displayOrder: 2, colSpan: 6 },
      { templateVersionId: ver.id, sectionId: secPayment.id, fieldKey: 'transaction_references', label: 'UTR / Transaction Reference Numbers', fieldType: 'textarea', placeholder: 'Enter one or more UTR / reference numbers (comma or newline separated)', isRequired: false, includeInPdf: true, displayOrder: 3, colSpan: 12 },

      // Section 4: Repeatable Service Description Table
      {
        templateVersionId: ver.id,
        sectionId: secServices.id,
        fieldKey: 'items',
        label: 'Service Description Table',
        fieldType: 'repeater',
        isRequired: true,
        includeInCalc: true,
        displayOrder: 1,
        colSpan: 12,
        repeaterColumns: ANDAMAN_REPEATER_COLS as unknown as Prisma.InputJsonValue,
      },
    ],
  });

  await prisma.templateCalculation.create({
    data: {
      templateVersionId: ver.id,
      calcKey: 'andaman_gst_inclusive_total',
      formulaName: 'Andaman Tour GST-Inclusive Total',
      formulaType: 'GST_ENGINE',
      outputFieldKey: 'grandTotal',
      expressionAst: 'ROUND(taxableAmount + totalTaxAmount + additionalCharges, 2)',
      executionOrder: 1,
      decimalPrecision: 2,
      roundingMode: 'HALF_UP',
    },
  });

  await prisma.templateMapping.createMany({
    data: [
      { templateVersionId: ver.id, sourceKey: 'company.companyName', pdfElementId: 'blk_company', label: 'Company Header', isRequiredMapping: true },
      { templateVersionId: ver.id, sourceKey: 'customer.name', pdfElementId: 'blk_customer', label: 'Customer Details', isRequiredMapping: true },
      { templateVersionId: ver.id, sourceKey: 'system.invoiceNumber', pdfElementId: 'blk_meta', label: 'Invoice Metadata', isRequiredMapping: true },
      { templateVersionId: ver.id, sourceKey: 'dynamic.booking_reference', pdfElementId: 'blk_tour_details', label: 'Tour & Booking Details', isRequiredMapping: true },
      { templateVersionId: ver.id, sourceKey: 'dynamic.package_includes', pdfElementId: 'blk_itinerary', label: 'Package & Itinerary', isRequiredMapping: false },
      { templateVersionId: ver.id, sourceKey: 'calc.grandTotal', pdfElementId: 'blk_tax', label: 'GST-Inclusive Summary', isRequiredMapping: true },
    ],
  });

  return tmpl;
}
