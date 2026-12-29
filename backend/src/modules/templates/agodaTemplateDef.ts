import { Prisma, type PrismaClient } from '@prisma/client';

export const AGODA_TEMPLATE_CODE = 'AGODA_HOTEL_BOOKING_V1';
export const AGODA_TEMPLATE_NAME = 'Agoda Hotel Booking Confirmation';
export const AGODA_TEMPLATE_DESCRIPTION =
  'Hotel Booking / Travel Voucher template based on the Agoda Booking Confirmation layout (NOT a GST Tax Invoice). Supports booking details, property info, stay dates, cancellation policy, benefits, masked payment card info, remarks, and check-in notes.';

export const AGODA_DEFAULT_CANCELLATION_POLICY =
  'This booking is Non-Refundable and cannot be amended or modified. Failure to arrive at your hotel or property will be treated as a No-Show and will incur a charge of 100% of the booking value (Hotel policy).';

export const AGODA_DEFAULT_NOTES = [
  'IMPORTANT: At check-in, you must present a valid photo ID with your address confirming the same name as the lead guest on the booking. For bookings paid with a credit card, you may also need to present the card used to make the payment. Failure to do so may result in the hotel requesting additional payment or your reservation not being honored.',
  'All rooms are guaranteed on the day of arrival. In the case of a no-show, your room(s) will be released and you will be subject to the terms and conditions of the Cancellation/No-Show Policy specified at the time you made the booking as well as noted in the Confirmation Email.',
  'The total price for this booking does not include mini-bar items, telephone usage, laundry service, etc. The property will bill you directly.',
  'In cases where Breakfast is included with the room rate, please note that certain properties may charge extra for children travelling with their parents. If applicable, the property will bill you directly. Upon arrival, if you have any questions, please verify with the property.',
].join('\n');

export const AGODA_PDF_BLOCKS = [
  { id: 'blk_agoda_header', type: 'COMPANY_DETAILS', label: 'Agoda Brand Header', visible: true, order: 1, zone: 'HEADER', alignment: 'left', widthPercent: 50, customText: 'agoda' },
  { id: 'blk_agoda_title', type: 'INVOICE_TITLE', label: 'Booking Confirmation Title', visible: true, order: 2, zone: 'HEADER', alignment: 'right', widthPercent: 50, customText: 'Booking Confirmation' },
  {
    id: 'blk_agoda_details',
    type: 'DYNAMIC_PANEL',
    label: 'Booking & Property Details',
    visible: true,
    order: 3,
    zone: 'BODY',
    alignment: 'left',
    widthPercent: 100,
    mappedFieldKeys: [
      'booking_id',
      'booking_reference',
      'member_id',
      'country_of_residence',
      'property_name',
      'property_address',
      'property_contact_number',
      'number_of_rooms',
      'number_of_extra_beds',
      'number_of_adults',
      'number_of_children',
      'room_type',
      'promotion',
    ],
  },
  {
    id: 'blk_agoda_stay',
    type: 'DYNAMIC_PANEL',
    label: 'Stay Dates, Policy & Benefits',
    visible: true,
    order: 4,
    zone: 'BODY',
    alignment: 'left',
    widthPercent: 100,
    mappedFieldKeys: ['arrival_date', 'departure_date', 'cancellation_policy', 'benefits_included'],
  },
  {
    id: 'blk_agoda_payment',
    type: 'PAYMENT_DETAILS',
    label: 'Payment & Booked Through',
    visible: true,
    order: 5,
    zone: 'BODY',
    alignment: 'left',
    widthPercent: 100,
    mappedFieldKeys: ['payment_method', 'masked_card_number', 'booked_through_name', 'booked_through_address'],
  },
  { id: 'blk_agoda_sig', type: 'SIGNATURE_AREA', label: 'Authorized Stamp & Signature', visible: true, order: 6, zone: 'FOOTER', alignment: 'right', widthPercent: 32 },
  { id: 'blk_agoda_notes', type: 'TERMS_AND_CONDITIONS', label: 'Remarks & Notes', visible: true, order: 7, zone: 'FOOTER', alignment: 'left', widthPercent: 100, customText: AGODA_DEFAULT_NOTES },
];

export const AGODA_REPEATER_COLS = [
  { key: 'itemName', label: 'Room / Booking Item', type: 'text', required: true, visible: true, showInPdf: false },
  { key: 'quantity', label: 'Rooms', type: 'number', required: true, visible: true, showInPdf: false, defaultValue: 1 },
  { key: 'unitPrice', label: 'Rate', type: 'number', required: false, visible: true, showInPdf: false, defaultValue: 0 },
];

export async function seedAgodaTemplate(prisma: PrismaClient, tmUserId: string) {
  const existing = await prisma.template.findUnique({ where: { code: AGODA_TEMPLATE_CODE } });
  if (existing) return existing;

  const generalCat =
    (await prisma.templateCategory.findUnique({ where: { code: 'GENERAL_INVOICE' } })) ||
    (await prisma.templateCategory.findFirstOrThrow());

  await prisma.invoiceSequence.upsert({
    where: { sequenceKey: AGODA_TEMPLATE_CODE },
    update: {},
    create: {
      sequenceKey: AGODA_TEMPLATE_CODE,
      prefix: 'AGD-',
      suffix: '',
      financialYear: '',
      startingNumber: 1001,
      nextNumber: 1001,
      digitCount: 4,
      resetRule: 'NEVER',
      isActive: true,
    },
  });

  const tmpl = await prisma.template.create({
    data: {
      code: AGODA_TEMPLATE_CODE,
      name: AGODA_TEMPLATE_NAME,
      description: AGODA_TEMPLATE_DESCRIPTION,
      categoryId: generalCat.id,
      status: 'PUBLISHED',
      supportsGst: false,
      defaultCurrency: 'INR',
      paperSize: 'A4',
      accentColor: '#5392F9',
      createdById: tmUserId,
    },
  });

  const ver = await prisma.templateVersion.create({
    data: {
      templateId: tmpl.id,
      versionNumber: 1,
      status: 'PUBLISHED',
      layoutConfig: AGODA_PDF_BLOCKS as unknown as Prisma.InputJsonValue,
      createdById: tmUserId,
      publishedById: tmUserId,
      publishedAt: new Date(),
      changeNote: 'Initial published Agoda Hotel Booking Confirmation / Travel Voucher template',
    },
  });

  await prisma.template.update({
    where: { id: tmpl.id },
    data: { activeVersionId: ver.id },
  });

  const secBooking = await prisma.templateSection.create({
    data: {
      templateVersionId: ver.id,
      sectionKey: 'agoda_booking_details',
      title: 'Booking & Property Details',
      sectionType: 'STANDARD',
      displayOrder: 1,
      columns: 2,
    },
  });

  const secStay = await prisma.templateSection.create({
    data: {
      templateVersionId: ver.id,
      sectionKey: 'agoda_stay_policy',
      title: 'Stay Dates, Policy & Benefits',
      sectionType: 'STANDARD',
      displayOrder: 2,
      columns: 2,
    },
  });

  const secPaymentNotes = await prisma.templateSection.create({
    data: {
      templateVersionId: ver.id,
      sectionKey: 'agoda_payment_notes',
      title: 'Payment, Agency & Guest Remarks',
      sectionType: 'STANDARD',
      displayOrder: 3,
      columns: 2,
    },
  });

  await prisma.templateField.createMany({
    data: [
      { templateVersionId: ver.id, sectionId: secBooking.id, fieldKey: 'booking_id', label: 'Booking ID', fieldType: 'text', placeholder: 'e.g., 1892285435', isRequired: true, includeInPdf: true, displayOrder: 1, colSpan: 6 },
      { templateVersionId: ver.id, sectionId: secBooking.id, fieldKey: 'booking_reference', label: 'Booking Reference No', fieldType: 'text', placeholder: 'Optional', isRequired: false, includeInPdf: true, displayOrder: 2, colSpan: 6 },
      { templateVersionId: ver.id, sectionId: secBooking.id, fieldKey: 'member_id', label: 'Member ID', fieldType: 'text', placeholder: 'e.g., 796127853', isRequired: false, includeInPdf: true, displayOrder: 3, colSpan: 6 },
      { templateVersionId: ver.id, sectionId: secBooking.id, fieldKey: 'country_of_residence', label: 'Country of Residence', fieldType: 'text', defaultValue: 'India / India', isRequired: false, includeInPdf: true, displayOrder: 4, colSpan: 6 },
      { templateVersionId: ver.id, sectionId: secBooking.id, fieldKey: 'property_name', label: 'Property', fieldType: 'text', placeholder: 'Hotel / Villa name', isRequired: true, includeInPdf: true, displayOrder: 5, colSpan: 6 },
      { templateVersionId: ver.id, sectionId: secBooking.id, fieldKey: 'property_contact_number', label: 'Property Contact Number', fieldType: 'text', placeholder: '+91 ...', isRequired: false, includeInPdf: true, displayOrder: 6, colSpan: 6 },
      { templateVersionId: ver.id, sectionId: secBooking.id, fieldKey: 'property_address', label: 'Property Address', fieldType: 'textarea', placeholder: 'Full property address', isRequired: false, includeInPdf: true, displayOrder: 7, colSpan: 12 },
      { templateVersionId: ver.id, sectionId: secBooking.id, fieldKey: 'number_of_rooms', label: 'Number of Rooms', fieldType: 'number', isRequired: false, includeInPdf: true, displayOrder: 8, colSpan: 3, validationRules: { min: 1 } },
      { templateVersionId: ver.id, sectionId: secBooking.id, fieldKey: 'number_of_extra_beds', label: 'Number of Extra Beds', fieldType: 'number', isRequired: false, includeInPdf: true, displayOrder: 9, colSpan: 3, validationRules: { min: 0 } },
      { templateVersionId: ver.id, sectionId: secBooking.id, fieldKey: 'number_of_adults', label: 'Number of Adults', fieldType: 'number', isRequired: false, includeInPdf: true, displayOrder: 10, colSpan: 3, validationRules: { min: 1 } },
      { templateVersionId: ver.id, sectionId: secBooking.id, fieldKey: 'number_of_children', label: 'Number of Children', fieldType: 'number', isRequired: false, includeInPdf: true, displayOrder: 11, colSpan: 3, validationRules: { min: 0 } },
      { templateVersionId: ver.id, sectionId: secBooking.id, fieldKey: 'room_type', label: 'Room Type', fieldType: 'text', placeholder: 'e.g., Super Deluxe', isRequired: false, includeInPdf: true, displayOrder: 12, colSpan: 6 },
      { templateVersionId: ver.id, sectionId: secBooking.id, fieldKey: 'promotion', label: 'Promotion', fieldType: 'text', placeholder: 'Optional', isRequired: false, includeInPdf: true, displayOrder: 13, colSpan: 6 },

      { templateVersionId: ver.id, sectionId: secStay.id, fieldKey: 'arrival_date', label: 'Arrival Date', fieldType: 'text', placeholder: 'e.g., November 11, 2026', isRequired: true, includeInPdf: true, displayOrder: 1, colSpan: 6 },
      { templateVersionId: ver.id, sectionId: secStay.id, fieldKey: 'departure_date', label: 'Departure Date', fieldType: 'text', placeholder: 'e.g., November 14, 2026', isRequired: true, includeInPdf: true, displayOrder: 2, colSpan: 6 },
      { templateVersionId: ver.id, sectionId: secStay.id, fieldKey: 'cancellation_policy', label: 'Cancellation Policy', fieldType: 'textarea', defaultValue: AGODA_DEFAULT_CANCELLATION_POLICY, isRequired: false, includeInPdf: true, displayOrder: 3, colSpan: 12 },
      { templateVersionId: ver.id, sectionId: secStay.id, fieldKey: 'benefits_included', label: 'Benefits Included', fieldType: 'text', defaultValue: 'Parking, Free WiFi', isRequired: false, includeInPdf: true, displayOrder: 4, colSpan: 12 },

      { templateVersionId: ver.id, sectionId: secPaymentNotes.id, fieldKey: 'payment_method', label: 'Payment Method', fieldType: 'text', placeholder: 'e.g., Visa', isRequired: false, includeInPdf: true, displayOrder: 1, colSpan: 6 },
      { templateVersionId: ver.id, sectionId: secPaymentNotes.id, fieldKey: 'masked_card_number', label: 'Card No (Masked Only)', fieldType: 'text', placeholder: 'XXXX-XXXX-XXXX-8000', isRequired: false, includeInPdf: true, displayOrder: 2, colSpan: 6 },
      { templateVersionId: ver.id, sectionId: secPaymentNotes.id, fieldKey: 'booked_through_name', label: 'Booked And Payable Through (Company)', fieldType: 'text', defaultValue: 'Agoda Company Pte, Ltd.', isRequired: false, includeInPdf: true, displayOrder: 3, colSpan: 6 },
      { templateVersionId: ver.id, sectionId: secPaymentNotes.id, fieldKey: 'booked_through_address', label: 'Booked And Payable Through (Address)', fieldType: 'textarea', defaultValue: '36 Robinson Road, City House #20-01,\nSingapore 068877', isRequired: false, includeInPdf: true, displayOrder: 4, colSpan: 6 },
      { templateVersionId: ver.id, sectionId: secPaymentNotes.id, fieldKey: 'remarks', label: 'Remarks', fieldType: 'text', placeholder: 'e.g., NonSmoke, LargeBed', isRequired: false, includeInPdf: true, displayOrder: 5, colSpan: 6 },
      { templateVersionId: ver.id, sectionId: secPaymentNotes.id, fieldKey: 'guest_list', label: 'Guest List', fieldType: 'text', placeholder: 'Lead guest / guest list', isRequired: false, includeInPdf: true, displayOrder: 6, colSpan: 6 },
      { templateVersionId: ver.id, sectionId: secPaymentNotes.id, fieldKey: 'special_requests_note', label: 'Special Requests Note', fieldType: 'text', defaultValue: 'All special requests are subject to availability upon arrival', isRequired: false, includeInPdf: true, displayOrder: 7, colSpan: 12 },
      {
        templateVersionId: ver.id,
        sectionId: secPaymentNotes.id,
        fieldKey: 'items',
        label: 'Booking Line Item (Internal)',
        fieldType: 'repeater',
        isRequired: false,
        includeInCalc: false,
        displayOrder: 8,
        colSpan: 12,
        repeaterColumns: AGODA_REPEATER_COLS as unknown as Prisma.InputJsonValue,
      },
    ],
  });

  await prisma.templateMapping.createMany({
    data: [
      { templateVersionId: ver.id, sourceKey: 'dynamic.booking_id', pdfElementId: 'blk_agoda_details', label: 'Booking ID', isRequiredMapping: true },
      { templateVersionId: ver.id, sourceKey: 'dynamic.arrival_date', pdfElementId: 'blk_agoda_stay', label: 'Arrival Date', isRequiredMapping: true },
    ],
    skipDuplicates: true,
  });

  return tmpl;
}
