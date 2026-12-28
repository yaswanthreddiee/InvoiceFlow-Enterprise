import fs from 'node:fs';
import { chromium, type Browser } from 'playwright-core';
import QRCode from 'qrcode';
import { env } from '../../config/env.js';
import { INDIAN_STATES } from '../../constants/indianStates.js';
import { getPrisma } from '../../db/prisma.js';
import { NotFoundError } from '../../shared/errors.js';
import { amountToIndianWords } from '../calculations/calculation.service.js';
import { companyService, TOUR_OPERATOR_SEQUENCE_KEY } from '../company/company.service.js';
import { fileService } from '../files/file.service.js';
import { formatAddressParts } from '../invoices/invoice.service.js';
import { logger } from '../../shared/logger.js';
import { compileAndamanInvoiceHtml } from './andamanPdfTemplate.js';
import { compileAgodaBookingHtml } from './agodaPdfTemplate.js';

function escapeHtml(val: unknown): string {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatAddressLine(addr: unknown, stateName: unknown, pinCode: unknown, city?: unknown): string {
  return formatAddressParts(addr, stateName, pinCode, city);
}

function formatPdfDate(val: unknown): string {
  if (!val) return '—';
  const raw = typeof val === 'string' ? val.trim() : val instanceof Date ? val.toISOString().slice(0, 10) : String(val).trim();
  const isoPrefix = /^(\d{4}-\d{2}-\d{2})(?:T.*)?$/.exec(raw);
  const d = new Date(isoPrefix ? `${isoPrefix[1]}T00:00:00Z` : raw);
  if (Number.isNaN(d.getTime())) return escapeHtml(raw);
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

interface PdfLayoutBlockRaw {
  id: string;
  type: string;
  label: string;
  visible: boolean;
  order: number;
  zone: string;
  alignment?: string;
  styleVariant?: string;
  mappedFieldKeys?: string[];
  customText?: string;
}

interface RepeaterColRaw {
  key: string;
  label: string;
  visible: boolean;
  showInPdf?: boolean;
}

function formatMoney(val: unknown, currency = 'INR'): string {
  const num = Number(val || 0);
  const locale = currency === 'INR' ? 'en-IN' : 'en-US';
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number.isFinite(num) ? num : 0);
}

function resolveChromiumPath(): string | undefined {
  if (env.CHROMIUM_EXECUTABLE_PATH && fs.existsSync(env.CHROMIUM_EXECUTABLE_PATH)) {
    return env.CHROMIUM_EXECUTABLE_PATH;
  }
  const candidates = [
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/usr/bin/google-chrome',
  ];
  return candidates.find((p) => fs.existsSync(p));
}

let sharedBrowser: Browser | null = null;
let browserLaunchPromise: Promise<Browser> | null = null;

async function getBrowser(): Promise<Browser> {
  if (sharedBrowser && sharedBrowser.isConnected()) return sharedBrowser;
  if (!browserLaunchPromise) {
    const executablePath = resolveChromiumPath();
    browserLaunchPromise = chromium
      .launch({
        ...(executablePath ? { executablePath } : {}),
        headless: true,
        args: [
          '--no-sandbox',
          '--disable-setuid-sandbox',
          ...(process.platform === 'linux' ? ['--disable-dev-shm-usage'] : []),
        ],
      })
      .then((browser) => {
        sharedBrowser = browser;
        browser.on('disconnected', () => {
          if (sharedBrowser === browser) sharedBrowser = null;
        });
        return browser;
      })
      .finally(() => {
        browserLaunchPromise = null;
      });
  }
  return browserLaunchPromise;
}

export async function closePdfBrowser(): Promise<void> {
  if (browserLaunchPromise) {
    await browserLaunchPromise.catch(() => {});
  }
  if (sharedBrowser) {
    await sharedBrowser.close();
    sharedBrowser = null;
  }
}

export async function renderHtmlToPdfBuffer(
  html: string,
  paperSize = 'A4',
  options?: { hideHeaderFooter?: boolean; marginMm?: { top: number; right: number; bottom: number; left: number } }
): Promise<Buffer> {
  const browser = await getBrowser();
  const context = await browser.newContext();
  const page = await context.newPage();
  try {
    await page.setContent(html, { waitUntil: 'domcontentloaded', timeout: env.PDF_TIMEOUT_MS });
    const format = paperSize === 'A5' ? 'A5' : paperSize === 'LETTER' ? 'Letter' : 'A4';
    const m = options?.marginMm;
    const hideHf = Boolean(options?.hideHeaderFooter);
    const pdfUint8 = await page.pdf({
      format,
      printBackground: true,
      displayHeaderFooter: !hideHf,
      ...(hideHf
        ? {}
        : {
            headerTemplate: '<div></div>',
            footerTemplate:
              '<div style="font-size:8px;color:#64748b;width:100%;text-align:right;padding-right:14mm;">Page <span class="pageNumber"></span> of <span class="totalPages"></span></div>',
          }),
      margin: m
        ? { top: `${m.top}mm`, right: `${m.right}mm`, bottom: `${m.bottom}mm`, left: `${m.left}mm` }
        : { top: '12mm', right: '12mm', bottom: '16mm', left: '12mm' },
    });
    return Buffer.from(pdfUint8);
  } finally {
    await page.close().catch(() => {});
    await context.close().catch(() => {});
  }
}

export const pdfService = {
  async compileInvoiceHtml(invoiceId: string): Promise<{ html: string; paperSize: string; safeFileName: string }> {
    const prisma = await getPrisma();
    const inv = await prisma.invoice.findUnique({
      where: { id: invoiceId },
      include: {
        items: { orderBy: { lineOrder: 'asc' } },
        snapshot: true,
        customer: true,
        template: true,
        templateVersion: {
          include: { fields: { orderBy: { displayOrder: 'asc' } } },
        },
        payments: { where: { status: 'COMPLETED' }, orderBy: { paymentDate: 'desc' } },
      },
    });
    if (!inv) throw new NotFoundError('Invoice not found');

    const companySnap =
      (inv.snapshot?.companySnapshot as Record<string, unknown>) ||
      ((await companyService.getProfile()) as unknown as Record<string, unknown>);
    const customCust = (inv.customCustomer as Record<string, unknown> | null) || null;
    const customerSnap = (inv.snapshot?.customerSnapshot as Record<string, unknown>) || {
      name: inv.customer?.name || customCust?.name || 'Walk-in Customer',
      email: inv.customer?.email || customCust?.email || '',
      mobileNumber: inv.customer?.mobileNumber || customCust?.mobileNumber || '',
      billingAddress: inv.customer?.billingAddress || customCust?.billingAddress || '',
      stateName: inv.customer?.stateName || customCust?.stateName || '',
      pinCode: inv.customer?.pinCode || customCust?.pinCode || '',
      gstin: inv.customer?.gstin || customCust?.gstin || '',
    };
    const tmplSnap = (inv.snapshot?.templateVersionSnapshot as Record<string, unknown>) || {};
    const breakdown = (inv.snapshot?.calculationBreakdown as Record<string, unknown>) || {
      subtotalAmount: Number(inv.subtotalAmount).toFixed(2),
      discountAmount: Number(inv.discountAmount).toFixed(2),
      taxableAmount: Number(inv.taxableAmount).toFixed(2),
      cgstAmount: Number(inv.cgstAmount).toFixed(2),
      sgstAmount: Number(inv.sgstAmount).toFixed(2),
      igstAmount: Number(inv.igstAmount).toFixed(2),
      utgstAmount: Number(inv.utgstAmount).toFixed(2),
      totalTaxAmount: (Number(inv.cgstAmount) + Number(inv.sgstAmount) + Number(inv.igstAmount) + Number(inv.utgstAmount)).toFixed(2),
      additionalCharges: Number(inv.additionalCharges).toFixed(2),
      roundingAdjustment: Number(inv.roundingAdjustment).toFixed(2),
      grandTotal: Number(inv.grandTotal).toFixed(2),
      amountInWords: amountToIndianWords(Number(inv.grandTotal), inv.currencyCode),
    };

    const companyName = String(companySnap.registeredName || companySnap.companyName || 'Company');
    const accent = String(tmplSnap.accentColor || inv.template.accentColor || '#155EEF');
    const paperSize = String(tmplSnap.paperSize || inv.template.paperSize || 'A4');
    const layoutBlocks: PdfLayoutBlockRaw[] = Array.isArray(tmplSnap.layoutConfig)
      ? (tmplSnap.layoutConfig as unknown as PdfLayoutBlockRaw[])
      : Array.isArray(inv.templateVersion.layoutConfig)
      ? (inv.templateVersion.layoutConfig as unknown as PdfLayoutBlockRaw[])
      : [];

    const orderedBlocks = [...layoutBlocks].filter((b) => b.visible).sort((a, b) => a.order - b.order);
    const getBlock = (type: string) => orderedBlocks.find((x) => x.type === type);
    const isBlockVisible = (type: string) => {
      const b = layoutBlocks.find((x) => x.type === type);
      return b ? b.visible : true;
    };

    const titleBlock = getBlock('INVOICE_TITLE');
    const metadataBlock = getBlock('INVOICE_METADATA');
    const customerBlock = getBlock('CUSTOMER_DETAILS');
    const tableBlock = getBlock('PRODUCT_TABLE');
    const paymentBlock = getBlock('PAYMENT_DETAILS');
    const taxSummaryBlock = getBlock('TAX_SUMMARY');
    const termsBlock = getBlock('TERMS_AND_CONDITIONS');
    const sigBlock = getBlock('SIGNATURE_AREA');
    const footerBlock = getBlock('FOOTER');
    const dynamicPanels = orderedBlocks.filter((b) => b.type === 'DYNAMIC_PANEL');

    const titleText = titleBlock?.customText || 'TAX INVOICE';
    const footerText = footerBlock?.customText || 'Computer-generated invoice.';
    const isHeaderMeta = metadataBlock?.zone === 'HEADER';
    const isPillTitle = titleBlock?.styleVariant === 'PILL_BADGE';
    const isMutedCustomer = customerBlock?.styleVariant === 'PANEL_MUTED';
    const isMutedTable = tableBlock?.styleVariant === 'PANEL_MUTED';
    const isAccentPayment = paymentBlock?.styleVariant === 'PANEL_ACCENT';
    const isMutedSummary = taxSummaryBlock?.styleVariant === 'PANEL_MUTED';

    const dynamicValues = (inv.dynamicFieldValues as Record<string, unknown>) || {};
    const companyDefaults = (companySnap.invoiceDefaults as Record<string, unknown>) || {};
    const displaySacCode = String(companyDefaults.defaultSacCode || inv.items.find((i) => i.hsnSac)?.hsnSac || '');
    const sacCategoryLabel = String(companyDefaults.sacCategoryLabel || '').trim();
    const logoDataUrl = companySnap.logoDataUrl ? String(companySnap.logoDataUrl) : '';
    const signatureDataUrl = companySnap.signatureDataUrl ? String(companySnap.signatureDataUrl) : '';

    const posState = INDIAN_STATES.find((s) => s.code === inv.placeOfSupplyCode);
    const posLabel = posState ? `${posState.name} (${posState.code})` : inv.placeOfSupplyCode;

    const upiId = String(companySnap.upiId || '');
    const upiUri = upiId
      ? `upi://pay?pa=${encodeURIComponent(upiId)}&pn=${encodeURIComponent(companyName)}&am=${breakdown.grandTotal}&cu=${inv.currencyCode}&tn=${encodeURIComponent(inv.invoiceNumber || 'DRAFT')}`
      : '';
    const qrSvg = upiUri && !isAccentPayment ? await QRCode.toString(upiUri, { type: 'svg', width: 72, margin: 1 }) : '';

    const bankDetails = (companySnap.bankDetails as Record<string, unknown>) || {};

    const isTourOperator = inv.template.code === TOUR_OPERATOR_SEQUENCE_KEY;
    const isAndamanTour = inv.template.code === 'VEDAGNA_ANDAMAN_TOUR_GST_V1';
    const hasInclusiveItems = inv.items.some((i) => Boolean(i.isTaxInclusive));
    const displayCompanyBrand = isAndamanTour ? 'VEDAGNA HOLIDAYS & TOURS' : companyName;
    const displayCompanySub = isAndamanTour
      ? `${companyName} – Guntur, Andhra Pradesh, India`
      : '';
    const amountWordsRaw = String(inv.snapshot?.amountInWords || breakdown.amountInWords || '');
    const displayAmountWords =
      isAndamanTour && hasInclusiveItems && amountWordsRaw && !amountWordsRaw.toLowerCase().includes('gst included')
        ? `${amountWordsRaw} (GST included).`
        : amountWordsRaw;
    const recordedRefs = (inv.payments || [])
      .map((p) => p.transactionReference)
      .filter((r): r is string => Boolean(r && r.trim()));
    const dynamicRefs = String(dynamicValues.transaction_references || '')
      .split(/[\n,]+/)
      .map((r) => r.trim())
      .filter(Boolean);
    const allTransactionRefs = Array.from(new Set([...recordedRefs, ...dynamicRefs]));
    const andamanPaymentChannel = String(
      inv.payments?.[0]?.paymentMethod || dynamicValues.payment_channel || ''
    );
    const andamanSettlementBank = String(dynamicValues.settlement_bank_account || '');
    const andamanBookingRef = String(dynamicValues.booking_reference || '');
    const andamanDays = dynamicValues.number_of_days !== undefined && dynamicValues.number_of_days !== ''
      ? String(dynamicValues.number_of_days)
      : '';
    // Determine dynamic columns configured on template repeater field
    const repeaterField = inv.templateVersion.fields.find((f) => f.fieldType === 'repeater');
    const rawCols = Array.isArray(repeaterField?.repeaterColumns)
      ? (repeaterField.repeaterColumns as unknown as RepeaterColRaw[])
      : [];
    const configuredPdfCols = rawCols.some((c) => c.showInPdf !== undefined)
      ? rawCols.filter(
          (c) =>
            c.showInPdf !== false &&
            c.key !== 'productId' &&
            ((!isTourOperator && !isAndamanTour) || c.key !== 'discountValue')
        )
      : null;

    const isNumericCol = (key: string) =>
      ['quantity', 'unitPrice', 'discountValue', 'gstRate', 'taxableAmount', 'lineTotal'].includes(key);

    const tableHeadHtml = configuredPdfCols
      ? `<tr>
          <th style="width:36px">#</th>
          ${configuredPdfCols
            .map((c) => {
              const lbl = c.key === 'taxableAmount' ? `${c.label} (${inv.currencyCode === 'INR' ? '₹' : inv.currencyCode})` : c.label;
              return `<th class="${isNumericCol(c.key) ? 'num' : ''}">${escapeHtml(lbl)}</th>`;
            })
            .join('')}
        </tr>`
      : `<tr>
          <th>#</th>
          <th>Item &amp; Description</th>
          <th>HSN/SAC</th>
          <th class="num">Qty</th>
          <th class="num">Rate</th>
          ${isTourOperator ? '' : '<th class="num">Disc</th>'}
          ${inv.template.supportsGst ? '<th class="num">GST %</th>' : ''}
          <th class="num">Taxable</th>
          <th class="num">Total</th>
        </tr>`;

    const rowsHtml = inv.items
      .map((item, idx) => {
        if (configuredPdfCols) {
          const cells = configuredPdfCols
            .map((c) => {
              switch (c.key) {
                case 'itemName':
                  return `<td><strong>${escapeHtml(item.itemName)}</strong>${item.description ? `<div class="muted">${escapeHtml(item.description)}</div>` : ''}</td>`;
                case 'hsnSac':
                  return `<td>${escapeHtml(item.hsnSac)}</td>`;
                case 'quantity':
                  return `<td class="num">${Number(item.quantity)} ${escapeHtml(item.unit)}</td>`;
                case 'unit':
                  return `<td>${escapeHtml(item.unit)}</td>`;
                case 'unitPrice':
                  return `<td class="num">${formatMoney(item.unitPrice, inv.currencyCode)}</td>`;
                case 'discountValue':
                  return `<td class="num">${formatMoney(item.discountAmount, inv.currencyCode)}</td>`;
                case 'gstRate':
                  return `<td class="num">${Number(item.gstRate)}%</td>`;
                case 'taxableAmount':
                  return `<td class="num"><strong>${formatMoney(item.taxableAmount, inv.currencyCode)}</strong></td>`;
                case 'lineTotal':
                  return `<td class="num"><strong>${formatMoney(item.lineTotal, inv.currencyCode)}</strong></td>`;
                default:
                  return `<td>${escapeHtml((item.customColumns as Record<string, unknown>)?.[c.key] ?? '—')}</td>`;
              }
            })
            .join('');
          return `<tr><td>${idx + 1}</td>${cells}</tr>`;
        }
        return `
        <tr>
          <td>${idx + 1}</td>
          <td><strong>${escapeHtml(item.itemName)}</strong>${item.description ? `<div class="muted">${escapeHtml(item.description)}</div>` : ''}</td>
          <td>${escapeHtml(item.hsnSac)}</td>
          <td class="num">${Number(item.quantity)} ${escapeHtml(item.unit)}</td>
          <td class="num">${formatMoney(item.unitPrice, inv.currencyCode)}</td>
          ${isTourOperator ? '' : `<td class="num">${formatMoney(item.discountAmount, inv.currencyCode)}</td>`}
          ${inv.template.supportsGst ? `<td class="num">${Number(item.gstRate)}%</td>` : ''}
          <td class="num">${formatMoney(item.taxableAmount, inv.currencyCode)}</td>
          <td class="num"><strong>${formatMoney(item.lineTotal, inv.currencyCode)}</strong></td>
        </tr>`;
      })
      .join('');

    // Dynamic panels HTML (e.g. Booking & Itinerary Summary)
    const panelKeySet = new Set<string>();
    for (const dp of dynamicPanels) {
      for (const k of dp.mappedFieldKeys ?? []) panelKeySet.add(k);
    }
    if (isAndamanTour) {
      panelKeySet.add('payment_channel');
      panelKeySet.add('settlement_bank_account');
      panelKeySet.add('transaction_references');
    }

    const dynamicPanelsHtml = dynamicPanels
      .map((panel) => {
        const panelFields = (panel.mappedFieldKeys ?? [])
          .map((k) => inv.templateVersion.fields.find((f) => f.fieldKey === k))
          .filter((f): f is NonNullable<typeof f> => Boolean(f));
        const itemsHtml = panelFields
          .map((f, i) => {
            const raw = dynamicValues[f.fieldKey];
            if (raw === undefined || raw === null || raw === '') return '';
            const disp =
              typeof raw === 'boolean'
                ? raw ? 'Yes' : 'No'
                : f.fieldType === 'date'
                ? formatPdfDate(raw)
                : escapeHtml(raw);
            if (f.fieldType === 'textarea') {
              return `<div class="kv-line" style="margin-top:3px"><span>${escapeHtml(f.label)}:</span> <span style="white-space:pre-wrap;overflow-wrap:anywhere"><strong>${disp}</strong></span></div>`;
            }
            if (i === 0 && f.fieldType === 'text' && !isAndamanTour) {
              return `<div style="font-weight:700;font-size:11.5px;color:#0f172a;margin-bottom:4px">${disp}</div>`;
            }
            return `<div class="kv-line">${escapeHtml(f.label)}: <strong>${disp}</strong></div>`;
          })
          .filter(Boolean)
          .join('');
        if (isAndamanTour && !itemsHtml) return '';
        const isFullWidth = isAndamanTour && (panel as { widthPercent?: number }).widthPercent === 100;
        return `<div class="${isFullWidth ? 'panel-muted' : 'box'}" style="${isFullWidth ? 'margin-bottom:14px;padding:10px 14px' : ''}">
          <div class="panel-heading">${escapeHtml(panel.customText || panel.label)}</div>
          ${itemsHtml}
        </div>`;
      })
      .filter(Boolean);

    const dynamicBodySidePanelsHtml = isAndamanTour
      ? dynamicPanelsHtml.filter((h) => !h.includes('margin-bottom:14px;padding:10px 14px')).join('')
      : dynamicPanelsHtml.join('');
    const dynamicBodyFullPanelsHtml = isAndamanTour
      ? dynamicPanelsHtml.filter((h) => h.includes('margin-bottom:14px;padding:10px 14px')).join('')
      : '';

    const extraPdfFieldsHtml = inv.templateVersion.fields
      .filter(
        (f) =>
          f.includeInPdf &&
          !panelKeySet.has(f.fieldKey) &&
          f.fieldType !== 'repeater' &&
          f.fieldType !== 'hidden' &&
          dynamicValues[f.fieldKey] !== undefined &&
          dynamicValues[f.fieldKey] !== '' &&
          dynamicValues[f.fieldKey] !== false
      )
      .map((f) => {
        const raw = dynamicValues[f.fieldKey];
        const disp = f.fieldType === 'date' ? formatPdfDate(raw) : escapeHtml(raw);
        return `<div><strong>${escapeHtml(f.label)}:</strong> ${disp}</div>`;
      })
      .join('');

    const uniformGstRate = (() => {
      const rates = Array.from(new Set(inv.items.filter((i) => Number(i.gstRate) > 0).map((i) => Number(i.gstRate))));
      return rates.length === 1 ? rates[0] : null;
    })();

    const paidAmountNum = Number(inv.paidAmount || 0);
    const outstandingNum = Number(inv.outstandingAmount || 0);
    const reconChannel = String(inv.payments?.[0]?.paymentMethod || dynamicValues.reconciliation_channel || '');
    const customerGstin = String(dynamicValues.buyer_gstin || customerSnap.gstin || '');

    const formattedCustomerAddr = formatAddressLine(
      customerSnap.billingAddress,
      customerSnap.stateName,
      customerSnap.pinCode,
      customCust?.city
    );
    const formattedCompanyAddr = formatAddressLine(companySnap.address, companySnap.stateName, companySnap.pinCode);

    if (inv.template.code === 'AGODA_HOTEL_BOOKING_V1') {
      const agodaHtml = compileAgodaBookingHtml({
        clientName: String(customerSnap.name || ''),
        termsAndConditions: inv.termsAndConditions || undefined,
        signatureDataUrl: signatureDataUrl || undefined,
        dynamicValues,
      });
      const safeFileName = `${(inv.invoiceNumber || `booking-${inv.id}`).replace(/[^a-zA-Z0-9_-]/g, '-')}.pdf`;
      return { html: agodaHtml, paperSize: 'A4', safeFileName };
    }

    if (inv.template.code === 'VEDAGNA_ANDAMAN_TOUR_GST_V1') {
      const invDateRaw = inv.invoiceDate instanceof Date ? inv.invoiceDate : new Date(String(inv.invoiceDate));
      const fullInvoiceDate = Number.isNaN(invDateRaw.getTime())
        ? formatPdfDate(inv.invoiceDate)
        : invDateRaw.toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
      const andamanHtml = compileAndamanInvoiceHtml({
        invoiceNumber: inv.invoiceNumber || 'DRAFT',
        invoiceDateFormatted: fullInvoiceDate,
        placeOfSupplyLabel: posLabel,
        currencyCode: inv.currencyCode,
        paymentStatus: inv.paymentStatus,
        paidAmount: paidAmountNum,
        outstandingAmount: outstandingNum,
        notes: inv.notes || undefined,
        termsAndConditions: inv.termsAndConditions || undefined,
        company: {
          companyName: String(companySnap.companyName || 'Vedagna Info Solutions'),
          registeredName: companyName,
          address: formattedCompanyAddr || String(companySnap.address || ''),
          gstin: String(companySnap.gstin || ''),
          pan: String(companySnap.pan || ''),
          email: String(companySnap.email || ''),
          phone: String(companySnap.phone || ''),
          upiId,
          signatoryName: String(companySnap.signatoryName || 'Authorized Signatory'),
          logoDataUrl: logoDataUrl || undefined,
          signatureDataUrl: signatureDataUrl || undefined,
          bankName: String(bankDetails.bankName || ''),
          accountName: String(bankDetails.accountName || ''),
          accountNumberMasked: String(bankDetails.accountNumberMasked || ''),
          ifsc: String(bankDetails.ifsc || ''),
          branch: String(bankDetails.branch || ''),
        },
        customer: {
          name: String(customerSnap.name || 'Customer'),
          address: (() => {
            const rawAddr = String(customerSnap.billingAddress || '').trim();
            return /\b\d{6}\b/.test(rawAddr) ? rawAddr : formattedCustomerAddr || rawAddr;
          })(),
          mobileNumber: String(customerSnap.mobileNumber || ''),
          email: String(customerSnap.email || ''),
          gstin: customerGstin,
        },
        dynamicValues,
        items: inv.items.map((item) => ({
          itemName: item.itemName,
          description: item.description,
          hsnSac: item.hsnSac,
          quantity: Number(item.quantity),
          unit: item.unit,
          unitPrice: Number(item.unitPrice),
          gstRate: Number(item.gstRate),
          isTaxInclusive: Boolean(item.isTaxInclusive),
          taxableAmount: Number(item.taxableAmount),
          lineTotal: Number(item.lineTotal),
        })),
        breakdown: {
          subtotalAmount: String(breakdown.subtotalAmount || '0.00'),
          taxableAmount: String(breakdown.taxableAmount || '0.00'),
          cgstAmount: String(breakdown.cgstAmount || '0.00'),
          sgstAmount: String(breakdown.sgstAmount || '0.00'),
          utgstAmount: String(breakdown.utgstAmount || '0.00'),
          igstAmount: String(breakdown.igstAmount || '0.00'),
          totalTaxAmount: String(breakdown.totalTaxAmount || '0.00'),
          grandTotal: String(breakdown.grandTotal || '0.00'),
          amountInWords: String(inv.snapshot?.amountInWords || breakdown.amountInWords || ''),
        },
        recordedPayments: (inv.payments || []).map((p) => ({
          paymentMethod: p.paymentMethod,
          transactionReference: p.transactionReference,
          amount: Number(p.amount),
        })),
      });
      const safeFileName = `${(inv.invoiceNumber || `draft-${inv.id}`).replace(/[^a-zA-Z0-9_-]/g, '-')}.pdf`;
      return { html: andamanHtml, paperSize: 'A4', safeFileName };
    }

    const html = `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <style>
    @page { size: A4 portrait; }
    body { font-family: 'Segoe UI', Arial, sans-serif; color: #0f172a; font-size: 10.5px; line-height: 1.45; margin: 0; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2.5px solid ${accent}; padding-bottom: 14px; margin-bottom: 14px; gap: 16px; }
    .company-top { display: flex; gap: 10px; align-items: center; margin-bottom: 4px; }
    .logo-box { width: 42px; height: 42px; border-radius: 6px; background: #f1f5f9; border: 1px solid #e2e8f0; display: flex; align-items: center; justify-content: center; color: ${accent}; flex-shrink: 0; }
    .brand { color: #0f172a; font-size: 16.5px; font-weight: 800; line-height: 1.2; }
    .company-address { color: #475569; font-size: 10px; line-height: 1.4; margin-top: 4px; margin-bottom: 6px; }
    .company-meta-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 2px 16px; font-size: 10px; color: #334155; }
    .title { color: ${accent}; font-size: 19px; font-weight: 800; text-align: right; }
    .title-pill { display: inline-block; background: ${accent}; color: #ffffff; padding: 5px 14px; border-radius: 6px; font-size: 12px; font-weight: 800; letter-spacing: 0.04em; margin-bottom: 6px; }
    .muted { color: #64748b; font-size: 9.5px; }
    .grid { display: flex; justify-content: space-between; gap: 16px; margin-bottom: 14px; }
    .panel-muted { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 12px 14px; margin-bottom: 14px; }
    .panel-muted .box:first-child:not(:only-child) { border-right: 1px solid #e2e8f0; padding-right: 14px; }
    .panel-heading { font-size: 9.5px; font-weight: 700; color: #64748b; text-transform: uppercase; letter-spacing: 0.04em; margin-bottom: 5px; }
    .kv-line { font-size: 10px; color: #334155; margin-bottom: 2px; }
    .box { flex: 1; }
    .right { text-align: right; }
    .table-wrap { border: 1px solid #e2e8f0; border-radius: 8px; overflow: hidden; margin-bottom: 14px; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 0; }
    thead { display: table-header-group; }
    tr { break-inside: avoid; page-break-inside: avoid; }
    th { background: ${isMutedTable ? '#f8fafc' : accent}; color: ${isMutedTable ? '#475569' : '#fff'}; text-align: left; padding: 8px 10px; font-size: 9.5px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.03em; border-bottom: 1px solid #e2e8f0; }
    td { border-bottom: 1px solid #e2e8f0; padding: 8px 10px; vertical-align: top; }
    tbody tr:last-child td { border-bottom: none; }
    .num { text-align: right; font-variant-numeric: tabular-nums; }
    .summary-row { display: flex; justify-content: space-between; gap: 16px; page-break-inside: avoid; margin-top: 6px; }
    .card { border: 1px solid #e2e8f0; border-radius: 8px; padding: 12px 14px; flex: 1; background: #f8fafc; }
    .card-accent { border: 1px solid #a7f3d0; border-radius: 8px; padding: 12px 14px; flex: 1; background: #ecfdf5; }
    .tot-line { display: flex; justify-content: space-between; margin-bottom: 4px; font-size: 10.5px; color: #334155; }
    .grand { font-size: 13px; font-weight: 800; color: ${isMutedSummary ? '#0f172a' : accent}; border-top: 1px solid #cbd5e1; padding-top: 6px; margin-top: 6px; }
    .footer-grid { display: flex; justify-content: space-between; align-items: flex-end; margin-top: 22px; padding-top: 12px; border-top: 1px solid #e2e8f0; page-break-inside: avoid; gap: 16px; }
    .doc-footer { text-align: center; margin-top: 14px; padding-top: 8px; border-top: 1px solid #e2e8f0; color: #64748b; font-size: 9.5px; }
  </style>
</head>
<body>
  <div class="header">
    <div style="flex:1.75">
      ${isBlockVisible('COMPANY_DETAILS') ? `
        <div class="company-top">
          ${isBlockVisible('COMPANY_LOGO') ? (
            logoDataUrl
              ? `<img src="${logoDataUrl}" alt="Logo" style="width:42px;height:42px;object-fit:contain;border-radius:6px" />`
              : `<div class="logo-box"><svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M4 10v7h3v-7H4zm6 0v7h3v-7h-3zM2 22h19v-3H2v3zm14-12v7h3v-7h-3zm-4.5-9L2 6v2h19V6l-9.5-5z"/></svg></div>`
          ) : ''}
          <div class="brand">${escapeHtml(displayCompanyBrand)}${displayCompanySub ? `<div style="font-size:10px;font-weight:600;color:#475569;margin-top:2px">${escapeHtml(displayCompanySub)}</div>` : ''}</div>
        </div>
        ${formattedCompanyAddr ? `<div class="company-address">${escapeHtml(formattedCompanyAddr)}</div>` : ''}
        <div class="company-meta-grid">
          <div><strong>GSTIN:</strong> <span style="color:${accent};font-weight:700">${escapeHtml(companySnap.gstin || 'N/A')}</span></div>
          <div><strong>PAN:</strong> ${escapeHtml(companySnap.pan || 'N/A')}</div>
          <div><strong>State:</strong> ${escapeHtml(companySnap.stateName || '')}${companySnap.stateCode ? ` (Code: ${escapeHtml(companySnap.stateCode)})` : ''}</div>
          ${displaySacCode ? `<div><strong>SAC Code:</strong> ${escapeHtml(displaySacCode)}${sacCategoryLabel ? ` ${escapeHtml(sacCategoryLabel)}` : ''}</div>` : '<div></div>'}
          <div><strong>Email:</strong> ${escapeHtml(companySnap.email || '—')}</div>
          <div><strong>Helpline:</strong> ${escapeHtml(companySnap.phone || '—')}</div>
        </div>
      ` : ''}
    </div>
    <div class="right" style="flex:1">
      ${isBlockVisible('INVOICE_TITLE') ? (
        isPillTitle
          ? `<div class="title-pill">${escapeHtml(titleText)}</div>`
          : `<div class="title">${escapeHtml(titleText)}</div><div class="muted">${inv.invoiceNumber ? 'Original for Recipient' : 'DRAFT'}</div>`
      ) : ''}
      ${isHeaderMeta ? `
        <div style="margin-top:4px">
          <div class="muted">Invoice No:</div>
          <div style="font-size:12.5px;font-weight:800;color:#0f172a;margin-bottom:3px">${escapeHtml(inv.invoiceNumber || 'DRAFT')}</div>
          ${isAndamanTour && andamanBookingRef ? `<div class="kv-line">Booking Ref: <strong>${escapeHtml(andamanBookingRef)}</strong></div>` : ''}
          <div class="kv-line">Invoice Date: <strong>${formatPdfDate(inv.invoiceDate)}</strong></div>
          ${isAndamanTour && andamanDays ? `<div class="kv-line">Number of Days: <strong>${escapeHtml(andamanDays)}</strong></div>` : ''}
          <div class="kv-line">Place of Supply: <strong>${escapeHtml(posLabel)}</strong></div>
          ${inv.isReverseCharge ? '<div style="color:#dc2626;font-weight:700">Reverse Charge: YES</div>' : ''}
        </div>
      ` : ''}
    </div>
  </div>

  <div class="${isMutedCustomer || dynamicPanels.length > 0 ? 'panel-muted grid' : 'grid'}">
    ${isBlockVisible('CUSTOMER_DETAILS') ? `<div class="box">
      <div class="panel-heading" style="${isMutedCustomer ? '' : `color:${accent}`}">${escapeHtml(customerBlock?.customText || 'BILLED TO (CLIENT / CUSTOMER):')}</div>
      <div style="font-weight:800;font-size:11.5px;margin-bottom:2px">${escapeHtml(customerSnap.name)}</div>
      ${formattedCustomerAddr ? `<div class="muted">${escapeHtml(formattedCustomerAddr)}</div>` : ''}
      ${customerSnap.mobileNumber ? `<div class="kv-line" style="margin-top:3px">Phone: ${escapeHtml(customerSnap.mobileNumber)}</div>` : ''}
      ${customerSnap.email ? `<div class="kv-line">Email: ${escapeHtml(customerSnap.email)}</div>` : ''}
      ${customerGstin ? `<div class="kv-line" style="color:${accent};font-weight:600">GSTIN: ${escapeHtml(customerGstin)}</div>` : ''}
      ${dynamicValues.shipping_address ? `<div class="kv-line"><strong>Ship To:</strong> ${escapeHtml(dynamicValues.shipping_address)}</div>` : ''}
    </div>` : ''}
    ${dynamicBodySidePanelsHtml}
    ${!isHeaderMeta && isBlockVisible('INVOICE_METADATA') ? `<div class="box right">
      <div><strong>Invoice No:</strong> ${escapeHtml(inv.invoiceNumber || 'DRAFT')}</div>
      <div><strong>Invoice Date:</strong> ${formatPdfDate(inv.invoiceDate)}</div>
      <div><strong>Due Date:</strong> ${inv.dueDate ? formatPdfDate(inv.dueDate) : '—'}</div>
      <div><strong>Place of Supply:</strong> ${escapeHtml(posLabel)}</div>
      ${inv.isReverseCharge ? '<div style="color:#dc2626;font-weight:700">Reverse Charge: YES</div>' : ''}
    </div>` : ''}
  </div>

  ${dynamicBodyFullPanelsHtml}

  ${extraPdfFieldsHtml ? `<div class="panel-muted" style="display:grid;grid-template-columns:1fr 1fr;gap:4px 12px;padding:8px 12px">${extraPdfFieldsHtml}</div>` : ''}

  <div class="${isMutedTable ? 'table-wrap' : ''}">
    <table>
      <thead>${tableHeadHtml}</thead>
      <tbody>${rowsHtml}</tbody>
    </table>
  </div>

  <div class="summary-row">
    ${isBlockVisible('PAYMENT_DETAILS') ? `<div class="${isAccentPayment ? 'card-accent' : 'card'}" style="${isAccentPayment ? '' : 'background:#fff;display:flex;gap:10px;align-items:center'}">
      ${qrSvg ? `<div>${qrSvg}</div>` : ''}
      <div>
        <div style="font-weight:800;color:${isAccentPayment ? '#065f46' : accent};margin-bottom:5px">${escapeHtml(paymentBlock?.customText || 'Bank &amp; UPI Payment')}</div>
        ${bankDetails.accountName ? `<div class="kv-line">Beneficiary: <strong>${escapeHtml(bankDetails.accountName)}</strong></div>` : ''}
        <div class="kv-line">Bank: <strong>${escapeHtml(bankDetails.bankName || '')}</strong> | A/C No: <strong>${escapeHtml(bankDetails.accountNumberMasked || '')}</strong></div>
        <div class="kv-line">IFSC Code: <strong>${escapeHtml(bankDetails.ifsc || '')}</strong>${bankDetails.branch ? ` | Branch: <strong>${escapeHtml(bankDetails.branch)}</strong>` : ''}</div>
        ${upiId ? `<div class="kv-line">UPI VPA: <strong>${escapeHtml(upiId)}</strong></div>` : ''}
        ${isAccentPayment ? `
          <div style="border-top:1px solid #a7f3d0;margin-top:8px;padding-top:6px">
            <div style="font-weight:700;color:#065f46;font-size:10px">${isAndamanTour ? 'Payment Information:' : 'Payment Reconciliation:'}</div>
            ${isAndamanTour
              ? `${andamanPaymentChannel ? `<div class="kv-line">Channel: <strong>${escapeHtml(andamanPaymentChannel)}</strong></div>` : ''}
                 ${andamanSettlementBank ? `<div class="kv-line">Settlement Account: <strong>${escapeHtml(andamanSettlementBank)}</strong></div>` : ''}
                 ${allTransactionRefs.length > 0 ? `<div class="kv-line" style="overflow-wrap:anywhere">UTR / Ref No(s): <strong>${escapeHtml(allTransactionRefs.join(', '))}</strong></div>` : ''}`
              : `${reconChannel && inv.paymentStatus !== 'UNPAID' ? `<div class="kv-line">Channel: <strong>${escapeHtml(reconChannel)}</strong></div>` : ''}`}
            <div style="font-weight:800;color:${inv.paymentStatus === 'PAID' ? '#047857' : '#b45309'};margin-top:3px">Status: ${escapeHtml(inv.paymentStatus.replace('_', ' '))}${inv.paymentStatus === 'PAID' ? ' ✓' : ''}</div>
          </div>
        ` : ''}
      </div>
    </div>` : '<div class="box"></div>'}
    ${isBlockVisible('TAX_SUMMARY') ? `<div class="card">
      ${isAndamanTour && hasInclusiveItems ? `<div class="tot-line"><span>Package Charge (GST Inclusive):</span><span>${formatMoney(breakdown.subtotalAmount, inv.currencyCode)}</span></div>` : ''}
      ${Number(breakdown.discountAmount) > 0 ? `<div class="tot-line"><span>Discount:</span><span>-${formatMoney(breakdown.discountAmount, inv.currencyCode)}</span></div>` : ''}
      <div class="tot-line"><span>${isAndamanTour ? 'Taxable Value (before GST):' : 'Taxable Subtotal:'}</span><span>${formatMoney(breakdown.taxableAmount, inv.currencyCode)}</span></div>
      ${Number(breakdown.cgstAmount) > 0 ? `<div class="tot-line"><span>${isAndamanTour ? `CGST${uniformGstRate ? ` @ ${uniformGstRate / 2}%` : ''}` : `Central GST (CGST${uniformGstRate ? ` @ ${uniformGstRate / 2}%` : ''})`}:</span><span>${formatMoney(breakdown.cgstAmount, inv.currencyCode)}</span></div>` : ''}
      ${Number(breakdown.sgstAmount) > 0 ? `<div class="tot-line"><span>${isAndamanTour ? `SGST${uniformGstRate ? ` @ ${uniformGstRate / 2}%` : ''}` : `State GST (SGST${uniformGstRate ? ` @ ${uniformGstRate / 2}%` : ''})`}:</span><span>${formatMoney(breakdown.sgstAmount, inv.currencyCode)}</span></div>` : ''}
      ${Number(breakdown.utgstAmount) > 0 ? `<div class="tot-line"><span>UTGST${uniformGstRate ? ` @ ${uniformGstRate / 2}%` : ''}:</span><span>${formatMoney(breakdown.utgstAmount, inv.currencyCode)}</span></div>` : ''}
      ${Number(breakdown.igstAmount) > 0 ? `<div class="tot-line"><span>${isAndamanTour ? `IGST${uniformGstRate ? ` @ ${uniformGstRate}%` : ''}` : `Integrated GST (IGST${uniformGstRate ? ` @ ${uniformGstRate}%` : ''})`}:</span><span>${formatMoney(breakdown.igstAmount, inv.currencyCode)}</span></div>` : ''}
      <div class="tot-line" style="font-weight:700"><span>${isAndamanTour ? `Total Tax${uniformGstRate ? ` @ ${uniformGstRate}%` : ''}` : `Total Tax (${Number(breakdown.igstAmount) > 0 ? 'IGST' : Number(breakdown.utgstAmount) > 0 ? 'CGST+UTGST' : 'CGST+SGST'}${uniformGstRate ? ` ${uniformGstRate}%` : ''})`}:</span><span>${formatMoney(breakdown.totalTaxAmount, inv.currencyCode)}</span></div>
      ${Number(breakdown.additionalCharges) > 0 ? `<div class="tot-line"><span>Additional Charges:</span><span>${formatMoney(breakdown.additionalCharges, inv.currencyCode)}</span></div>` : ''}
      <div class="tot-line"><span>Round-off:</span><span>${Number(breakdown.roundingAdjustment) < 0 ? `-${formatMoney(Math.abs(Number(breakdown.roundingAdjustment)), inv.currencyCode)}` : formatMoney(breakdown.roundingAdjustment, inv.currencyCode)}</span></div>
      <div class="tot-line grand"><span>Grand Total (${escapeHtml(inv.currencyCode)}):</span><span>${formatMoney(breakdown.grandTotal, inv.currencyCode)}</span></div>
      <div class="tot-line" style="color:${accent};font-weight:700;margin-top:4px"><span>Amount Paid / Received:</span><span>${formatMoney(paidAmountNum, inv.currencyCode)}</span></div>
      ${outstandingNum > 0 && paidAmountNum > 0 ? `<div class="tot-line" style="color:#b45309;font-weight:700"><span>Outstanding Amount:</span><span>${formatMoney(outstandingNum, inv.currencyCode)}</span></div>` : ''}
      <div class="muted" style="font-style:italic;margin-top:4px">${escapeHtml(displayAmountWords)}</div>
    </div>` : ''}
  </div>

  <div class="footer-grid">
    <div style="max-width:65%">
      ${inv.notes ? `<div style="margin-bottom:4px"><strong>Notes:</strong> ${escapeHtml(inv.notes)}</div>` : ''}
      ${isBlockVisible('TERMS_AND_CONDITIONS') ? `<div><strong>${escapeHtml(termsBlock?.customText || 'Terms & Conditions:')}</strong><div class="muted" style="white-space:pre-line;margin-top:2px">${escapeHtml(inv.termsAndConditions || '')}</div></div>` : ''}
    </div>
    ${isBlockVisible('SIGNATURE_AREA') ? `<div class="right" style="min-width:180px">
      ${signatureDataUrl ? `<img src="${signatureDataUrl}" alt="Signature" style="max-height:38px;margin-bottom:4px" />` : `<div class="muted" style="${isAndamanTour ? 'height:28px;margin-bottom:4px' : 'font-style:italic;margin-bottom:14px'}">${isAndamanTour ? '' : escapeHtml(sigBlock?.customText || '[Digital Seal & Signature]')}</div>`}
      <div style="border-top:1px dashed #94a3b8;padding-top:4px"><strong>For ${escapeHtml(isAndamanTour ? 'Vedagna Holidays & Tours' : companyName)}</strong></div>
      <div class="muted">${escapeHtml(companySnap.signatoryName || 'Authorized Signatory')}</div>
      ${isAndamanTour ? `<div class="muted" style="font-size:9px">Authorized Signature</div>` : ''}
    </div>` : ''}
  </div>

  ${isBlockVisible('FOOTER') ? `<div class="doc-footer">${escapeHtml(footerText)}</div>` : ''}
</body>
</html>`;

    const safeFileName = `${(inv.invoiceNumber || `draft-${inv.id}`).replace(/[^a-zA-Z0-9_-]/g, '-')}.pdf`;
    return { html, paperSize, safeFileName };
  },

  async generateAndStoreInvoicePdf(invoiceId: string, actorUserId: string) {
    const totalStart = performance.now();
    const prisma = await getPrisma();
    const inv = await prisma.invoice.findUnique({ where: { id: invoiceId } });
    if (!inv) throw new NotFoundError('Invoice not found');

    const tmplCode = inv.templateId
      ? (await prisma.template.findUnique({ where: { id: inv.templateId }, select: { code: true } }))?.code
      : undefined;
    const isAndamanTemplate = tmplCode === 'VEDAGNA_ANDAMAN_TOUR_GST_V1';
    const isAgodaTemplate = tmplCode === 'AGODA_HOTEL_BOOKING_V1';

    if (
      !isAndamanTemplate &&
      !isAgodaTemplate &&
      inv.latestPdfFileId &&
      (inv.documentStatus === 'ISSUED' || inv.documentStatus === 'FINALIZED') &&
      (await fileService.fileExists(inv.latestPdfFileId))
    ) {
      const downloadPath = await fileService.buildSignedDownloadPath(inv.latestPdfFileId, actorUserId);
      if (process.env.NODE_ENV !== 'test') {
        logger.info(
          { invoiceId, cached: true, totalPdfMs: Number((performance.now() - totalStart).toFixed(1)) },
          'Invoice PDF cache hit'
        );
      }
      return {
        fileId: inv.latestPdfFileId,
        downloadPath,
      };
    }

    const compileStart = performance.now();
    const { html, paperSize, safeFileName } = await this.compileInvoiceHtml(invoiceId);
    const compileMs = performance.now() - compileStart;

    const renderStart = performance.now();
    const buffer = await renderHtmlToPdfBuffer(
      html,
      paperSize,
      isAgodaTemplate
        ? { hideHeaderFooter: true, marginMm: { top: 0, right: 0, bottom: 0, left: 0 } }
        : isAndamanTemplate
        ? { hideHeaderFooter: true, marginMm: { top: 6, right: 6, bottom: 6, left: 6 } }
        : undefined
    );
    const renderMs = performance.now() - renderStart;

    const storageStart = performance.now();
    const file = await fileService.savePrivateBuffer({
      entityType: 'INVOICE',
      entityId: invoiceId,
      fileKind: 'INVOICE_PDF',
      originalName: safeFileName,
      mimeType: 'application/pdf',
      buffer,
      uploadedById: actorUserId,
    });

    await prisma.invoice.update({
      where: { id: invoiceId },
      data: { latestPdfFileId: file.id },
    });
    const storageMs = performance.now() - storageStart;

    if (process.env.NODE_ENV !== 'test') {
      logger.info(
        {
          invoiceId,
          cached: false,
          bytes: buffer.length,
          compileMs: Number(compileMs.toFixed(1)),
          renderMs: Number(renderMs.toFixed(1)),
          storageMs: Number(storageMs.toFixed(1)),
          totalPdfMs: Number((performance.now() - totalStart).toFixed(1)),
        },
        'Invoice PDF generated and stored'
      );
    }

    return {
      fileId: file.id,
      downloadPath: await fileService.buildSignedDownloadPath(file.id, actorUserId),
    };
  },

  async generateAndStoreReceiptPdf(paymentId: string, actorUserId: string) {
    const prisma = await getPrisma();
    const payment = await prisma.payment.findUnique({
      where: { id: paymentId },
      include: { invoice: { include: { customer: true } } },
    });
    if (!payment) throw new NotFoundError('Payment not found');

    if (payment.receiptFileId && (await fileService.fileExists(payment.receiptFileId))) {
      return {
        fileId: payment.receiptFileId,
        downloadPath: await fileService.buildSignedDownloadPath(payment.receiptFileId, actorUserId),
      };
    }

    const company = await prisma.companySetting.findFirst();
    const html = `<!doctype html>
<html>
<head><meta charset="utf-8" /><style>
  body { font-family: Arial, sans-serif; color: #0f172a; padding: 24px; }
  .box { border: 1px solid #cbd5e1; border-radius: 8px; padding: 20px; max-width: 600px; margin: 0 auto; }
  h2 { color: #155EEF; margin-top: 0; }
  .row { display: flex; justify-content: space-between; margin: 8px 0; border-bottom: 1px dashed #e2e8f0; padding-bottom: 6px; }
</style></head>
<body>
  <div class="box">
    <h2>PAYMENT RECEIPT — ${escapeHtml(payment.paymentNumber)}</h2>
    <p><strong>${escapeHtml(company?.registeredName || company?.companyName || '')}</strong></p>
    <div class="row"><span>Payment Date</span><strong>${payment.paymentDate.toISOString().slice(0, 10)}</strong></div>
    <div class="row"><span>Customer</span><strong>${escapeHtml(payment.invoice.customer?.name || String((payment.invoice.customCustomer as Record<string, unknown> | null)?.name || 'Walk-in Customer'))}</strong></div>
    <div class="row"><span>Against Invoice</span><strong>${escapeHtml(payment.invoice.invoiceNumber || payment.invoiceId)}</strong></div>
    <div class="row"><span>Method</span><strong>${escapeHtml(payment.paymentMethod)}</strong></div>
    <div class="row"><span>Reference</span><strong>${escapeHtml(payment.transactionReference || 'N/A')}</strong></div>
    <div class="row"><span>Amount Received</span><strong>${formatMoney(payment.amount, payment.invoice.currencyCode)}</strong></div>
    <div class="row"><span>Remaining Balance</span><strong>${formatMoney(payment.invoice.outstandingAmount, payment.invoice.currencyCode)}</strong></div>
  </div>
</body>
</html>`;

    const buffer = await renderHtmlToPdfBuffer(html, 'A5');
    const safeName = `${payment.paymentNumber.replace(/[^a-zA-Z0-9_-]/g, '-')}.pdf`;
    const file = await fileService.savePrivateBuffer({
      entityType: 'PAYMENT',
      entityId: paymentId,
      fileKind: 'PAYMENT_RECEIPT_PDF',
      originalName: safeName,
      mimeType: 'application/pdf',
      buffer,
      uploadedById: actorUserId,
    });

    await prisma.payment.update({
      where: { id: paymentId },
      data: { receiptFileId: file.id },
    });

    return {
      fileId: file.id,
      downloadPath: await fileService.buildSignedDownloadPath(file.id, actorUserId),
    };
  },
};
