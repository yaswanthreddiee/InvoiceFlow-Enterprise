import { Prisma, type PrismaClient } from '@prisma/client';
import { env } from '../src/config/env.js';
import { PERMISSION_CATALOG, TEMPLATE_CATEGORY_SEED } from '../src/constants/indianStates.js';
import { getPrisma } from '../src/db/prisma.js';
import { calculationService } from '../src/modules/calculations/calculation.service.js';
import { hashPassword } from '../src/shared/crypto.js';
import { ANDAMAN_TEMPLATE_CODE, seedAndamanTemplate } from '../src/modules/templates/andamanTemplateDef.js';

const DEFAULT_PDF_BLOCKS = [
  { id: 'blk_logo', type: 'COMPANY_LOGO', label: 'Company Logo', visible: true, order: 1, zone: 'HEADER', alignment: 'left', widthPercent: 25 },
  { id: 'blk_company', type: 'COMPANY_DETAILS', label: 'Company Details & GSTIN', visible: true, order: 2, zone: 'HEADER', alignment: 'left', widthPercent: 45 },
  { id: 'blk_title', type: 'INVOICE_TITLE', label: 'Invoice Title', visible: true, order: 3, zone: 'HEADER', alignment: 'right', widthPercent: 30, customText: 'TAX INVOICE' },
  { id: 'blk_customer', type: 'CUSTOMER_DETAILS', label: 'Customer Billing & Shipping', visible: true, order: 4, zone: 'BODY', alignment: 'left', widthPercent: 60 },
  { id: 'blk_meta', type: 'INVOICE_METADATA', label: 'Invoice Number & Dates', visible: true, order: 5, zone: 'BODY', alignment: 'right', widthPercent: 40 },
  { id: 'blk_table', type: 'PRODUCT_TABLE', label: 'Line Items Table', visible: true, order: 6, zone: 'BODY', alignment: 'left', widthPercent: 100 },
  { id: 'blk_tax', type: 'TAX_SUMMARY', label: 'Tax Summary & Grand Total', visible: true, order: 7, zone: 'BODY', alignment: 'right', widthPercent: 50 },
  { id: 'blk_pay', type: 'PAYMENT_DETAILS', label: 'Bank Details & UPI QR', visible: true, order: 8, zone: 'BODY', alignment: 'left', widthPercent: 50 },
  { id: 'blk_terms', type: 'TERMS_AND_CONDITIONS', label: 'Terms & Conditions', visible: true, order: 9, zone: 'FOOTER', alignment: 'left', widthPercent: 65 },
  { id: 'blk_sig', type: 'SIGNATURE_AREA', label: 'Authorized Signatory', visible: true, order: 10, zone: 'FOOTER', alignment: 'right', widthPercent: 35 },
  { id: 'blk_footer', type: 'FOOTER', label: 'Document Footer', visible: true, order: 11, zone: 'FOOTER', alignment: 'center', widthPercent: 100, customText: 'This is a computer-generated invoice.' },
];

export async function archiveObsoleteDemoTemplates(prisma: PrismaClient): Promise<number> {
  const res = await prisma.template.updateMany({
    where: {
      deletedAt: null,
      status: 'PUBLISHED',
      code: { notIn: ['TOUR_OPERATOR_GST_V1', ANDAMAN_TEMPLATE_CODE] },
      OR: [
        { code: { in: ['GST_TAX_B2B_V1', 'SVC_CONSULTING_V1', 'VEDAGNA_TOUR_V1', 'VEDAGNA_GST_V1'] } },
        {
          name: {
            in: [
              'Vedagna Info Solutions Private Limited',
              'IT & Consulting Service Invoice',
              'Standard B2B GST Tax Invoice',
            ],
          },
        },
      ],
    },
    data: { status: 'ARCHIVED' },
  });
  return res.count;
}

export async function seedDatabase(prisma: PrismaClient): Promise<void> {
  // 1. Permissions
  const existingPermCodes = new Set(
    (await prisma.permission.findMany({ select: { code: true } })).map((p) => p.code),
  );
  const newlyIntroducedPaymentCodes = new Set(
    PERMISSION_CATALOG.filter((p) => p.code.startsWith('payments:') && !existingPermCodes.has(p.code)).map(
      (p) => p.code,
    ),
  );
  const newlyIntroducedDeleteDraft = !existingPermCodes.has('invoices:delete_draft');

  for (const p of PERMISSION_CATALOG) {
    await prisma.permission.upsert({
      where: { code: p.code },
      update: { module: p.module, action: p.action, description: p.description },
      create: { code: p.code, module: p.module, action: p.action, description: p.description },
    });
  }
  const allPerms = await prisma.permission.findMany();
  const permByCode = new Map(allPerms.map((p) => [p.code, p.id]));

  // 2. Roles
  const roleDefs = [
    {
      code: 'COMPANY_ADMIN',
      name: 'Company Administrator',
      description: 'Complete control over company settings, employees, templates, invoices, and audit logs.',
      perms: PERMISSION_CATALOG.map((p) => p.code),
    },
    {
      code: 'TEMPLATE_MANAGER',
      name: 'Template Manager',
      description: 'Creates, edits, versions, previews, and publishes dynamic invoice templates.',
      perms: ['templates:read_published', 'templates:write', 'templates:publish', 'templates:archive', 'products:read'],
    },
    {
      code: 'ACCOUNTS_MANAGER',
      name: 'Accounts Manager',
      description: 'Manages invoices, customers, products, payments, credit/debit notes, and financial reports.',
      perms: [
        'templates:read_published', 'customers:read', 'customers:write', 'products:read', 'products:read_cost',
        'products:write', 'invoices:write_draft', 'invoices:finalize', 'invoices:read_all', 'invoices:pdf',
        'invoices:cancel', 'notes:read', 'notes:write', 'payments:read', 'payments:write',
        'payments:mark_paid', 'payments:partial', 'payments:history',
        'reports:financial', 'reports:export', 'audit:read',
      ],
    },
    {
      code: 'EMPLOYEE',
      name: 'Employee / Invoice Operator',
      description: 'Selects published templates, creates and finalizes invoices, views customers, and records permitted payments.',
      perms: [
        'templates:read_published', 'customers:read', 'customers:write', 'products:read',
        'invoices:write_draft', 'invoices:finalize', 'invoices:read_own', 'invoices:pdf',
        'payments:read', 'payments:write', 'payments:mark_paid', 'payments:partial', 'payments:history',
      ],
    },
  ];

  const roleMap = new Map<string, string>();
  for (const r of roleDefs) {
    const role = await prisma.role.upsert({
      where: { code: r.code },
      update: { name: r.name, description: r.description, isSystem: true },
      create: { code: r.code, name: r.name, description: r.description, isSystem: true },
    });
    roleMap.set(r.code, role.id);

    const existingCount = await prisma.rolePermission.count({ where: { roleId: role.id } });
    if (existingCount === 0) {
      await prisma.rolePermission.createMany({
        data: r.perms
          .map((code) => permByCode.get(code))
          .filter((id): id is string => Boolean(id))
          .map((permissionId) => ({ roleId: role.id, permissionId, allowed: true })),
        skipDuplicates: true,
      });
    } else if (newlyIntroducedPaymentCodes.size > 0 && ['COMPANY_ADMIN', 'ACCOUNTS_MANAGER', 'EMPLOYEE'].includes(r.code)) {
      const paymentGrants = r.perms
        .filter((code) => code.startsWith('payments:'))
        .map((code) => permByCode.get(code))
        .filter((id): id is string => Boolean(id))
        .map((permissionId) => ({ roleId: role.id, permissionId, allowed: true }));
      if (paymentGrants.length > 0) {
        await prisma.rolePermission.createMany({ data: paymentGrants, skipDuplicates: true });
      }
    }
    if (existingCount > 0 && newlyIntroducedDeleteDraft && r.code === 'COMPANY_ADMIN') {
      const delPermId = permByCode.get('invoices:delete_draft');
      if (delPermId) {
        await prisma.rolePermission.createMany({
          data: [{ roleId: role.id, permissionId: delPermId, allowed: true }],
          skipDuplicates: true,
        });
      }
    }
  }

  // 3. Seed Sample Employees (using env password — never hardcoded prod credentials)
  const defaultPwdHash = await hashPassword(env.SEED_DEFAULT_PASSWORD);
  const seedUsers = [
    {
      employeeId: 'EMP-001',
      name: 'Company Admin',
      email: env.SEED_DEFAULT_ADMIN_EMAIL,
      department: 'Executive',
      designation: 'Administrator',
      roleCode: 'COMPANY_ADMIN',
    },
    {
      employeeId: 'EMP-002',
      name: 'Template Manager',
      email: 'templates@apextech.in',
      department: 'Operations',
      designation: 'Template Architect',
      roleCode: 'TEMPLATE_MANAGER',
    },
    {
      employeeId: 'EMP-003',
      name: 'Accounts Manager',
      email: 'accounts@apextech.in',
      department: 'Finance',
      designation: 'Accounts Lead',
      roleCode: 'ACCOUNTS_MANAGER',
    },
    {
      employeeId: 'EMP-004',
      name: 'Billing Operator',
      email: 'operator@apextech.in',
      department: 'Billing',
      designation: 'Invoice Executive',
      roleCode: 'EMPLOYEE',
    },
  ];

  const userMap = new Map<string, string>();
  for (const u of seedUsers) {
    const existing = await prisma.user.findUnique({ where: { email: u.email } });
    if (existing) {
      userMap.set(u.roleCode, existing.id);
    } else {
      const created = await prisma.user.create({
        data: {
          employeeId: u.employeeId,
          name: u.name,
          email: u.email,
          department: u.department,
          designation: u.designation,
          roleId: roleMap.get(u.roleCode)!,
          status: 'ACTIVE',
          emailVerified: true,
          passwordHash: defaultPwdHash,
          preferences: {
            themeMode: 'light',
            accentColor: '#155EEF',
            language: 'en',
            timezone: 'Asia/Kolkata',
            notifications: { inApp: true, email: true, sms: false, whatsapp: false },
          },
        },
      });
      userMap.set(u.roleCode, created.id);
    }
  }

  // 4. Company Settings & Invoice Sequence
  if ((await prisma.companySetting.count()) === 0) {
    await prisma.companySetting.create({
      data: {
        companyName: 'Demo Company',
        registeredName: 'Demo Company Private Limited',
        gstin: '29AABCA1234D1Z5',
        pan: 'AABCA1234D',
        address: 'Sample Business Park, Bengaluru, Karnataka',
        stateCode: '29',
        stateName: 'Karnataka',
        pinCode: '560001',
        phone: '+91 80 0000 0000',
        email: 'billing@example.local',
        website: 'https://example.local',
        upiId: 'billing@upi',
        signatoryName: 'Authorized Signatory',
        bankDetails: {
          bankName: 'Sample Bank Ltd.',
          accountName: 'Demo Company Pvt Ltd',
          accountNumberMasked: 'XXXX-XXXX-0001',
          ifsc: 'SAMP0000001',
          branch: 'Bengaluru Main',
        },
        invoiceDefaults: {
          defaultCurrency: 'INR',
          financialYearStartMonth: 4,
          defaultPaymentTerms: 'Payment due within 15 days from invoice date.',
          defaultFooter: 'Thank you for your business!',
          roundingMode: 'HALF_UP',
          amountInWordsFormat: 'INDIAN',
          accentColor: '#155EEF',
          defaultThemeMode: 'light',
        },
      },
    });
  }

  await prisma.invoiceSequence.upsert({
    where: { sequenceKey: 'DEFAULT' },
    update: {},
    create: {
      sequenceKey: 'DEFAULT',
      prefix: 'INV/',
      suffix: '',
      financialYear: '2026-27',
      startingNumber: 1,
      nextNumber: 2,
      digitCount: 4,
      resetRule: 'FINANCIAL_YEAR',
      isActive: true,
    },
  });

  await prisma.invoiceSequence.upsert({
    where: { sequenceKey: 'TOUR_OPERATOR_GST_V1' },
    update: {
      prefix: 'INV-VIS-876',
      financialYear: '',
      resetRule: 'NEVER',
      isActive: true,
    },
    create: {
      sequenceKey: 'TOUR_OPERATOR_GST_V1',
      prefix: 'INV-VIS-876',
      suffix: '',
      financialYear: '',
      startingNumber: 876,
      nextNumber: 876,
      digitCount: 1,
      resetRule: 'NEVER',
      isActive: true,
    },
  });

  // 5. Template Categories
  for (const cat of TEMPLATE_CATEGORY_SEED) {
    await prisma.templateCategory.upsert({
      where: { code: cat.code },
      update: { name: cat.name, description: cat.description },
      create: cat,
    });
  }
  const gstCat = await prisma.templateCategory.findUniqueOrThrow({ where: { code: 'GST_TAX_INVOICE' } });
  const svcCat = await prisma.templateCategory.findUniqueOrThrow({ where: { code: 'SERVICE_INVOICE' } });

  const adminId = userMap.get('COMPANY_ADMIN')!;
  const tmId = userMap.get('TEMPLATE_MANAGER')!;

  // 6. Dynamic Templates (Only Tour Operator GST Tax Invoice stays PUBLISHED in production/non-test)
  const nonTourStatus = process.env.NODE_ENV === 'test' ? 'PUBLISHED' : 'ARCHIVED';
  let gstTemplate = await prisma.template.findUnique({ where: { code: 'GST_TAX_B2B_V1' } });
  if (!gstTemplate) {
    gstTemplate = await prisma.template.create({
      data: {
        code: 'GST_TAX_B2B_V1',
        name: 'Standard B2B GST Tax Invoice',
        description: 'Indian GST invoice with conditional Buyer GSTIN, shipping address, and repeatable item rows.',
        categoryId: gstCat.id,
        status: nonTourStatus,
        supportsGst: true,
        defaultCurrency: 'INR',
        paperSize: 'A4',
        createdById: tmId,
      },
    });
    const ver = await prisma.templateVersion.create({
      data: {
        templateId: gstTemplate.id,
        versionNumber: 1,
        status: 'PUBLISHED',
        layoutConfig: DEFAULT_PDF_BLOCKS as unknown as Prisma.InputJsonValue,
        createdById: tmId,
        publishedById: tmId,
        publishedAt: new Date(),
        changeNote: 'Initial published GST template',
      },
    });
    await prisma.template.update({ where: { id: gstTemplate.id }, data: { activeVersionId: ver.id } });

    const secParty = await prisma.templateSection.create({
      data: { templateVersionId: ver.id, sectionKey: 'party_details', title: 'Transaction & Party Details', sectionType: 'STANDARD', displayOrder: 1, columns: 2 },
    });
    const secItems = await prisma.templateSection.create({
      data: { templateVersionId: ver.id, sectionKey: 'line_items', title: 'Products & Services', sectionType: 'REPEATER', displayOrder: 2, columns: 1 },
    });

    await prisma.templateField.createMany({
      data: [
        {
          templateVersionId: ver.id, sectionId: secParty.id, fieldKey: 'customer_registration_type',
          label: 'Customer Registration Type', fieldType: 'radio', isRequired: true, displayOrder: 1, colSpan: 6,
          defaultValue: 'BUSINESS',
          optionsConfig: [{ label: 'Business (GST Registered)', value: 'BUSINESS' }, { label: 'Individual / Unregistered', value: 'INDIVIDUAL' }],
        },
        {
          templateVersionId: ver.id, sectionId: secParty.id, fieldKey: 'buyer_gstin',
          label: 'Buyer GSTIN', fieldType: 'gstin', placeholder: '29ABCDE1234F1Z5', isRequired: true, displayOrder: 2, colSpan: 6,
          visibilityRule: { operator: 'AND', conditions: [{ field: 'customer_registration_type', op: 'eq', value: 'BUSINESS' }] },
        },
        {
          templateVersionId: ver.id, sectionId: secParty.id, fieldKey: 'enable_shipping',
          label: 'Ship to a different address', fieldType: 'checkbox', isRequired: false, displayOrder: 3, colSpan: 6, defaultValue: false,
        },
        {
          templateVersionId: ver.id, sectionId: secParty.id, fieldKey: 'shipping_address',
          label: 'Shipping Address', fieldType: 'address', isRequired: true, displayOrder: 4, colSpan: 12,
          visibilityRule: { operator: 'AND', conditions: [{ field: 'enable_shipping', op: 'eq', value: true }] },
        },
        {
          templateVersionId: ver.id, sectionId: secItems.id, fieldKey: 'items',
          label: 'Line Items', fieldType: 'repeater', isRequired: true, includeInCalc: true, displayOrder: 1, colSpan: 12,
        },
      ],
    });

    await prisma.templateCalculation.create({
      data: {
        templateVersionId: ver.id, calcKey: 'grand_total', formulaName: 'Grand Total with GST',
        formulaType: 'GST_ENGINE', outputFieldKey: 'grandTotal', expressionAst: 'ROUND(taxableAmount + totalTaxAmount + additionalCharges, 0)',
        executionOrder: 1, decimalPrecision: 2, roundingMode: 'HALF_UP',
      },
    });

    await prisma.templateMapping.createMany({
      data: [
        { templateVersionId: ver.id, sourceKey: 'company.companyName', pdfElementId: 'blk_company', label: 'Company', isRequiredMapping: true },
        { templateVersionId: ver.id, sourceKey: 'customer.name', pdfElementId: 'blk_customer', label: 'Customer', isRequiredMapping: true },
        { templateVersionId: ver.id, sourceKey: 'system.invoiceNumber', pdfElementId: 'blk_meta', label: 'Invoice Meta', isRequiredMapping: true },
        { templateVersionId: ver.id, sourceKey: 'calc.grandTotal', pdfElementId: 'blk_tax', label: 'Totals', isRequiredMapping: true },
      ],
    });
  }

  if (!(await prisma.template.findUnique({ where: { code: 'SVC_CONSULTING_V1' } }))) {
    const svcTmpl = await prisma.template.create({
      data: {
        code: 'SVC_CONSULTING_V1',
        name: 'IT & Consulting Service Invoice',
        description: 'Service invoice with project name and conditional timesheet upload.',
        categoryId: svcCat.id,
        status: nonTourStatus,
        supportsGst: true,
        defaultCurrency: 'INR',
        paperSize: 'A4',
        accentColor: '#0F766E',
        createdById: tmId,
      },
    });
    const ver = await prisma.templateVersion.create({
      data: {
        templateId: svcTmpl.id,
        versionNumber: 1,
        status: 'PUBLISHED',
        layoutConfig: DEFAULT_PDF_BLOCKS as unknown as Prisma.InputJsonValue,
        createdById: tmId,
        publishedById: tmId,
        publishedAt: new Date(),
      },
    });
    await prisma.template.update({ where: { id: svcTmpl.id }, data: { activeVersionId: ver.id } });
    const sec1 = await prisma.templateSection.create({
      data: { templateVersionId: ver.id, sectionKey: 'engagement', title: 'Project Engagement', sectionType: 'STANDARD', displayOrder: 1, columns: 2 },
    });
    const sec2 = await prisma.templateSection.create({
      data: { templateVersionId: ver.id, sectionKey: 'services', title: 'Service Deliverables', sectionType: 'REPEATER', displayOrder: 2, columns: 1 },
    });
    await prisma.templateField.createMany({
      data: [
        { templateVersionId: ver.id, sectionId: sec1.id, fieldKey: 'project_name', label: 'Project Name', fieldType: 'text', isRequired: true, displayOrder: 1, colSpan: 6 },
        {
          templateVersionId: ver.id, sectionId: sec1.id, fieldKey: 'billing_cycle', label: 'Billing Model', fieldType: 'dropdown',
          isRequired: true, displayOrder: 2, colSpan: 6, defaultValue: 'MILESTONE',
          optionsConfig: [{ label: 'Fixed Milestone', value: 'MILESTONE' }, { label: 'Time & Material', value: 'HOURLY' }],
        },
        { templateVersionId: ver.id, sectionId: sec2.id, fieldKey: 'items', label: 'Service Items', fieldType: 'repeater', isRequired: true, includeInCalc: true, displayOrder: 1, colSpan: 12 },
      ],
    });
    await prisma.templateMapping.createMany({
      data: [
        { templateVersionId: ver.id, sourceKey: 'company.companyName', pdfElementId: 'blk_company', label: 'Company', isRequiredMapping: true },
        { templateVersionId: ver.id, sourceKey: 'customer.name', pdfElementId: 'blk_customer', label: 'Customer', isRequiredMapping: true },
        { templateVersionId: ver.id, sourceKey: 'system.invoiceNumber', pdfElementId: 'blk_meta', label: 'Invoice Meta', isRequiredMapping: true },
        { templateVersionId: ver.id, sourceKey: 'calc.grandTotal', pdfElementId: 'blk_tax', label: 'Totals', isRequiredMapping: true },
      ],
    });
  }

  // 6c. Tour Operator GST Tax Invoice Template
  const TOUR_OPERATOR_BLOCKS = [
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
      mappedFieldKeys: ['package_name', 'booking_reference', 'travel_departure_date', 'return_date', 'number_of_guests', 'adults_count', 'children_count'],
    },
    { id: 'blk_table', type: 'PRODUCT_TABLE', label: 'Service Details Table', visible: true, order: 7, zone: 'BODY', alignment: 'left', widthPercent: 100, styleVariant: 'PANEL_MUTED' },
    { id: 'blk_pay', type: 'PAYMENT_DETAILS', label: 'Official Bank Payment Details', visible: true, order: 8, zone: 'BODY', alignment: 'left', widthPercent: 50, styleVariant: 'PANEL_ACCENT', customText: 'Official Bank Payment & Settlement Details:' },
    { id: 'blk_tax', type: 'TAX_SUMMARY', label: 'GST & Total Summary', visible: true, order: 9, zone: 'BODY', alignment: 'right', widthPercent: 50, styleVariant: 'PANEL_MUTED' },
    { id: 'blk_terms', type: 'TERMS_AND_CONDITIONS', label: 'Terms & Conditions', visible: true, order: 10, zone: 'FOOTER', alignment: 'left', widthPercent: 65 },
    { id: 'blk_sig', type: 'SIGNATURE_AREA', label: 'Authorized Signatory', visible: true, order: 11, zone: 'FOOTER', alignment: 'right', widthPercent: 35 },
    { id: 'blk_footer', type: 'FOOTER', label: 'Footer', visible: true, order: 12, zone: 'FOOTER', alignment: 'center', widthPercent: 100, customText: 'This is an authentic computer-generated GST tax invoice.' },
  ];

  const TOUR_REPEATER_COLS = [
    { key: 'productId', label: 'Tour Service / Catalog', type: 'product_lookup', visible: true, showInPdf: false },
    { key: 'itemName', label: 'Service Description', type: 'text', required: true, visible: true, showInPdf: true },
    { key: 'hsnSac', label: 'SAC Code', type: 'text', required: true, visible: true, showInPdf: true, defaultValue: '998552' },
    { key: 'quantity', label: 'Qty', type: 'number', required: true, visible: true, showInPdf: false, defaultValue: 1 },
    { key: 'unit', label: 'Unit', type: 'text', visible: true, showInPdf: false, defaultValue: 'PKG' },
    { key: 'unitPrice', label: 'Rate', type: 'number', required: true, visible: true, showInPdf: false },
    { key: 'gstRate', label: 'GST %', type: 'dropdown', visible: true, showInPdf: false, options: ['0', '5', '12', '18', '28'], defaultValue: 5 },
    { key: 'taxableAmount', label: 'Taxable Value', type: 'calculated', visible: true, showInPdf: true },
    { key: 'lineTotal', label: 'Line Total', type: 'calculated', visible: true, showInPdf: false },
  ];

  if (!(await prisma.template.findUnique({ where: { code: 'TOUR_OPERATOR_GST_V1' } }))) {
    const tourTmpl = await prisma.template.create({
      data: {
        code: 'TOUR_OPERATOR_GST_V1',
        name: 'Tour Operator GST Tax Invoice',
        description: 'A4 Tour Operator invoice with Booking & Itinerary Summary panel, SAC 998552 service table, green bank settlement panel, and flexible GST rates.',
        categoryId: gstCat.id,
        status: 'PUBLISHED',
        supportsGst: true,
        defaultCurrency: 'INR',
        paperSize: 'A4',
        accentColor: '#0B6E4F',
        createdById: tmId,
      },
    });
    const tVer = await prisma.templateVersion.create({
      data: {
        templateId: tourTmpl.id,
        versionNumber: 1,
        status: 'PUBLISHED',
        layoutConfig: TOUR_OPERATOR_BLOCKS as unknown as Prisma.InputJsonValue,
        createdById: tmId,
        publishedById: tmId,
        publishedAt: new Date(),
        changeNote: 'Tour Operator GST Tax Invoice initial published version',
      },
    });
    await prisma.template.update({ where: { id: tourTmpl.id }, data: { activeVersionId: tVer.id } });

    const tSecBooking = await prisma.templateSection.create({
      data: { templateVersionId: tVer.id, sectionKey: 'booking_itinerary', title: 'Booking & Itinerary Summary', sectionType: 'STANDARD', displayOrder: 1, columns: 2 },
    });
    const tSecSettle = await prisma.templateSection.create({
      data: { templateVersionId: tVer.id, sectionKey: 'settlement_meta', title: 'Payment & GST Preferences', sectionType: 'STANDARD', displayOrder: 2, columns: 2 },
    });
    const tSecServices = await prisma.templateSection.create({
      data: { templateVersionId: tVer.id, sectionKey: 'service_details', title: 'Service Details', sectionType: 'REPEATER', displayOrder: 3, columns: 1 },
    });

    await prisma.templateField.createMany({
      data: [
        { templateVersionId: tVer.id, sectionId: tSecBooking.id, fieldKey: 'package_name', label: 'Package / Tour Name', fieldType: 'text', placeholder: 'e.g., Kashmir Honeymoon Special: Dal Lake Luxury Houseboat', isRequired: true, includeInPdf: true, displayOrder: 1, colSpan: 6 },
        { templateVersionId: tVer.id, sectionId: tSecBooking.id, fieldKey: 'booking_reference', label: 'Booking Reference', fieldType: 'text', placeholder: 'e.g., #AV-630086', isRequired: true, includeInPdf: true, displayOrder: 2, colSpan: 6 },
        { templateVersionId: tVer.id, sectionId: tSecBooking.id, fieldKey: 'travel_departure_date', label: 'Travel Departure', fieldType: 'date', isRequired: true, includeInPdf: true, displayOrder: 3, colSpan: 6 },
        { templateVersionId: tVer.id, sectionId: tSecBooking.id, fieldKey: 'return_date', label: 'Return Date', fieldType: 'date', isRequired: true, includeInPdf: true, displayOrder: 4, colSpan: 6 },
        { templateVersionId: tVer.id, sectionId: tSecBooking.id, fieldKey: 'number_of_guests', label: 'Total Guests', fieldType: 'number', isRequired: true, includeInPdf: true, displayOrder: 5, colSpan: 4, defaultValue: 2, validationRules: { min: 1 } },
        { templateVersionId: tVer.id, sectionId: tSecBooking.id, fieldKey: 'adults_count', label: 'Adults', fieldType: 'number', isRequired: true, includeInPdf: true, displayOrder: 6, colSpan: 4, defaultValue: 2, validationRules: { min: 1 } },
        { templateVersionId: tVer.id, sectionId: tSecBooking.id, fieldKey: 'has_children', label: 'Include Children Count', fieldType: 'checkbox', isRequired: false, includeInPdf: false, displayOrder: 7, colSpan: 4, defaultValue: false },
        {
          templateVersionId: tVer.id, sectionId: tSecBooking.id, fieldKey: 'children_count', label: 'Children', fieldType: 'number', isRequired: false, includeInPdf: true, displayOrder: 8, colSpan: 4, defaultValue: 0, validationRules: { min: 0 },
          visibilityRule: { operator: 'AND', conditions: [{ field: 'has_children', op: 'eq', value: true }] },
          requiredRule: { operator: 'AND', conditions: [{ field: 'has_children', op: 'eq', value: true }] },
        },
        {
          templateVersionId: tVer.id, sectionId: tSecSettle.id, fieldKey: 'reconciliation_channel', label: 'Payment Reconciliation Channel', fieldType: 'dropdown', isRequired: false, includeInPdf: false, displayOrder: 1, colSpan: 6, defaultValue: 'CC',
          optionsConfig: [
            { label: 'Credit Card (CC)', value: 'CC' },
            { label: 'UPI', value: 'UPI' },
            { label: 'NEFT / RTGS Bank Transfer', value: 'BANK_TRANSFER' },
            { label: 'Cash', value: 'CASH' },
            { label: 'Payment Gateway', value: 'GATEWAY' },
          ],
        },
        { templateVersionId: tVer.id, sectionId: tSecSettle.id, fieldKey: 'buyer_gstin', label: 'Customer GSTIN (Optional)', fieldType: 'gstin', placeholder: '29ABCDE1234F1Z5', isRequired: false, includeInPdf: false, displayOrder: 2, colSpan: 6 },
        {
          templateVersionId: tVer.id, sectionId: tSecServices.id, fieldKey: 'items', label: 'Service Details Table', fieldType: 'repeater', isRequired: true, includeInCalc: true, displayOrder: 1, colSpan: 12,
          repeaterColumns: TOUR_REPEATER_COLS as unknown as Prisma.InputJsonValue,
        },
      ],
    });

    await prisma.templateCalculation.create({
      data: {
        templateVersionId: tVer.id, calcKey: 'tour_grand_total', formulaName: 'Tour Package Grand Total with GST',
        formulaType: 'GST_ENGINE', outputFieldKey: 'grandTotal', expressionAst: 'ROUND(taxableAmount + totalTaxAmount + additionalCharges, 0)',
        executionOrder: 1, decimalPrecision: 2, roundingMode: 'HALF_UP',
      },
    });

    await prisma.templateMapping.createMany({
      data: [
        { templateVersionId: tVer.id, sourceKey: 'company.companyName', pdfElementId: 'blk_company', label: 'Company Header', isRequiredMapping: true },
        { templateVersionId: tVer.id, sourceKey: 'customer.name', pdfElementId: 'blk_customer', label: 'Customer Details', isRequiredMapping: true },
        { templateVersionId: tVer.id, sourceKey: 'system.invoiceNumber', pdfElementId: 'blk_meta', label: 'Invoice Info', isRequiredMapping: true },
        { templateVersionId: tVer.id, sourceKey: 'dynamic.package_name', pdfElementId: 'blk_booking', label: 'Booking & Itinerary', isRequiredMapping: true },
        { templateVersionId: tVer.id, sourceKey: 'calc.grandTotal', pdfElementId: 'blk_tax', label: 'GST & Totals', isRequiredMapping: true },
      ],
    });
  }

  // 6d. Vedagna Holidays & Tours – Andaman Tour Tax Invoice (separate reusable template; Kashmir template untouched)
  await seedAndamanTemplate(prisma, tmId);

  // 7. Sample Customers & Products (seed test fixtures in test mode only; keep prod/dev clean)
  if (process.env.NODE_ENV !== 'test') {
    await archiveObsoleteDemoTemplates(prisma);
    return;
  }

  let cust1 = await prisma.customer.findUnique({ where: { customerCode: 'CUST-101' } });
  if (!cust1) {
    cust1 = await prisma.customer.create({
      data: {
        customerCode: 'CUST-101',
        name: 'Sample B2B Enterprise Pvt. Ltd.',
        customerType: 'B2B',
        email: 'ap@sample-enterprise.local',
        mobileNumber: '+91 98000 00001',
        gstin: '27AABCO5678E1Z2',
        pan: 'AABCO5678E',
        billingAddress: 'Plot 42, Industrial Area, Mumbai, Maharashtra',
        stateCode: '27',
        stateName: 'Maharashtra',
        pinCode: '400093',
      },
    });
  }
  if (!(await prisma.customer.findUnique({ where: { customerCode: 'CUST-102' } }))) {
    await prisma.customer.create({
      data: {
        customerCode: 'CUST-102',
        name: 'Local Karnataka Client LLP',
        customerType: 'B2B',
        email: 'finance@localclient.local',
        gstin: '29AAKFK9012B1Z8',
        billingAddress: 'Indiranagar, Bengaluru, Karnataka',
        stateCode: '29',
        stateName: 'Karnataka',
        pinCode: '560038',
      },
    });
  }

  let prod1 = await prisma.product.findUnique({ where: { sku: 'ERP-ENT-01' } });
  if (!prod1) {
    prod1 = await prisma.product.create({
      data: {
        sku: 'ERP-ENT-01',
        name: 'Enterprise Software License (Annual)',
        description: 'Multi-user annual license subscription.',
        hsnSac: '998314',
        category: 'Software',
        unit: 'LIC',
        sellingPrice: 75000,
        costPrice: 32000,
        gstRate: 18,
        taxPreference: 'TAXABLE',
      },
    });
  }
  if (!(await prisma.product.findUnique({ where: { sku: 'SVC-IMPL-02' } }))) {
    await prisma.product.create({
      data: {
        sku: 'SVC-IMPL-02',
        name: 'Implementation & Consulting',
        description: 'Engineering advisory hours.',
        hsnSac: '998313',
        category: 'Services',
        unit: 'HRS',
        sellingPrice: 3500,
        costPrice: 1800,
        gstRate: 18,
        taxPreference: 'TAXABLE',
      },
    });
  }
  if (!(await prisma.product.findUnique({ where: { sku: 'TOUR-PKG-998552' } }))) {
    await prisma.product.create({
      data: {
        sku: 'TOUR-PKG-998552',
        name: 'Holiday Tour Package (SAC 998552)',
        description: 'Holiday Tour Package: Hotel Accommodation, Sightseeing, Guided Transfers & Meal Plan',
        hsnSac: '998552',
        category: 'Tour Operator Services',
        unit: 'PKG',
        sellingPrice: 47619.05,
        costPrice: 38000,
        gstRate: 5,
        taxPreference: 'TAXABLE',
      },
    });
  }

  // 8. Sample Issued Invoice
  if ((await prisma.invoice.count()) === 0 && gstTemplate.activeVersionId) {
    const calc = calculationService.calculate({
      companyStateCode: '29',
      placeOfSupplyCode: '27',
      currencyCode: 'INR',
      isReverseCharge: false,
      supportsGst: true,
      invoiceDiscountType: 'NONE',
      invoiceDiscountValue: 0,
      additionalCharges: 0,
      roundingMode: 'HALF_UP',
      items: [
        {
          productId: prod1.id,
          itemName: prod1.name,
          hsnSac: prod1.hsnSac,
          quantity: 1,
          unit: prod1.unit,
          unitPrice: 75000,
          gstRate: 18,
        },
      ],
    });

    await prisma.invoice.create({
      data: {
        invoiceNumber: 'INV/2026-27/0001',
        templateId: gstTemplate.id,
        templateVersionId: gstTemplate.activeVersionId,
        customerId: cust1.id,
        createdById: adminId,
        documentStatus: 'ISSUED',
        paymentStatus: 'UNPAID',
        invoiceDate: new Date('2026-12-01'),
        dueDate: new Date('2026-12-20'),
        placeOfSupplyCode: '27',
        subtotalAmount: Number(calc.breakdown.subtotalAmount),
        taxableAmount: Number(calc.breakdown.taxableAmount),
        igstAmount: Number(calc.breakdown.igstAmount),
        grandTotal: Number(calc.breakdown.grandTotal),
        outstandingAmount: Number(calc.breakdown.grandTotal),
        finalizedAt: new Date(),
        issuedAt: new Date(),
        items: {
          create: calc.items.map((item, idx) => ({
            productId: item.productId || null,
            lineOrder: idx + 1,
            itemName: item.itemName,
            hsnSac: item.hsnSac,
            quantity: item.quantity,
            unit: item.unit,
            unitPrice: item.unitPrice,
            gstRate: item.gstRate,
            taxableAmount: item.taxableAmount,
            igstAmount: item.igstAmount,
            lineTotal: item.lineTotal,
          })),
        },
      },
    });
  }
}

// CLI entrypoint (`npx tsx prisma/seed.ts`)
const isDirectRun = process.argv[1]?.includes('seed');
if (isDirectRun) {
  getPrisma()
    .then((prisma) => seedDatabase(prisma))
    .then(() => {
      console.log('Seed completed successfully');
      process.exit(0);
    })
    .catch((err) => {
      console.error('Seed failed:', err);
      process.exit(1);
    });
}
