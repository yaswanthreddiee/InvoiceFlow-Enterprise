export interface AndamanPdfInput {
  invoiceNumber: string;
  invoiceDateFormatted: string;
  placeOfSupplyLabel: string;
  currencyCode: string;
  paymentStatus: string;
  paidAmount: number;
  outstandingAmount: number;
  notes?: string;
  termsAndConditions?: string;
  company: {
    companyName: string;
    registeredName: string;
    address: string;
    gstin: string;
    pan: string;
    email: string;
    phone: string;
    upiId: string;
    signatoryName: string;
    logoDataUrl?: string;
    signatureDataUrl?: string;
    bankName: string;
    accountName: string;
    accountNumberMasked: string;
    ifsc: string;
    branch: string;
  };
  customer: {
    name: string;
    address: string;
    mobileNumber: string;
    email: string;
    gstin: string;
  };
  dynamicValues: Record<string, unknown>;
  items: Array<{
    itemName: string;
    description?: string | null;
    hsnSac: string;
    quantity: number;
    unit: string;
    unitPrice: number;
    gstRate: number;
    isTaxInclusive: boolean;
    taxableAmount: number;
    lineTotal: number;
  }>;
  breakdown: {
    subtotalAmount: string;
    taxableAmount: string;
    cgstAmount: string;
    sgstAmount: string;
    utgstAmount: string;
    igstAmount: string;
    totalTaxAmount: string;
    grandTotal: string;
    amountInWords: string;
  };
  recordedPayments: Array<{
    paymentMethod: string;
    transactionReference?: string | null;
    amount: number;
  }>;
}

function esc(val: unknown): string {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function fmtMoney(val: unknown, currency = 'INR'): string {
  const num = Number(val || 0);
  const locale = currency === 'INR' ? 'en-IN' : 'en-US';
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number.isFinite(num) ? num : 0);
}

function fmtNumber(val: unknown): string {
  const num = Number(val || 0);
  return new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(Number.isFinite(num) ? num : 0);
}

function valStr(dv: Record<string, unknown>, key: string, fallback = '—'): string {
  const v = dv[key];
  if (v === undefined || v === null || String(v).trim() === '') return fallback;
  return String(v).trim();
}

export function compileAndamanInvoiceHtml(input: AndamanPdfInput): string {
  const {
    invoiceNumber,
    invoiceDateFormatted,
    placeOfSupplyLabel,
    currencyCode,
    paymentStatus,
    company,
    customer,
    dynamicValues: dv,
    items,
    breakdown,
    recordedPayments,
  } = input;

  const hasInclusive = items.some((i) => i.isTaxInclusive);
  const uniformGstRate = (() => {
    const rates = Array.from(new Set(items.filter((i) => i.gstRate > 0).map((i) => i.gstRate)));
    return rates.length === 1 ? rates[0] : null;
  })();

  const bookingRef = valStr(dv, 'booking_reference');
  const country = valStr(dv, 'country_of_residence', 'India');
  const packageName = valStr(dv, 'package_name', items[0]?.itemName || '—');
  const packageContact = valStr(dv, 'package_contact_number', customer.mobileNumber || '—');
  const sacCodeRaw = valStr(dv, 'sac_code', items[0]?.hsnSac || '998552');
  const sacDisplay = sacCodeRaw.toLowerCase().includes('tour') ? sacCodeRaw : `${sacCodeRaw} (Tour Operator)`;
  const checkin = valStr(dv, 'checkin_datetime');
  const checkout = valStr(dv, 'checkout_datetime');
  const checkinOutCombined =
    checkin !== '—' && checkout !== '—' ? `${checkin} / ${checkout}` : checkin !== '—' ? checkin : checkout;
  const numDays = valStr(dv, 'number_of_days', String(items[0]?.quantity || 1));
  const ratePerDayRaw = dv.rate_per_day !== undefined && dv.rate_per_day !== '' ? Number(dv.rate_per_day) : Number(items[0]?.unitPrice || 0);
  const ratePerDayDisplay = `${fmtMoney(ratePerDayRaw, currencyCode).replace(/\.00$/, '')}${hasInclusive ? ' incl. GST' : ''}`;
  const numRooms = valStr(dv, 'number_of_rooms');
  const roomType = valStr(dv, 'room_type');
  const numAdults = valStr(dv, 'number_of_adults');
  const childrenExtra = valStr(dv, 'children_extra_beds', '0 / 0');
  const travelDates = valStr(dv, 'travel_dates');
  const gstinPanDisplay = (() => {
    const dynGstin = valStr(dv, 'buyer_gstin', '');
    if (dynGstin) return dynGstin;
    if (company.gstin && company.pan) return `${company.gstin} / ${company.pan}`;
    return company.gstin || company.pan || '—';
  })();
  const paymentMethodDisplay = valStr(
    dv,
    'payment_channel',
    recordedPayments[0]?.paymentMethod || '—'
  );
  const tourName = valStr(dv, 'tour_name', packageName);
  const numNights = valStr(dv, 'number_of_nights');
  const guestDetails = valStr(dv, 'guest_details', numAdults !== '—' ? `${numAdults} Adults${customer.name ? ` (Lead: ${customer.name})` : ''}` : '—');
  const roomInfo = valStr(dv, 'room_information', numRooms !== '—' && roomType !== '—' ? `${numRooms} × ${roomType} rooms` : '—');
  const packageIncludes = valStr(
    dv,
    'package_includes',
    `${packageName}${numNights !== '—' ? ` — ${numNights} night(s)` : ''}${roomInfo !== '—' ? ` / ${roomInfo}` : ''}${numAdults !== '—' ? `; ${numAdults} adults` : ''}.`
  );

  // Combine recorded payment UTRs and dynamic UTRs without duplicates
  const recordedRefs = recordedPayments
    .map((p) => p.transactionReference)
    .filter((r): r is string => Boolean(r && r.trim()));
  const dynamicRefs = String(dv.transaction_references || '')
    .split(/[\n,]+/)
    .map((r) => r.trim())
    .filter(Boolean);
  const allRefs = Array.from(new Set([...recordedRefs, ...dynamicRefs]));
  const settlementBank = valStr(
    dv,
    'settlement_bank_account',
    company.bankName && company.accountNumberMasked
      ? `${company.bankName} A/C ${company.accountNumberMasked}`
      : '—'
  );

  const statusColor =
    paymentStatus === 'PAID' ? '#047857' : paymentStatus === 'PARTIALLY_PAID' ? '#b45309' : '#b91c1c';
  const statusLabel = `${paymentStatus.replace('_', ' ')}${paymentStatus === 'PAID' ? ' ✓' : ''}`;

  const rawWords = breakdown.amountInWords || '';
  const amountWords =
    hasInclusive && rawWords && !rawWords.toLowerCase().includes('gst included')
      ? `${rawWords} (GST Included)`
      : rawWords;

  const cgstNum = Number(breakdown.cgstAmount || 0);
  const sgstNum = Number(breakdown.sgstAmount || 0);
  const utgstNum = Number(breakdown.utgstAmount || 0);
  const igstNum = Number(breakdown.igstAmount || 0);

  const taxGroupLabel = igstNum > 0 ? 'IGST' : utgstNum > 0 ? 'CGST + UTGST' : 'CGST + SGST';

  const serviceRowsHtml = items
    .map(
      (item, idx) => `
      <tr>
        <td class="svc-idx">${idx + 1}</td>
        <td class="svc-desc">
          <div class="svc-title">${esc(item.itemName)}</div>
          ${item.description ? `<div class="svc-sub">${esc(item.description)}</div>` : ''}
        </td>
        <td class="svc-num">${fmtNumber(item.quantity)}</td>
        <td class="svc-num">${fmtNumber(item.unitPrice)}</td>
        <td class="svc-num svc-amt">${fmtNumber(item.lineTotal.toFixed(2))}</td>
      </tr>`
    )
    .join('');

  const defaultTermsLines = [
    `IMPORTANT: At check-in, every guest must present a valid government-issued photo ID with the same name as the lead guest${customer.name ? ` (${customer.name})` : ''}.`,
    'For payments made by credit card, the card used for payment may be requested at check-in.',
    'All rooms are guaranteed on the day of arrival. Sightseeing order may change due to traffic, weather, local restrictions, or monument timings.',
    'Minibar, laundry, telephone, shopping, and other personal expenses are billed directly.',
    `This tax invoice is issued under Tour Operator Services (SAC ${sacCodeRaw}). GST${uniformGstRate ? ` @ ${uniformGstRate}% (${igstNum > 0 ? `IGST ${uniformGstRate}%` : `CGST ${uniformGstRate / 2}% + SGST ${uniformGstRate / 2}%`})` : ''} is ${hasInclusive ? 'included in the package charge shown above' : 'charged as shown above'}. Subject to Guntur jurisdiction only.`,
  ];
  const termsLines = input.termsAndConditions
    ? input.termsAndConditions
        .split('\n')
        .map((l) => l.replace(/^\d+\.\s*/, '').trim())
        .filter(Boolean)
    : defaultTermsLines;

  const termsHtml = termsLines
    .map(
      (line, idx) => `
      <li><span class="dot ${idx === 0 ? 'dot-red' : 'dot-dark'}">●</span> ${esc(line)}</li>`
    )
    .join('');

  return `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <style>
    @page { size: A4 portrait; margin: 10mm; }
    * { box-sizing: border-box; }
    body {
      font-family: 'Segoe UI', Arial, Helvetica, sans-serif;
      color: #0f172a;
      font-size: 9.2px;
      line-height: 1.35;
      margin: 0;
      padding: 0;
      background: #ffffff;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .outer-frame {
      border: 1.5px solid #475569;
      padding: 12px 14px 10px 14px;
      background: #ffffff;
    }
    /* Header */
    .hdr {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 14px;
      padding-bottom: 8px;
      border-bottom: 1.5px dashed #94a3b8;
      margin-bottom: 9px;
    }
    .brand-block { display: flex; gap: 8px; align-items: flex-start; max-width: 55%; }
    .brand-logo { width: 38px; height: 38px; object-fit: contain; flex-shrink: 0; }
    .brand-name {
      color: #1e3a5f;
      font-size: 16px;
      font-weight: 800;
      line-height: 1.12;
      letter-spacing: 0.02em;
    }
    .brand-sub {
      font-size: 8px;
      color: #334155;
      margin-top: 2px;
      line-height: 1.25;
    }
    .title-block { text-align: right; max-width: 45%; }
    .inv-title {
      font-size: 20px;
      font-weight: 800;
      line-height: 1.1;
      margin-bottom: 3px;
    }
    .inv-title .t-tax { color: #0f172a; }
    .inv-title .t-inv { color: #dc2626; }
    .inv-subtitle {
      font-size: 7.8px;
      color: #334155;
      line-height: 1.28;
    }

    /* Info tables */
    table.info-tbl {
      width: 100%;
      border-collapse: collapse;
      margin-bottom: 7px;
      border: 1px solid #94a3b8;
    }
    table.info-tbl td {
      border: 1px solid #cbd5e1;
      padding: 3.5px 6px;
      vertical-align: middle;
      font-size: 8.6px;
      overflow-wrap: anywhere;
    }
    table.info-tbl td.lbl {
      background: #edf2f7;
      font-weight: 700;
      color: #1e293b;
      width: 18%;
      white-space: nowrap;
    }
    table.info-tbl td.val {
      width: 32%;
      color: #0f172a;
    }
    table.info-tbl td.val-wrap {
      white-space: normal;
      overflow-wrap: anywhere;
      line-height: 1.28;
    }

    /* Bars */
    .bar {
      border: 1px solid #94a3b8;
      background: #f8fafc;
      padding: 4.5px 8px;
      margin-bottom: 7px;
      font-size: 8.5px;
      line-height: 1.35;
      overflow-wrap: anywhere;
    }
    .bar-grey { background: #edf2f7; }
    .bar-title { font-weight: 700; color: #0f172a; }
    .status-text { font-weight: 800; color: ${statusColor}; }

    /* Service Table */
    table.svc-tbl {
      width: 100%;
      border-collapse: collapse;
      border: 1px solid #94a3b8;
      margin-bottom: 0;
    }
    table.svc-tbl thead { display: table-header-group; }
    table.svc-tbl tr { break-inside: avoid; page-break-inside: avoid; }
    table.svc-tbl th {
      background: #e2e8f0;
      color: #0f172a;
      font-size: 8.3px;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.03em;
      padding: 5px 7px;
      border: 1px solid #94a3b8;
      text-align: left;
    }
    table.svc-tbl th.num { text-align: right; }
    table.svc-tbl th.center { text-align: center; }
    table.svc-tbl td {
      border: 1px solid #cbd5e1;
      padding: 6px 7px;
      vertical-align: top;
      font-size: 8.8px;
    }
    .svc-idx { width: 32px; text-align: center; font-weight: 600; }
    .svc-desc { overflow-wrap: anywhere; }
    .svc-title { font-weight: 700; color: #0f172a; }
    .svc-sub { font-size: 7.9px; color: #475569; margin-top: 2px; }
    .svc-num { width: 88px; text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
    .svc-amt { font-weight: 700; width: 100px; }

    /* Totals */
    table.tot-tbl {
      width: 100%;
      border-collapse: collapse;
      border: 1px solid #94a3b8;
      border-top: none;
      margin-bottom: 7px;
      break-inside: avoid;
    }
    table.tot-tbl td {
      padding: 3px 8px;
      font-size: 8.6px;
      border-bottom: 1px solid #e2e8f0;
    }
    table.tot-tbl td.t-lbl { color: #334155; text-align: left; width: 70%; }
    table.tot-tbl td.t-val { text-align: right; font-variant-numeric: tabular-nums; width: 30%; font-weight: 600; }
    table.tot-tbl tr.t-grand td {
      border-top: 1.5px solid #475569;
      border-bottom: none;
      padding: 5px 8px;
      font-size: 11px;
      font-weight: 800;
      background: #fff5f5;
    }
    table.tot-tbl tr.t-grand td.t-lbl { color: #0f172a; }
    table.tot-tbl tr.t-grand td.t-val { color: #dc2626; }

    /* Bottom panels */
    .bottom-grid {
      display: flex;
      gap: 10px;
      margin-bottom: 9px;
      break-inside: avoid;
      align-items: stretch;
    }
    .bank-panel {
      flex: 1.65;
      border: 1px solid #94a3b8;
    }
    .bank-panel-hdr {
      background: #e2e8f0;
      border-bottom: 1px solid #94a3b8;
      padding: 4px 8px;
      font-weight: 800;
      font-size: 8.5px;
      color: #0f172a;
    }
    .bank-panel-body {
      padding: 6px 8px;
      font-size: 8.1px;
      line-height: 1.42;
      color: #1e293b;
      overflow-wrap: anywhere;
    }
    .sig-panel {
      flex: 1;
      border: 1px solid #94a3b8;
      padding: 6px 8px;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      text-align: center;
    }
    .sig-title { font-size: 8.1px; font-weight: 700; color: #334155; }
    .sig-space { height: 42px; display: flex; align-items: center; justify-content: center; margin: 4px 0; }
    .sig-img { max-height: 40px; max-width: 100%; object-fit: contain; }
    .sig-line { border-top: 1px dashed #94a3b8; padding-top: 3px; font-size: 8.1px; }

    /* Terms */
    .terms-list {
      list-style: none;
      margin: 0 0 10px 0;
      padding: 0;
      font-size: 7.7px;
      line-height: 1.38;
      color: #334155;
      break-inside: avoid;
    }
    .terms-list li { margin-bottom: 2.5px; }
    .dot { font-size: 8px; margin-right: 3px; }
    .dot-red { color: #dc2626; }
    .dot-dark { color: #475569; }

    /* Footer */
    .doc-footer {
      border-top: 1px solid #cbd5e1;
      padding-top: 5px;
      display: flex;
      justify-content: space-between;
      font-size: 7.6px;
      color: #475569;
      gap: 8px;
    }
  </style>
</head>
<body>
  <div class="outer-frame">
    <!-- 1. HEADER -->
    <div class="hdr">
      <div class="brand-block">
        ${company.logoDataUrl ? `<img src="${company.logoDataUrl}" alt="Logo" class="brand-logo" />` : ''}
        <div>
          <div class="brand-name">VEDAGNA<br/>HOLIDAYS &amp; TOURS</div>
          <div class="brand-sub">${esc(company.registeredName || company.companyName || 'Vedagna Info Solutions Private Limited')} — Guntur, Andhra Pradesh, India.</div>
        </div>
      </div>
      <div class="title-block">
        <div class="inv-title"><span class="t-tax">Tax </span><span class="t-inv">Invoice</span></div>
        <div class="inv-subtitle">This is a computer-generated GST tax invoice for your tour booking. Please present a copy of this invoice along with the travel voucher upon check-in.</div>
      </div>
    </div>

    <!-- 2. TWO-COLUMN INVOICE INFO TABLE -->
    <table class="info-tbl">
      <tr>
        <td class="lbl">Invoice No :</td>
        <td class="val"><strong>${esc(invoiceNumber)}</strong></td>
        <td class="lbl">Number of Days :</td>
        <td class="val" style="text-align:center"><strong>${esc(numDays)}</strong></td>
      </tr>
      <tr>
        <td class="lbl">Booking Reference No :</td>
        <td class="val">${esc(bookingRef)}</td>
        <td class="lbl">Rate Per Day :</td>
        <td class="val" style="text-align:center">${esc(ratePerDayDisplay)}</td>
      </tr>
      <tr>
        <td class="lbl">Client :</td>
        <td class="val"><strong>${esc(customer.name)}</strong></td>
        <td class="lbl">Number of Rooms :</td>
        <td class="val" style="text-align:center">${esc(numRooms)}</td>
      </tr>
      <tr>
        <td class="lbl">Country of Residence :</td>
        <td class="val">${esc(country)}</td>
        <td class="lbl">Room Type :</td>
        <td class="val" style="text-align:center">${esc(roomType)}</td>
      </tr>
      <tr>
        <td class="lbl">Package :</td>
        <td class="val val-wrap"><strong>${esc(packageName)}</strong></td>
        <td class="lbl">Number of Adults :</td>
        <td class="val" style="text-align:center">${esc(numAdults)}</td>
      </tr>
      <tr>
        <td class="lbl">Address :</td>
        <td class="val val-wrap">${esc(customer.address || '—')}</td>
        <td class="lbl">Children / Extra Beds :</td>
        <td class="val" style="text-align:center">${esc(childrenExtra)}</td>
      </tr>
      <tr>
        <td class="lbl">Package Contact Number :</td>
        <td class="val">${esc(packageContact)}</td>
        <td class="lbl">Travel Dates :</td>
        <td class="val">${esc(travelDates)}</td>
      </tr>
      <tr>
        <td class="lbl">SAC Code :</td>
        <td class="val">${esc(sacDisplay)}</td>
        <td class="lbl">GSTIN / PAN :</td>
        <td class="val val-wrap">${esc(gstinPanDisplay)}</td>
      </tr>
      <tr>
        <td class="lbl">Check-in / Check-out :</td>
        <td class="val val-wrap">${esc(checkinOutCombined)}</td>
        <td class="lbl">Invoice Date :</td>
        <td class="val">${esc(invoiceDateFormatted)}</td>
      </tr>
      <tr>
        <td class="lbl">Place of Supply :</td>
        <td class="val">${esc(placeOfSupplyLabel)}</td>
        <td class="lbl">Payment Method :</td>
        <td class="val">${esc(paymentMethodDisplay)}</td>
      </tr>
    </table>

    <!-- 3. PAYMENT STATUS BAR -->
    <div class="bar">
      <span class="bar-title">Payment Status:</span>
      <span class="status-text">${esc(statusLabel)}</span>
      ${paymentMethodDisplay !== '—' ? ` — received via <strong>${esc(paymentMethodDisplay)}</strong>` : ''}
      ${allRefs.length > 0 ? ` | <strong>UTR / Ref No:</strong> ${esc(allRefs.join(', '))}` : ''}
      ${settlementBank !== '—' ? ` | <strong>Settlement account:</strong> ${esc(settlementBank)}` : ''}
    </div>

    <!-- 4. PACKAGE INCLUDES -->
    <div class="bar bar-grey">
      <div><span class="bar-title">Package Includes</span> ${esc(packageName)}</div>
      <div>${esc(packageIncludes)}</div>
    </div>

    <!-- 5. ARRIVAL, DEPARTURE & GUESTS -->
    <table class="info-tbl">
      <tr>
        <td class="lbl" style="width:13%">Arrival :</td>
        <td class="val val-wrap" style="width:37%"><strong>${esc(checkin)}</strong></td>
        <td class="lbl" style="width:13%">Departure :</td>
        <td class="val val-wrap" style="width:37%"><strong>${esc(checkout)}</strong></td>
      </tr>
      <tr>
        <td class="lbl" style="width:13%">Guests :</td>
        <td class="val val-wrap" style="width:37%"><strong>${esc(guestDetails)}</strong></td>
        <td class="lbl" style="width:13%">Tour :</td>
        <td class="val val-wrap" style="width:37%"><strong>${esc(tourName)}${numNights !== '—' ? ` — ${esc(numNights)} Night${numNights === '1' ? '' : 's'}` : ''}</strong></td>
      </tr>
    </table>

    <!-- 6. SERVICE DESCRIPTION TABLE -->
    <table class="svc-tbl">
      <thead>
        <tr>
          <th class="center" style="width:32px">#</th>
          <th>SERVICE DESCRIPTION</th>
          <th class="center" style="width:70px">DAYS</th>
          <th class="num" style="width:92px">RATE (₹)</th>
          <th class="num" style="width:104px">AMOUNT (₹)</th>
        </tr>
      </thead>
      <tbody>
        ${serviceRowsHtml}
      </tbody>
    </table>

    <!-- 7. GST CALCULATION SECTION -->
    <table class="tot-tbl">
      ${hasInclusive ? `<tr><td class="t-lbl">Package Charge (GST inclusive):</td><td class="t-val">${fmtMoney(breakdown.subtotalAmount, currencyCode)}</td></tr>` : ''}
      <tr><td class="t-lbl">Taxable Value (Before GST):</td><td class="t-val">${fmtMoney(breakdown.taxableAmount, currencyCode)}</td></tr>
      ${cgstNum > 0 ? `<tr><td class="t-lbl">Central GST (CGST${uniformGstRate ? ` @ ${uniformGstRate / 2}%` : ''}):</td><td class="t-val">${fmtMoney(breakdown.cgstAmount, currencyCode)}</td></tr>` : ''}
      ${sgstNum > 0 ? `<tr><td class="t-lbl">State GST (SGST${uniformGstRate ? ` @ ${uniformGstRate / 2}%` : ''}):</td><td class="t-val">${fmtMoney(breakdown.sgstAmount, currencyCode)}</td></tr>` : ''}
      ${utgstNum > 0 ? `<tr><td class="t-lbl">UTGST${uniformGstRate ? ` @ ${uniformGstRate / 2}%` : ''}:</td><td class="t-val">${fmtMoney(breakdown.utgstAmount, currencyCode)}</td></tr>` : ''}
      ${igstNum > 0 ? `<tr><td class="t-lbl">Integrated GST (IGST${uniformGstRate ? ` @ ${uniformGstRate}%` : ''}):</td><td class="t-val">${fmtMoney(breakdown.igstAmount, currencyCode)}</td></tr>` : ''}
      <tr><td class="t-lbl"><strong>Total Tax (${taxGroupLabel}${uniformGstRate ? ` @ ${uniformGstRate}%` : ''}):</strong></td><td class="t-val"><strong>${fmtMoney(breakdown.totalTaxAmount, currencyCode)}</strong></td></tr>
      <tr class="t-grand"><td class="t-lbl">Grand Total (${esc(currencyCode)}):</td><td class="t-val">${fmtMoney(breakdown.grandTotal, currencyCode)}</td></tr>
    </table>

    <!-- 8. AMOUNT IN WORDS -->
    <div class="bar bar-grey">
      <span class="bar-title">Amount in words:</span> ${esc(amountWords)}
    </div>

    <!-- 9. COMPANY BANK DETAILS & AUTHORIZED SIGNATURE -->
    <div class="bottom-grid">
      <div class="bank-panel">
        <div class="bank-panel-hdr">Booked, Billed And Payable Through :</div>
        <div class="bank-panel-body">
          <div><strong>${esc(company.registeredName || company.companyName)}</strong></div>
          <div>(Vedagna Holidays &amp; Tours)</div>
          <div>${esc(company.address)}</div>
          <div>Bank: <strong>${esc(company.bankName)}</strong> | A/C No: <strong>${esc(company.accountNumberMasked)}</strong> | IFSC: <strong>${esc(company.ifsc)}</strong>${company.branch ? ` | Branch: ${esc(company.branch)}` : ''}</div>
          <div>${company.upiId ? `UPI VPA: <strong>${esc(company.upiId)}</strong> | ` : ''}Email: <strong>${esc(company.email)}</strong> | 24x7 Helpline: <strong>${esc(company.phone)}</strong></div>
        </div>
      </div>
      <div class="sig-panel">
        <div class="sig-title">Authorised Signature</div>
        <div class="sig-space">
          ${company.signatureDataUrl ? `<img src="${company.signatureDataUrl}" alt="Authorized Signature" class="sig-img" />` : ''}
        </div>
        <div class="sig-line">
          <div><strong>For ${esc(company.registeredName ? company.registeredName.replace('Private Limited', 'Pvt Ltd') : company.companyName)}</strong></div>
          <div style="color:#475569">${esc(company.signatoryName || 'Authorized Signatory')}</div>
        </div>
      </div>
    </div>

    <!-- 10. TERMS & CONDITIONS -->
    <ul class="terms-list">
      ${termsHtml}
    </ul>

    <!-- 11. FOOTER -->
    <div class="doc-footer">
      <div>${esc(company.registeredName || company.companyName)} — ${esc(company.email)} — ${esc(company.phone)}</div>
      <div>Tax Invoice ${esc(invoiceNumber)}${tourName !== '—' ? ` | ${esc(tourName)}` : ''}${travelDates !== '—' ? ` ${esc(travelDates)}` : ''}</div>
    </div>
  </div>
</body>
</html>`;
}
