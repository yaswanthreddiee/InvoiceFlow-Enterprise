import { AGODA_DEFAULT_CANCELLATION_POLICY, AGODA_DEFAULT_NOTES } from '../templates/agodaTemplateDef.js';

export interface AgodaPdfInput {
  clientName: string;
  termsAndConditions?: string;
  signatureDataUrl?: string;
  dynamicValues: Record<string, unknown>;
}

function esc(val: unknown): string {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function valStr(dv: Record<string, unknown>, key: string, fallback = ''): string {
  const v = dv[key];
  if (v === undefined || v === null || String(v).trim() === '') return fallback;
  return String(v).trim();
}

export function compileAgodaBookingHtml(input: AgodaPdfInput): string {
  const dv = input.dynamicValues || {};
  const bookingId = valStr(dv, 'booking_id', '—');
  const bookingRef = valStr(dv, 'booking_reference', '');
  const client = input.clientName || valStr(dv, 'guest_list', '—');
  const memberId = valStr(dv, 'member_id', '—');
  const country = valStr(dv, 'country_of_residence', 'India / India');
  const property = valStr(dv, 'property_name', '—');
  const address = valStr(dv, 'property_address', '—');
  const contact = valStr(dv, 'property_contact_number', '—');
  const rooms = valStr(dv, 'number_of_rooms', '—');
  const extraBeds = valStr(dv, 'number_of_extra_beds', '0');
  const adults = valStr(dv, 'number_of_adults', '—');
  const children = valStr(dv, 'number_of_children', '0');
  const roomType = valStr(dv, 'room_type', '—');
  const promotion = valStr(dv, 'promotion', '');
  const arrival = valStr(dv, 'arrival_date', '—');
  const departure = valStr(dv, 'departure_date', '—');
  const cancellationPolicy = valStr(dv, 'cancellation_policy', AGODA_DEFAULT_CANCELLATION_POLICY);
  const benefits = valStr(dv, 'benefits_included', 'Parking, Free WiFi');
  const paymentMethod = valStr(dv, 'payment_method', '');
  const rawCard = valStr(dv, 'masked_card_number', '');
  // Safety guard: never display full card numbers — keep only masked last 4 digits if numeric
  const maskedCard = /^\d{12,19}$/.test(rawCard.replace(/[\s-]/g, ''))
    ? `XXXX-XXXX-XXXX-${rawCard.replace(/[\s-]/g, '').slice(-4)}`
    : rawCard;
  const bookedName = valStr(dv, 'booked_through_name', 'Agoda Company Pte, Ltd.');
  const bookedAddr = valStr(dv, 'booked_through_address', '36 Robinson Road, City House #20-01,\nSingapore 068877');
  const remarks = valStr(dv, 'remarks', '');
  const guestList = valStr(dv, 'guest_list', client);
  const specialReq = valStr(dv, 'special_requests_note', 'All special requests are subject to availability upon arrival');

  const rawNotes = (input.termsAndConditions || '').trim();
  const isGenericDefault = !rawNotes || /^payment due within \d+ days/i.test(rawNotes);
  const notesList = (isGenericDefault ? AGODA_DEFAULT_NOTES : rawNotes)
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  const notesHtml = notesList
    .map((line, idx) => {
      const isImportant = idx === 0 && /^IMPORTANT:/i.test(line);
      const formatted = isImportant
        ? `<span class="imp">IMPORTANT:</span>${esc(line.replace(/^IMPORTANT:/i, ''))}`
        : esc(line);
      return `<li><span class="dot">&bull;</span><span>${formatted}</span></li>`;
    })
    .join('');

  const stripWords = Array.from({ length: 11 }, () => '<span>agoda</span>').join('');

  return `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <style>
    @page { size: A4 portrait; margin: 0; }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: Arial, Helvetica, sans-serif;
      color: #111111;
      background: #ffffff;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .page {
      width: 210mm;
      height: 297mm;
      padding: 8mm 10mm 10mm 10mm;
      background: #ffffff;
    }
    .voucher-frame {
      border: 1.5pt solid #000000;
      background: #ffffff;
      overflow: hidden;
    }
    /* Header */
    .hdr {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      padding: 2.8mm 3.5mm 1.8mm 3.5mm;
    }
    .agoda-word {
      font-size: 21pt;
      font-weight: 400;
      color: #5f5f5f;
      letter-spacing: 0.03em;
      line-height: 0.95;
      margin-bottom: 1.5mm;
    }
    .dots {
      display: flex;
      gap: 1.4mm;
      align-items: center;
    }
    .d {
      width: 4.3mm;
      height: 4.3mm;
      border-radius: 50%;
      display: inline-block;
    }
    .d-red { background: #e52833; }
    .d-orange { background: #fab800; }
    .d-yellow { background: #02a447; }
    .d-green { background: #a73d8e; }
    .d-blue { background: #1ca7df; }
    .hdr-right {
      text-align: right;
    }
    .hdr-title {
      font-size: 22pt;
      font-weight: 700;
      line-height: 1.02;
      margin-bottom: 1.2mm;
    }
    .t-black { color: #000000; }
    .t-red { color: #ff0000; }
    .hdr-sub {
      font-size: 7.4pt;
      color: #111111;
    }

    /* Repeated grey agoda strip */
    .agoda-strip {
      background: #c7c7c5;
      color: #ffffff;
      font-weight: 700;
      font-size: 7.8pt;
      letter-spacing: 0.02em;
      padding: 0.85mm 4.2mm;
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin: 0 3.5mm 3mm 3.5mm;
    }

    .inner {
      padding: 0 3.5mm 4mm 3.5mm;
    }

    /* Main 2-column booking grid */
    .main-grid {
      display: flex;
      gap: 3mm;
      margin-bottom: 3.5mm;
      align-items: stretch;
    }
    .left-col {
      width: 49%;
    }
    .right-col {
      width: 51%;
      background: #e6e6e6;
      padding: 1.5mm 2mm 3mm 2mm;
    }
    table.kv-left {
      width: 100%;
      border-collapse: collapse;
    }
    table.kv-left td {
      padding: 1.05mm 0.8mm;
      vertical-align: middle;
      font-size: 7.7pt;
      line-height: 1.28;
    }
    table.kv-left td.k {
      width: 39%;
      color: #111111;
      font-weight: 400;
      white-space: nowrap;
      vertical-align: top;
      padding-top: 1.6mm;
    }
    table.kv-left td.v {
      width: 61%;
      color: #000000;
      font-weight: 700;
    }
    .box-val {
      border: 0.8pt solid #d4d4d4;
      padding: 1.05mm 1.6mm;
      line-height: 1.36;
      background: #ffffff;
    }
    .box-val-compact {
      border: 0.8pt solid #d4d4d4;
      padding: 0.9mm 1.6mm;
      line-height: 1.25;
      background: #ffffff;
    }

    table.kv-right {
      width: 100%;
      border-collapse: separate;
      border-spacing: 0 1mm;
    }
    table.kv-right td.rk {
      width: 33.5%;
      font-size: 7.4pt;
      color: #111111;
      vertical-align: middle;
      padding-right: 1.4mm;
      white-space: nowrap;
    }
    table.kv-right td.rv {
      width: 66.5%;
      border: 0.9pt solid #ffffff;
      background: #e2e2e2;
      text-align: center;
      font-size: 7.7pt;
      font-weight: 700;
      color: #000000;
      padding: 1.05mm 1mm;
    }
    table.kv-right td.rv-promo {
      padding: 0.3mm 1mm;
      font-size: 7pt;
    }
    .promo-note {
      font-size: 7.5pt;
      color: #111111;
      margin-top: 2mm;
      padding-left: 0.5mm;
    }

    /* Cancellation Policy & Benefits */
    .policy-box {
      background: #e5e5e5;
      padding: 2mm 2.5mm;
      font-size: 7.8pt;
      line-height: 1.36;
      color: #111111;
      margin-bottom: 2.2mm;
    }
    .benefits-box {
      background: #d9d9d9;
      padding: 1.6mm 2.5mm;
      font-size: 7.9pt;
      color: #111111;
      margin-bottom: 3mm;
    }

    /* Grey-bordered Arrival + Payment + Booked Through + Signature panel */
    .arrival-card {
      border: 0.9pt solid #bdbdbd;
      padding: 2.5mm 3mm;
      margin-bottom: 3.5mm;
      background: #ffffff;
    }
    /* Arrival / Departure */
    .stay-row {
      display: flex;
      gap: 2.5mm;
      align-items: center;
      margin-bottom: 2.2mm;
    }
    .stay-lbl {
      font-size: 7.8pt;
      color: #111111;
      width: 11%;
    }
    .stay-val {
      background: #e5e5e5;
      padding: 1.4mm 2mm;
      text-align: center;
      font-size: 8pt;
      font-weight: 700;
      color: #000000;
      width: 34%;
    }

    /* Payment + Booked Through + Stamp */
    .pay-stamp-row {
      display: flex;
      gap: 4mm;
      align-items: flex-end;
      margin-bottom: 0;
    }
    .pay-left {
      width: 72%;
    }
    .pay-chips {
      display: flex;
      gap: 4mm;
      margin-bottom: 2.2mm;
    }
    .chip {
      background: #e5e5e5;
      color: #6b7280;
      font-size: 7.6pt;
      padding: 1mm 2.2mm;
    }
    .chip-pay { width: 42%; }
    .chip-card { width: 52%; }
    .booked-hdr {
      font-size: 7.9pt;
      font-weight: 700;
      color: #111111;
      margin-bottom: 1.2mm;
    }
    .booked-body {
      background: #d9d9d9;
      padding: 2mm 2.8mm;
      font-size: 7.8pt;
      line-height: 1.42;
      color: #111111;
    }
    .stamp-box {
      width: 28%;
      border: 0.8pt solid #d4d4d4;
      padding: 2.2mm 2.5mm;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      align-items: center;
      min-height: 29mm;
      text-align: center;
    }
    .stamp-placeholder {
      flex: 1;
      display: flex;
      align-items: center;
      justify-content: center;
      width: 100%;
    }
    .sig-img {
      max-height: 20mm;
      max-width: 100%;
      object-fit: contain;
      display: block;
    }
    .stamp-label {
      font-size: 7pt;
      color: #111111;
    }

    /* Remarks */
    .remarks {
      font-size: 7.8pt;
      line-height: 1.42;
      color: #111111;
      margin-bottom: 3.5mm;
    }
    .remarks .r-hdr { font-weight: 700; margin-bottom: 0.6mm; }
    .remarks .r-bold { font-weight: 700; margin-top: 0.6mm; }

    /* Notes Box */
    .notes-box {
      border: 0.9pt solid #999999;
      padding: 2.5mm 3mm;
    }
    .notes-hdr {
      font-size: 8pt;
      color: #111111;
      margin-bottom: 1.2mm;
    }
    .notes-list {
      list-style: none;
      font-size: 7.5pt;
      line-height: 1.42;
      color: #111111;
    }
    .notes-list li {
      display: flex;
      align-items: flex-start;
      gap: 1.4mm;
      margin-bottom: 1.2mm;
    }
    .notes-list .dot { font-size: 8pt; line-height: 1.1; }
    .notes-list .imp { color: #e12d2d; font-weight: 700; }
  </style>
</head>
<body>
  <div class="page">
    <div class="voucher-frame">
      <!-- Header -->
      <div class="hdr">
        <div>
          <div class="agoda-word">agoda</div>
          <div class="dots">
            <span class="d d-red"></span>
            <span class="d d-orange"></span>
            <span class="d d-yellow"></span>
            <span class="d d-green"></span>
            <span class="d d-blue"></span>
          </div>
        </div>
        <div class="hdr-right">
          <div class="hdr-title"><span class="t-black">Booking </span><span class="t-red">Confirmation</span></div>
          <div class="hdr-sub">Please present either an electronic or paper copy of your booking confirmation upon check-in.</div>
        </div>
      </div>

      <!-- Grey Agoda Strip -->
      <div class="agoda-strip">${stripWords}</div>

      <div class="inner">
        <!-- Main 2-column grid -->
        <div class="main-grid">
          <div class="left-col">
            <table class="kv-left">
              <tr><td class="k">Booking ID :</td><td class="v">${esc(bookingId)}</td></tr>
              <tr><td class="k">Booking Reference No :</td><td class="v">${esc(bookingRef)}</td></tr>
              <tr><td class="k">Client :</td><td class="v">${esc(client)}</td></tr>
              <tr><td class="k">Member ID :</td><td class="v">${esc(memberId)}</td></tr>
              <tr><td class="k">Country of Residence :</td><td class="v">${esc(country)}</td></tr>
              <tr><td class="k">Property :</td><td class="v"><div class="box-val">${esc(property)}</div></td></tr>
              <tr><td class="k">Address :</td><td class="v"><div class="box-val">${esc(address).replace(/\n/g, '<br/>')}</div></td></tr>
              <tr><td class="k">Property Contact Number :</td><td class="v"><div class="box-val-compact">${esc(contact)}</div></td></tr>
            </table>
          </div>
          <div class="right-col">
            <table class="kv-right">
              <tr><td class="rk">Number of Rooms:</td><td class="rv">${esc(rooms)}</td></tr>
              <tr><td class="rk">Number of Extra Beds :</td><td class="rv">${esc(extraBeds)}</td></tr>
              <tr><td class="rk">Number of Adults :</td><td class="rv">${esc(adults)}</td></tr>
              <tr><td class="rk">Number of Children :</td><td class="rv">${esc(children)}</td></tr>
              <tr><td class="rk">Room Type :</td><td class="rv">${esc(roomType)}</td></tr>
              <tr><td class="rk">Promotion :</td><td class="rv rv-promo">${esc(promotion) || '&nbsp;'}</td></tr>
            </table>
            <div class="promo-note">For Full Promotion details and conditions see confirmation email</div>
          </div>
        </div>

        <!-- Cancellation Policy -->
        <div class="policy-box">
          Cancellation Policy: ${esc(cancellationPolicy)}
        </div>

        <!-- Benefits -->
        <div class="benefits-box">
          Benefits Included ${esc(benefits)}
        </div>

        <!-- Grey-bordered Arrival / Payment / Signature Panel -->
        <div class="arrival-card">
        <!-- Arrival / Departure -->
        <div class="stay-row">
          <div class="stay-lbl">Arrival :</div>
          <div class="stay-val">${esc(arrival)}</div>
          <div class="stay-lbl" style="margin-left:3mm">Departure :</div>
          <div class="stay-val">${esc(departure)}</div>
        </div>

        <!-- Payment + Booked Through + Stamp Placeholder -->
        <div class="pay-stamp-row">
          <div class="pay-left">
            <div class="pay-chips">
              <div class="chip chip-pay">Payment Method : ${esc(paymentMethod)}</div>
              <div class="chip chip-card">Card No : ${esc(maskedCard)}</div>
            </div>
            <div class="booked-hdr">Booked And Payable Through :</div>
            <div class="booked-body">
              <div>${esc(bookedName)}</div>
              <div>${esc(bookedAddr).replace(/\n/g, '<br/>')}</div>
            </div>
          </div>
          <div class="stamp-box">
            <div class="stamp-placeholder">
              ${input.signatureDataUrl ? `<img src="${esc(input.signatureDataUrl)}" alt="Authorized Signature" class="sig-img" />` : ''}
            </div>
            <div class="stamp-label">Authorized Stamp &amp; Signature</div>
          </div>
        </div>
        </div>

        <!-- Remarks -->
        <div class="remarks">
          <div class="r-hdr">Remarks :</div>
          ${remarks ? `<div>${esc(remarks)}</div>` : ''}
          <div>Guest List: ${esc(guestList)}</div>
          <div class="r-bold">${esc(specialReq)}</div>
        </div>

        <!-- Notes -->
        <div class="notes-box">
          <div class="notes-hdr">Notes</div>
          <ul class="notes-list">
            ${notesHtml}
          </ul>
        </div>
      </div>
    </div>
  </div>
</body>
</html>`;
}
