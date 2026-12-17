import { Prisma, type PrismaClient } from '@prisma/client';
import { closeDb, getPrisma } from '../src/db/prisma.js';
import { calculationService } from '../src/modules/calculations/calculation.service.js';
import { TOUR_OPERATOR_BLOCKS, TOUR_REPEATER_COLS } from './restoreTourOperator.js';
import { seedDatabase } from './seed.js';

export async function restoreVedagnaTourToPostgres(prisma: PrismaClient) {
  await seedDatabase(prisma);

  const company = await prisma.companySetting.findFirst();
  if (!company) {
    throw new Error('Company settings record not found');
  }

  const existingDefaults = { ...((company.invoiceDefaults as Record<string, unknown>) || {}) };
  delete existingDefaults.logoDataUrl;

  const updatedCompany = await prisma.companySetting.update({
    where: { id: company.id },
    data: {
      companyName: 'Vedagna Info Solutions',
      registeredName: 'Vedagna Info Solutions Private Limited',
      gstin: '37AABCV8500F1Z2',
      pan: 'AABCV8500F',
      address: 'Flat No 3-20-40, Main Road, Pattabhipuram, Guntur, Andhra Pradesh - 522002, India',
      stateCode: '37',
      stateName: 'Andhra Pradesh',
      pinCode: '522002',
      phone: '+91 8500338425',
      email: 'info@vispay.in',
      website: 'https://vispay.in',
      upiId: '8500338425@upi',
      signatoryName: 'Authorized Signatory',
      bankDetails: {
        bankName: 'HDFC Bank',
        accountName: 'Vedagna Info Solutions Private Limited',
        accountNumberMasked: '50200112126581',
        ifsc: 'HDFC0007970',
        branch: 'Pattabhipuram Main Branch, Guntur, AP',
      },
      invoiceDefaults: {
        ...existingDefaults,
        defaultCurrency: 'INR',
        financialYearStartMonth: 4,
        defaultSacCode: '998552',
        sacCategoryLabel: '(Tour Operator)',
        defaultPaymentTerms:
          '1. Tax invoice issued under Tour Operator Services (SAC 998552) as per GST rules.\n2. Subject to Guntur jurisdiction only.\n3. This is an authentic computer-generated GST tax invoice.',
        defaultFooter: 'This is an authentic computer-generated GST tax invoice.',
        roundingMode: 'HALF_UP',
        amountInWordsFormat: 'INDIAN',
        accentColor: '#0B6E4F',
        defaultThemeMode: 'light',
      } as Prisma.InputJsonValue,
    },
  });

  const gstCat = await prisma.templateCategory.findUniqueOrThrow({ where: { code: 'GST_TAX_INVOICE' } });
  const tmUser = await prisma.user.findFirst({
    where: { role: { code: { in: ['TEMPLATE_MANAGER', 'COMPANY_ADMIN'] } }, deletedAt: null },
  });
  const actorUser =
    (await prisma.user.findFirst({
      where: { role: { code: 'COMPANY_ADMIN' }, deletedAt: null },
    })) || tmUser;

  if (!tmUser || !actorUser) {
    throw new Error('Required admin/template user not found');
  }

  const tourTmpl = await prisma.template.upsert({
    where: { code: 'TOUR_OPERATOR_GST_V1' },
    update: {
      name: 'Tour Operator GST Tax Invoice',
      description:
        'A4 Tour Operator GST invoice with Booking & Itinerary Summary panel, SAC 998552 service table, green settlement panel, and flexible GST rates.',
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
      description:
        'A4 Tour Operator GST invoice with Booking & Itinerary Summary panel, SAC 998552 service table, green settlement panel, and flexible GST rates.',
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

  const praveen = await prisma.customer.upsert({
    where: { customerCode: 'CUST-TOUR-PRAVEEN' },
    update: {
      name: 'Praveen Kumar',
      customerType: 'B2C',
      email: 'Praveenkuma787@gmail.com',
      mobileNumber: '8712306045',
      gstin: null,
      billingAddress: 'Andhra Pradesh',
      stateCode: '37',
      stateName: 'Andhra Pradesh',
      pinCode: '',
      isArchived: false,
      deletedAt: null,
    },
    create: {
      customerCode: 'CUST-TOUR-PRAVEEN',
      name: 'Praveen Kumar',
      customerType: 'B2C',
      email: 'Praveenkuma787@gmail.com',
      mobileNumber: '8712306045',
      billingAddress: 'Andhra Pradesh',
      stateCode: '37',
      stateName: 'Andhra Pradesh',
      pinCode: '',
    },
  });

  const kashmirProduct = await prisma.product.upsert({
    where: { sku: 'TOUR-KSH-998552' },
    update: {
      name: 'Kashmir Honeymoon Special: Dal Lake Luxury Houseboat & Gulmarg Snow Wonderland',
      description: 'Holiday Tour Package: Hotel Accommodation, Sightseeing, Guided Transfers & Meal Plan',
      hsnSac: '998552',
      category: 'Tour Operator Services',
      unit: 'PKG',
      sellingPrice: 47619.05,
      costPrice: 38000,
      gstRate: 5,
      taxPreference: 'TAXABLE',
      isActive: true,
    },
    create: {
      sku: 'TOUR-KSH-998552',
      name: 'Kashmir Honeymoon Special: Dal Lake Luxury Houseboat & Gulmarg Snow Wonderland',
      description: 'Holiday Tour Package: Hotel Accommodation, Sightseeing, Guided Transfers & Meal Plan',
      hsnSac: '998552',
      category: 'Tour Operator Services',
      unit: 'PKG',
      sellingPrice: 47619.05,
      costPrice: 38000,
      gstRate: 5,
      taxPreference: 'TAXABLE',
      isActive: true,
    },
  });

  const existingPraveenInvoices = await prisma.invoice.findMany({
    where: { templateId: tourTmpl.id, customerId: praveen.id },
  });
  const existingDraft = existingPraveenInvoices.find(
    (inv) =>
      String((inv.dynamicFieldValues as Record<string, unknown>)?.booking_reference || '').replace('#', '') ===
      'AV-630086'
  );

  let draftId = existingDraft?.id;
  if (!existingDraft && tourTmpl.activeVersionId) {
    const rawItems = [
      {
        productId: kashmirProduct.id,
        itemName: kashmirProduct.name,
        description: kashmirProduct.description ?? undefined,
        hsnSac: '998552',
        quantity: 1,
        unit: 'PKG',
        unitPrice: 47619.05,
        discountType: 'NONE' as const,
        discountValue: 0,
        gstRate: 5,
        taxTreatment: 'TAXABLE' as const,
        isTaxInclusive: false,
      },
    ];

    const calc = calculationService.calculate({
      companyStateCode: updatedCompany.stateCode,
      placeOfSupplyCode: praveen.stateCode,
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

    const created = await prisma.invoice.create({
      data: {
        templateId: tourTmpl.id,
        templateVersionId: tourTmpl.activeVersionId,
        customerId: praveen.id,
        createdById: actorUser.id,
        documentStatus: 'DRAFT',
        paymentStatus: 'UNPAID',
        invoiceDate: new Date('2026-11-01'),
        dueDate: new Date('2026-11-16'),
        placeOfSupplyCode: praveen.stateCode,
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
          package_name: 'Kashmir Honeymoon Special: Dal Lake Luxury Houseboat & Gulmarg Snow Wonderland',
          booking_reference: '#AV-630086',
          travel_departure_date: '2027-01-17',
          return_date: '2027-01-23',
          number_of_guests: 2,
          adults_count: 2,
          has_children: false,
          children_count: 0,
          reconciliation_channel: 'CC',
        },
        notes: '',
        termsAndConditions:
          '1. Tax invoice issued under Tour Operator Services (SAC 998552) as per GST rules.\n2. Subject to Guntur jurisdiction only.\n3. This is an authentic computer-generated GST tax invoice.',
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
    draftId = created.id;
  }

  return {
    companyId: updatedCompany.id,
    companyName: updatedCompany.registeredName,
    templateId: tourTmpl.id,
    customerId: praveen.id,
    praveenDraftId: draftId,
    createdNewDraft: !existingDraft,
  };
}

const isDirectRun = process.argv[1]?.includes('restoreVedagnaTour');
if (isDirectRun) {
  getPrisma()
    .then((prisma) => restoreVedagnaTourToPostgres(prisma))
    .then((res) => {
      console.log('RESTORE_VEDAGNA_RESULT:', JSON.stringify(res, null, 2));
      return closeDb();
    })
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('Restore Vedagna Tour failed:', err);
      process.exit(1);
    });
}
