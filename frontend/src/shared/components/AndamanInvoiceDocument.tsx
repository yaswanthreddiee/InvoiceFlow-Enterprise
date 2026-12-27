import React from 'react';
import { Box, Paper, Table, TableBody, TableCell, TableHead, TableRow, Typography } from '@mui/material';
import { INDIAN_STATES } from '@/constants';
import type {
  CompanyProfile,
  Customer,
  GstCalculationBreakdown,
  InvoiceLineItem,
  InvoicePaymentStatus,
} from '@/types';
import { formatCurrency, formatDate } from '@/utils/formatters';

interface AndamanInvoiceDocumentProps {
  company: CompanyProfile;
  customer?: Customer | null;
  customerAddress?: string;
  customerPhone?: string;
  customerEmail?: string;
  invoiceNumber: string | null;
  invoiceDate: string;
  placeOfSupplyCode: string;
  currencyCode: string;
  dynamicFieldValues: Record<string, unknown>;
  items: InvoiceLineItem[];
  breakdown: GstCalculationBreakdown;
  paymentStatus?: InvoicePaymentStatus;
  latestPaymentMethod?: string;
  termsAndConditions?: string;
  zoom?: number;
}

function fmtNum(val: unknown): string {
  const num = Number(val || 0);
  return new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(Number.isFinite(num) ? num : 0);
}

function fmtAmountDec(val: unknown): string {
  const num = Number(val || 0);
  return new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number.isFinite(num) ? num : 0);
}

function formatPaymentChannelLabel(raw: string): { short: string; sentence: string } {
  const key = raw.trim().toUpperCase();
  if (key === 'CREDIT_CARD' || key === 'CARD' || key === 'CC') {
    return { short: 'Credit Card (CC)', sentence: 'Credit Card (Channel: CC)' };
  }
  if (key === 'DEBIT_CARD') return { short: 'Debit Card', sentence: 'Debit Card' };
  if (key === 'UPI') return { short: 'UPI', sentence: 'UPI' };
  if (key === 'BANK_TRANSFER' || key === 'NEFT' || key === 'RTGS') {
    return { short: 'Bank Transfer (NEFT/RTGS)', sentence: 'Bank Transfer (NEFT/RTGS)' };
  }
  if (key === 'NET_BANKING') return { short: 'Net Banking', sentence: 'Net Banking' };
  if (key === 'CASH') return { short: 'Cash', sentence: 'Cash' };
  if (key === 'GATEWAY') return { short: 'Payment Gateway', sentence: 'Payment Gateway' };
  return { short: raw || '—', sentence: raw || '—' };
}

function normalizeBookingRef(raw: string): string {
  if (!raw || raw === '—') return '—';
  return raw.startsWith('#') ? raw : `#${raw}`;
}

function formatFullDate(val: string): string {
  if (!val) return '—';
  const isoPrefix = /^(\d{4}-\d{2}-\d{2})(?:T.*)?$/.exec(val.trim());
  const d = new Date(isoPrefix ? `${isoPrefix[1]}T00:00:00Z` : val);
  if (Number.isNaN(d.getTime())) return formatDate(val);
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
}

function compactDateTime(raw: string): string {
  if (!raw || raw === '—') return '—';
  const months: Record<string, string> = {
    january: 'Jan', february: 'Feb', march: 'Mar', april: 'Apr', may: 'May', june: 'Jun',
    july: 'Jul', august: 'Aug', september: 'Sep', october: 'Oct', november: 'Nov', december: 'Dec',
  };
  return raw.replace(
    /\b(\d{1,2})\s+(January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{4},?\s*/gi,
    (_m, d, mo) => `${d} ${months[mo.toLowerCase()] || mo} `
  );
}

function dvStr(dv: Record<string, unknown>, key: string, fallback = '—'): string {
  const v = dv[key];
  if (v === undefined || v === null || String(v).trim() === '') return fallback;
  return String(v).trim();
}

const cellLabelSx = {
  bgcolor: 'rgb(240, 240, 240)',
  fontWeight: 700,
  color: 'rgb(40, 40, 40)',
  border: '1px solid #FFFFFF',
  borderColor: '#FFFFFF !important',
  fontSize: '0.69rem',
  lineHeight: 1.25,
  py: '3px',
  px: '6px',
  width: '21%',
  whiteSpace: 'nowrap' as const,
};

const cellValSx = {
  border: '1px solid #FFFFFF',
  borderColor: '#FFFFFF !important',
  fontSize: '0.69rem',
  lineHeight: 1.25,
  color: 'rgb(40, 40, 40)',
  py: '3px',
  px: '6px',
  width: '34%',
  overflowWrap: 'anywhere' as const,
};

const cellLabelRightSx = {
  ...cellLabelSx,
  width: '20%',
};

const cellValRightSx = {
  ...cellValSx,
  width: '25%',
};

export const AndamanInvoiceDocument: React.FC<AndamanInvoiceDocumentProps> = ({
  company,
  customer,
  customerAddress,
  customerPhone,
  invoiceNumber,
  invoiceDate,
  placeOfSupplyCode,
  currencyCode,
  dynamicFieldValues: dv,
  items,
  breakdown,
  paymentStatus = 'UNPAID',
  latestPaymentMethod,
  termsAndConditions,
  zoom = 1,
}) => {
  const posState = INDIAN_STATES.find((s) => s.code === placeOfSupplyCode);
  const posLabel = posState ? `${posState.name} (${posState.code})` : placeOfSupplyCode;

  const hasInclusive = items.some((i) => Boolean(i.isTaxInclusive));
  const uniformGstRate = (() => {
    const rates = Array.from(new Set(items.filter((i) => i.gstRate > 0).map((i) => i.gstRate)));
    return rates.length === 1 ? rates[0] : null;
  })();

  const invNo = invoiceNumber || 'DRAFT';
  const bookingRef = normalizeBookingRef(dvStr(dv, 'booking_reference'));
  const country = dvStr(dv, 'country_of_residence', 'India');
  const packageName = dvStr(dv, 'package_name', items[0]?.itemName || '—');
  const addressRaw = customer?.billingAddress || customerAddress || '—';
  const address = /\b\d{6}\b/.test(addressRaw)
    ? addressRaw.replace(/,\s*Andhra Pradesh\s*$/i, '').trim()
    : addressRaw;
  const packageContact = dvStr(dv, 'package_contact_number', customerPhone || customer?.mobileNumber || '—');
  const sacRaw = dvStr(dv, 'sac_code', items[0]?.hsnSac || '998552');
  const sacDisplay = sacRaw.toLowerCase().includes('tour') ? sacRaw : `${sacRaw} (Tour Operator)`;
  const checkin = dvStr(dv, 'checkin_datetime');
  const checkout = dvStr(dv, 'checkout_datetime');
  const checkinOutCombined =
    checkin !== '—' && checkout !== '—'
      ? `${compactDateTime(checkin)} / ${compactDateTime(checkout)}`
      : checkin !== '—'
      ? compactDateTime(checkin)
      : compactDateTime(checkout);
  const numDays = dvStr(dv, 'number_of_days', String(items[0]?.quantity || 1));
  const ratePerDayRaw = dv.rate_per_day !== undefined && dv.rate_per_day !== '' ? Number(dv.rate_per_day) : Number(items[0]?.unitPrice || 0);
  const ratePerDayDisplay = `${formatCurrency(ratePerDayRaw, currencyCode).replace(/\.00$/, '')}${hasInclusive ? ' incl. GST' : ''}`;
  const numRooms = dvStr(dv, 'number_of_rooms');
  const roomType = dvStr(dv, 'room_type');
  const numAdults = dvStr(dv, 'number_of_adults');
  const childrenExtra = dvStr(dv, 'children_extra_beds', '0 / 0');
  const travelDates = dvStr(dv, 'travel_dates');
  const gstinPanDisplay = (() => {
    const dynG = dvStr(dv, 'buyer_gstin', '');
    if (dynG) return dynG;
    if (company.gstin && company.pan) return `${company.gstin} / ${company.pan}`;
    return company.gstin || company.pan || '—';
  })();
  const paymentFmt = formatPaymentChannelLabel(dvStr(dv, 'payment_channel', latestPaymentMethod || '—'));
  const paymentMethod = paymentFmt.short;
  const paymentSentence = paymentFmt.sentence;
  const txnRefs = String(dv.transaction_references || '')
    .split(/[\n,]+/)
    .map((r) => r.trim())
    .filter(Boolean);
  const settlementBank = dvStr(
    dv,
    'settlement_bank_account',
    company.bankDetails.bankName && company.bankDetails.accountNumberMasked
      ? `${company.bankDetails.bankName} A/C ${company.bankDetails.accountNumberMasked}`
      : '—'
  );
  const numNights = dvStr(dv, 'number_of_nights');
  const roomInfo = dvStr(dv, 'room_information', numRooms !== '—' && roomType !== '—' ? `${numRooms} × ${roomType} rooms` : '—');
  const packageIncludes = dvStr(
    dv,
    'package_includes',
    `${packageName}${numNights !== '—' ? ` — ${numNights} night(s)` : ''}${roomInfo !== '—' ? ` / ${roomInfo}` : ''}${numAdults !== '—' ? `; ${numAdults} adults` : ''}.`
  );
  const guestDetails = dvStr(
    dv,
    'guest_details',
    numAdults !== '—' ? `${numAdults} Adults${customer?.name ? ` (Lead: ${customer.name})` : ''}` : '—'
  );
  const tourName = dvStr(dv, 'tour_name', packageName);

  const cgstNum = Number(breakdown.cgstAmount || 0);
  const sgstNum = Number(breakdown.sgstAmount || 0);
  const utgstNum = Number(breakdown.utgstAmount || 0);
  const igstNum = Number(breakdown.igstAmount || 0);
  const taxGroupLabel = igstNum > 0 ? 'IGST' : utgstNum > 0 ? 'CGST + UTGST' : 'CGST + SGST';

  const statusColor =
    paymentStatus === 'PAID' ? '#047857' : paymentStatus === 'PARTIALLY_PAID' ? '#B45309' : '#B91C1C';

  const amountWords =
    hasInclusive && breakdown.amountInWords && !breakdown.amountInWords.toLowerCase().includes('gst included')
      ? `${breakdown.amountInWords} (GST Included)`
      : breakdown.amountInWords;

  const defaultTerms = [
    `IMPORTANT: At check-in, every guest must present a valid government-issued photo ID with the same name as the lead guest${customer?.name ? ` (${customer.name})` : ''}. For payments made by credit card, the card used for payment may be requested at settlement.`,
    'All rooms are guaranteed on the day of arrival. Sightseeing order may change due to traffic, weather, local restrictions or monument timings. Mini-bar, laundry, telephone, shopping and other personal expenses are billed directly.',
    `Tax invoice issued under Tour Operator Services (SAC ${sacRaw}) as per GST rules — GST${uniformGstRate ? ` @ ${uniformGstRate}% (${igstNum > 0 ? `IGST ${uniformGstRate}%` : `CGST ${uniformGstRate / 2}% + SGST ${uniformGstRate / 2}%`})` : ''} is ${hasInclusive ? 'included in the package charge shown above' : 'charged as shown above'}. Subject to Guntur jurisdiction only.`,
  ];
  const rawTerms = (termsAndConditions || '').trim();
  const isGenericDefaultTerms =
    !rawTerms || /^payment due within \d+ days/i.test(rawTerms);
  const termsList = isGenericDefaultTerms
    ? defaultTerms
    : rawTerms
        .split('\n')
        .map((l) => l.replace(/^\d+\.\s*/, '').trim())
        .filter(Boolean);

  return (
    <Box
      sx={{
        overflowX: 'auto',
        display: 'flex',
        justifyContent: 'center',
        py: 1,
        '@media print': { py: 0, overflow: 'visible' },
      }}
    >
      <Paper
        elevation={2}
        className="invoice-paper"
        sx={{
          width: '210mm',
          minHeight: '297mm',
          p: '6mm',
          bgcolor: '#FFFFFF',
          color: '#111827',
          transform: `scale(${zoom})`,
          transformOrigin: 'top center',
          boxSizing: 'border-box',
          fontFamily: "Arial, 'Segoe UI', Helvetica, sans-serif",
          '@media print': {
            transform: 'none',
            boxShadow: 'none',
            width: '100%',
            p: 0,
          },
        }}
      >
        <Box
          sx={{
            border: '1.2px solid #7F7F7F',
            px: '17px',
            pt: '15px',
            pb: '14px',
            bgcolor: '#FFFFFF',
            minHeight: '280mm',
            display: 'flex',
            flexDirection: 'column',
          }}
        >
          <Box>
          {/* 1. HEADER */}
          <Box
            sx={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'flex-start',
              gap: 2,
              pb: 0.85,
              borderBottom: '1.5px dashed #94A3B8',
              mb: 0.85,
            }}
          >
            <Box sx={{ display: 'flex', gap: 1, alignItems: 'flex-start', maxWidth: '55%' }}>
              {company.logoDataUrl && (
                <Box
                  component="img"
                  src={company.logoDataUrl}
                  alt="Company Logo"
                  sx={{ width: 42, height: 42, objectFit: 'contain' }}
                />
              )}
              <Box>
                <Typography
                  sx={{
                    color: '#1E3A5F',
                    fontSize: '1.15rem',
                    fontWeight: 800,
                    lineHeight: 1.12,
                    letterSpacing: '0.02em',
                  }}
                >
                  VEDAGNA
                  <br />
                  HOLIDAYS &amp; TOURS
                </Typography>
                <Typography sx={{ fontSize: '0.68rem', color: '#334155', mt: 0.35 }}>
                  {company.registeredName || company.companyName} — Guntur, Andhra Pradesh, India.
                </Typography>
              </Box>
            </Box>
            <Box sx={{ textAlign: 'right', maxWidth: '45%' }}>
              <Typography sx={{ fontSize: '1.4rem', fontWeight: 800, lineHeight: 1.1, mb: 0.4 }}>
                <Box component="span" sx={{ color: '#0F172A' }}>
                  Tax{' '}
                </Box>
                <Box component="span" sx={{ color: '#DC2626' }}>
                  Invoice
                </Box>
              </Typography>
              <Typography sx={{ fontSize: '0.65rem', color: '#334155', lineHeight: 1.3 }}>
                This is a computer-generated GST tax invoice for your tour booking. Please present a copy of this
                invoice along with the travel voucher upon check-in.
              </Typography>
            </Box>
          </Box>

          {/* 2. TWO-COLUMN INVOICE INFORMATION TABLE */}
          <Table size="small" sx={{ border: '1px solid #FFFFFF', borderColor: '#FFFFFF !important', mb: 0.85, borderCollapse: 'collapse', tableLayout: 'fixed', width: '100%' }}>
            <TableBody>
              <TableRow>
                <TableCell sx={cellLabelSx}>Invoice No :</TableCell>
                <TableCell sx={cellValSx}><strong>{invNo}</strong></TableCell>
                <TableCell sx={cellLabelRightSx}>Number of Days :</TableCell>
                <TableCell sx={{ ...cellValRightSx, textAlign: 'center', color: '#1A365D', fontWeight: 700 }}>{numDays}</TableCell>
              </TableRow>
              <TableRow>
                <TableCell sx={cellLabelSx}>Booking Reference No :</TableCell>
                <TableCell sx={cellValSx}>{bookingRef}</TableCell>
                <TableCell sx={cellLabelRightSx}>Rate Per Day :</TableCell>
                <TableCell sx={{ ...cellValRightSx, textAlign: 'center', color: '#1A365D', fontWeight: 700 }}>{ratePerDayDisplay}</TableCell>
              </TableRow>
              <TableRow>
                <TableCell sx={cellLabelSx}>Client :</TableCell>
                <TableCell sx={cellValSx}><strong>{customer?.name || 'Select Customer'}</strong></TableCell>
                <TableCell sx={cellLabelRightSx}>Number of Rooms :</TableCell>
                <TableCell sx={{ ...cellValRightSx, textAlign: 'center', color: '#1A365D', fontWeight: 700 }}>{numRooms}</TableCell>
              </TableRow>
              <TableRow>
                <TableCell sx={cellLabelSx}>Country of Residence :</TableCell>
                <TableCell sx={cellValSx}>{country}</TableCell>
                <TableCell sx={cellLabelRightSx}>Room Type :</TableCell>
                <TableCell sx={{ ...cellValRightSx, textAlign: 'left' }}>{roomType}</TableCell>
              </TableRow>
              <TableRow>
                <TableCell sx={cellLabelSx}>Package :</TableCell>
                <TableCell sx={cellValSx}><strong>{packageName}</strong></TableCell>
                <TableCell sx={cellLabelRightSx}>Number of Adults :</TableCell>
                <TableCell sx={{ ...cellValRightSx, textAlign: 'center', color: '#1A365D', fontWeight: 700 }}>{numAdults}</TableCell>
              </TableRow>
              <TableRow>
                <TableCell sx={cellLabelSx}>Address :</TableCell>
                <TableCell sx={cellValSx}>{address}</TableCell>
                <TableCell sx={cellLabelRightSx}>Children / Extra Beds :</TableCell>
                <TableCell sx={{ ...cellValRightSx, textAlign: 'left' }}>{childrenExtra}</TableCell>
              </TableRow>
              <TableRow>
                <TableCell sx={{ ...cellLabelSx, whiteSpace: 'normal' }}>Package Contact Number :</TableCell>
                <TableCell sx={cellValSx}>{packageContact}</TableCell>
                <TableCell sx={cellLabelRightSx}>Travel Dates :</TableCell>
                <TableCell sx={cellValRightSx}>{travelDates}</TableCell>
              </TableRow>
              <TableRow>
                <TableCell sx={cellLabelSx}>SAC Code :</TableCell>
                <TableCell sx={cellValSx}>{sacDisplay}</TableCell>
                <TableCell sx={cellLabelRightSx}>GSTIN / PAN :</TableCell>
                <TableCell sx={cellValRightSx}>{gstinPanDisplay}</TableCell>
              </TableRow>
              <TableRow>
                <TableCell sx={cellLabelSx}>Check-in / Check-out :</TableCell>
                <TableCell sx={cellValSx}>{checkinOutCombined}</TableCell>
                <TableCell sx={cellLabelRightSx}>Invoice Date :</TableCell>
                <TableCell sx={cellValRightSx}>{formatFullDate(invoiceDate)}</TableCell>
              </TableRow>
              <TableRow>
                <TableCell sx={cellLabelSx}>Place of Supply :</TableCell>
                <TableCell sx={cellValSx}>{posLabel}</TableCell>
                <TableCell sx={cellLabelRightSx}>Payment Method :</TableCell>
                <TableCell sx={cellValRightSx}>{paymentMethod}</TableCell>
              </TableRow>
            </TableBody>
          </Table>

          {/* 3. PAYMENT STATUS BAR */}
          <Box
            sx={{
              border: '1px solid #B4B4B4',
              boxShadow: 'inset 0 0 0 1px #E4E4E4',
              bgcolor: '#FAFAFA',
              px: 1.1,
              py: 0.7,
              mb: 0.9,
              fontSize: '0.72rem',
              lineHeight: 1.34,
              fontWeight: 700,
              overflowWrap: 'anywhere',
              width: '100%',
            }}
          >
            <strong>Payment Status: </strong>
            <Box component="span" sx={{ fontWeight: 800, color: statusColor }}>
              {paymentStatus.replace('_', ' ')}
              {paymentStatus === 'PAID' ? ' ✓' : ''}
            </Box>
            {paymentSentence !== '—' && <> — received via <strong>{paymentSentence}</strong></>}
            {txnRefs.length > 0 && <> | <strong>UTR / Ref No:</strong> {txnRefs.join(', ')}</>}
            {settlementBank !== '—' && <> | <strong>Settlement account:</strong> {settlementBank}</>}
          </Box>

          {/* 4. PACKAGE INCLUDES */}
          <Box
            sx={{
              border: '1px solid #B4B4B4',
              boxShadow: 'inset 0 0 0 1px #E4E4E4',
              bgcolor: '#F5F5F5',
              px: 1.1,
              py: 0.7,
              mb: 0.9,
              fontSize: '0.72rem',
              lineHeight: 1.38,
              overflowWrap: 'anywhere',
              width: '100%',
            }}
          >
            <Box><strong>Package Includes</strong> {packageName}</Box>
            <Box>{packageIncludes}</Box>
          </Box>

          {/* 5. ARRIVAL, DEPARTURE & GUESTS */}
          <Table
            size="small"
            sx={{
              width: '100%',
              tableLayout: 'fixed',
              border: '1px solid #B4B4B4',
              boxShadow: 'inset 0 0 0 1px #E4E4E4',
              mb: 1,
              borderCollapse: 'collapse',
            }}
          >
            <colgroup>
              <col style={{ width: '12.5%' }} />
              <col style={{ width: '37.5%' }} />
              <col style={{ width: '14%' }} />
              <col style={{ width: '36%' }} />
            </colgroup>
            <TableBody>
              <TableRow>
                <TableCell sx={{ ...cellLabelSx, border: '1px solid #C8C8C8', borderColor: '#C8C8C8 !important', py: 0.85, px: 1.1, verticalAlign: 'middle' }}>Arrival :</TableCell>
                <TableCell sx={{ ...cellValSx, border: '1px solid #C8C8C8', borderColor: '#C8C8C8 !important', py: 0.85, px: 1.1, verticalAlign: 'middle' }}><strong>{checkin}</strong></TableCell>
                <TableCell sx={{ ...cellLabelSx, border: '1px solid #C8C8C8', borderColor: '#C8C8C8 !important', py: 0.85, px: 1.1, verticalAlign: 'middle' }}>Departure :</TableCell>
                <TableCell sx={{ ...cellValSx, border: '1px solid #C8C8C8', borderColor: '#C8C8C8 !important', py: 0.85, px: 1.1, verticalAlign: 'middle' }}><strong>{checkout}</strong></TableCell>
              </TableRow>
              <TableRow>
                <TableCell sx={{ ...cellLabelSx, border: '1px solid #C8C8C8', borderColor: '#C8C8C8 !important', py: 0.85, px: 1.1, verticalAlign: 'middle' }}>Guests :</TableCell>
                <TableCell sx={{ ...cellValSx, border: '1px solid #C8C8C8', borderColor: '#C8C8C8 !important', py: 0.85, px: 1.1, verticalAlign: 'middle' }}><strong>{guestDetails}</strong></TableCell>
                <TableCell sx={{ ...cellLabelSx, border: '1px solid #C8C8C8', borderColor: '#C8C8C8 !important', py: 0.85, px: 1.1, verticalAlign: 'middle' }}>Tour :</TableCell>
                <TableCell sx={{ ...cellValSx, border: '1px solid #C8C8C8', borderColor: '#C8C8C8 !important', pt: 0.65, pb: 0.85, px: 1.1, verticalAlign: 'top' }}>
                  <strong>
                    {tourName}
                    {numNights !== '—' ? ` — ${numNights} Night${numNights === '1' ? '' : 's'}` : ''}
                  </strong>
                </TableCell>
              </TableRow>
            </TableBody>
          </Table>

          {/* 6. SERVICE DESCRIPTION TABLE */}
          <Table
            size="small"
            sx={{
              width: '100%',
              tableLayout: 'fixed',
              border: '1px solid #B4B4B4',
              borderCollapse: 'collapse',
            }}
          >
            <colgroup>
              <col style={{ width: '4.2%' }} />
              <col style={{ width: '49.8%' }} />
              <col style={{ width: '8.8%' }} />
              <col style={{ width: '17.2%' }} />
              <col style={{ width: '20%' }} />
            </colgroup>
            <TableHead>
              <TableRow
                sx={{
                  '& th': {
                    bgcolor: 'rgb(236, 236, 236)',
                    color: 'rgb(40, 40, 40)',
                    fontWeight: 800,
                    fontSize: '0.7rem',
                    borderTop: '1px solid #B4B4B4',
                    borderBottom: '1px solid #B4B4B4',
                    borderLeft: '1px solid #C8C8C8',
                    borderRight: '1px solid #C8C8C8',
                    py: 0.75,
                    px: 0.9,
                    verticalAlign: 'middle',
                  },
                }}
              >
                <TableCell align="center">#</TableCell>
                <TableCell>SERVICE DESCRIPTION</TableCell>
                <TableCell align="center">DAYS</TableCell>
                <TableCell align="right">RATE (₹)</TableCell>
                <TableCell align="right">AMOUNT (₹)</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {items.map((item, idx) => (
                <TableRow
                  key={item.id}
                  sx={{
                    '& td': {
                      borderTop: 'none',
                      borderBottom: '1px solid #C8C8C8',
                      borderLeft: '1px solid #C8C8C8',
                      borderRight: '1px solid #C8C8C8',
                      fontSize: '0.74rem',
                      lineHeight: 1.38,
                      py: 0.9,
                      px: 0.9,
                      verticalAlign: 'middle',
                    },
                  }}
                >
                  <TableCell align="center">{idx + 1}</TableCell>
                  <TableCell sx={{ overflowWrap: 'anywhere', color: 'rgb(40, 40, 40)' }}>
                    {item.itemName || 'Tour Service'}
                    {item.description && (
                      <Typography variant="caption" display="block" sx={{ color: 'rgb(40, 40, 40)', fontSize: '0.67rem', mt: 0.2 }}>
                        {item.description}
                      </Typography>
                    )}
                  </TableCell>
                  <TableCell align="center">{fmtNum(item.quantity)}</TableCell>
                  <TableCell align="right" sx={{ fontWeight: 700 }}>{fmtNum(item.unitPrice)}</TableCell>
                  <TableCell align="right" sx={{ fontWeight: 700 }}>{fmtAmountDec(item.lineTotal)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>

          {/* 7. GST CALCULATION SECTION (clean NO internal horizontal dividers matching reference) */}
          <Box sx={{ borderLeft: '1px solid #B0B0B0', borderRight: '1px solid #B0B0B0', borderBottom: '1px solid #B0B0B0', pt: 0.5, pb: 0.25, mb: 1, bgcolor: '#FFFFFF', width: '100%' }}>
          <Table size="small" sx={{ borderCollapse: 'collapse' }}>
            <TableBody>
              {hasInclusive && (
                <TableRow>
                  <TableCell sx={{ fontSize: '0.72rem', py: 0.35, px: 1, border: 'none', color: 'rgb(40, 40, 40)', width: '58%' }}>
                    Package Charge (GST inclusive):
                  </TableCell>
                  <TableCell align="right" sx={{ fontSize: '0.72rem', py: 0.35, px: 1, border: 'none', fontWeight: 700, color: '#1A365D', width: '18%' }}>
                    {formatCurrency(breakdown.subtotalAmount, currencyCode)}
                  </TableCell>
                  <TableCell sx={{ width: '24%', border: 'none', p: 0 }} />
                </TableRow>
              )}
              <TableRow>
                <TableCell sx={{ fontSize: '0.72rem', py: 0.35, px: 1, border: 'none', color: 'rgb(40, 40, 40)', width: '58%' }}>
                  Taxable Value (Before GST):
                </TableCell>
                <TableCell align="right" sx={{ fontSize: '0.72rem', py: 0.35, px: 1, border: 'none', fontWeight: 700, color: '#1A365D', width: '18%' }}>
                  {formatCurrency(breakdown.taxableAmount, currencyCode)}
                </TableCell>
                <TableCell sx={{ width: '24%', border: 'none', p: 0 }} />
              </TableRow>
              {cgstNum > 0 && (
                <TableRow>
                  <TableCell sx={{ fontSize: '0.72rem', py: 0.35, px: 1, border: 'none', color: 'rgb(40, 40, 40)', width: '58%' }}>
                    Central GST (CGST{uniformGstRate ? ` @ ${uniformGstRate / 2}%` : ''}):
                  </TableCell>
                  <TableCell align="right" sx={{ fontSize: '0.72rem', py: 0.35, px: 1, border: 'none', fontWeight: 700, color: '#1A365D', width: '18%' }}>
                    {formatCurrency(breakdown.cgstAmount, currencyCode)}
                  </TableCell>
                  <TableCell sx={{ width: '24%', border: 'none', p: 0 }} />
                </TableRow>
              )}
              {sgstNum > 0 && (
                <TableRow>
                  <TableCell sx={{ fontSize: '0.72rem', py: 0.35, px: 1, border: 'none', color: 'rgb(40, 40, 40)', width: '58%' }}>
                    State GST (SGST{uniformGstRate ? ` @ ${uniformGstRate / 2}%` : ''}):
                  </TableCell>
                  <TableCell align="right" sx={{ fontSize: '0.72rem', py: 0.35, px: 1, border: 'none', fontWeight: 700, color: '#1A365D', width: '18%' }}>
                    {formatCurrency(breakdown.sgstAmount, currencyCode)}
                  </TableCell>
                  <TableCell sx={{ width: '24%', border: 'none', p: 0 }} />
                </TableRow>
              )}
              {utgstNum > 0 && (
                <TableRow>
                  <TableCell sx={{ fontSize: '0.72rem', py: 0.35, px: 1, border: 'none', color: 'rgb(40, 40, 40)', width: '58%' }}>
                    UTGST{uniformGstRate ? ` @ ${uniformGstRate / 2}%` : ''}:
                  </TableCell>
                  <TableCell align="right" sx={{ fontSize: '0.72rem', py: 0.35, px: 1, border: 'none', fontWeight: 700, color: '#1A365D', width: '18%' }}>
                    {formatCurrency(breakdown.utgstAmount, currencyCode)}
                  </TableCell>
                  <TableCell sx={{ width: '24%', border: 'none', p: 0 }} />
                </TableRow>
              )}
              {igstNum > 0 && (
                <TableRow>
                  <TableCell sx={{ fontSize: '0.72rem', py: 0.35, px: 1, border: 'none', color: 'rgb(40, 40, 40)', width: '58%' }}>
                    Integrated GST (IGST{uniformGstRate ? ` @ ${uniformGstRate}%` : ''}):
                  </TableCell>
                  <TableCell align="right" sx={{ fontSize: '0.72rem', py: 0.35, px: 1, border: 'none', fontWeight: 700, color: '#1A365D', width: '18%' }}>
                    {formatCurrency(breakdown.igstAmount, currencyCode)}
                  </TableCell>
                  <TableCell sx={{ width: '24%', border: 'none', p: 0 }} />
                </TableRow>
              )}
              <TableRow>
                <TableCell sx={{ fontSize: '0.72rem', py: 0.35, px: 1, border: 'none', fontWeight: 700, color: 'rgb(40, 40, 40)', width: '58%' }}>
                  Total Tax ({taxGroupLabel}{uniformGstRate ? ` @ ${uniformGstRate}%` : ''}):
                </TableCell>
                <TableCell align="right" sx={{ fontSize: '0.72rem', py: 0.35, px: 1, border: 'none', fontWeight: 700, color: '#1A365D', width: '18%' }}>
                  {formatCurrency(breakdown.totalTaxAmount, currencyCode)}
                </TableCell>
                <TableCell sx={{ width: '24%', border: 'none', p: 0 }} />
              </TableRow>
              <TableRow sx={{ bgcolor: '#FFFFFF' }}>
                <TableCell sx={{ fontSize: '0.92rem', py: 0.6, px: 1, borderTop: '1px solid #8C96A3', borderBottom: 'none', fontWeight: 800, color: 'rgb(40, 40, 40)', width: '58%' }}>
                  Grand Total ({currencyCode}):
                </TableCell>
                <TableCell align="right" sx={{ fontSize: '0.98rem', py: 0.6, px: 1, borderTop: '1px solid #8C96A3', borderBottom: 'none', fontWeight: 800, color: '#DC2626', width: '18%' }}>
                  {formatCurrency(breakdown.grandTotal, currencyCode)}
                </TableCell>
                <TableCell sx={{ borderTop: 'none', borderBottom: 'none', width: '24%', p: 0 }} />
              </TableRow>
            </TableBody>
          </Table>
          </Box>

          {/* 8. AMOUNT IN WORDS */}
          <Box sx={{ border: '1px solid #B0B0B0', bgcolor: 'rgb(240, 240, 240)', px: 1, py: 0.65, mb: 1.25, fontSize: '0.72rem', fontWeight: 700 }}>
            Amount in words: {amountWords}
          </Box>

          {/* 9. BANK DETAILS & AUTHORIZED SIGNATURE */}
          <Box sx={{ display: 'flex', gap: 1.25, mb: 1.25, alignItems: 'stretch' }}>
            <Box sx={{ flex: 2.15, border: '1px solid #B0B0B0' }}>
              <Box sx={{ bgcolor: 'rgb(240, 240, 240)', borderBottom: '1px solid #C8C8C8', px: 1, py: 0.5, fontSize: '0.72rem', fontWeight: 800, color: 'rgb(40, 40, 40)' }}>
                Booked, Billed And Payable Through :
              </Box>
              <Box sx={{ px: 1, py: 0.65, fontSize: '0.66rem', lineHeight: 1.46, color: 'rgb(40, 40, 40)', overflowWrap: 'anywhere' }}>
                <Box>{company.registeredName || company.companyName} (Vedagna Holidays &amp; Tours)</Box>
                <Box>{company.address}</Box>
                <Box>
                  Bank: {company.bankDetails.bankName} | A/C No: {company.bankDetails.accountNumberMasked} | IFSC: {company.bankDetails.ifsc}
                  {company.bankDetails.branch ? ` | Branch: ${company.bankDetails.branch}` : ''}
                </Box>
                <Box>
                  {company.upiId ? <>UPI VPA: {company.upiId} | </> : null}
                  Email: {company.email} | 24x7 Helpline: {company.phone}
                </Box>
              </Box>
            </Box>
            <Box
              sx={{
                flex: 1,
                border: '1px solid #B0B0B0',
                p: 0.85,
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                textAlign: 'center',
              }}
            >
              <Typography sx={{ fontSize: '0.68rem', fontWeight: 400, color: 'rgb(40, 40, 40)' }}>
                Authorised Signature
              </Typography>
              <Box sx={{ height: 42, display: 'flex', alignItems: 'center', justifyContent: 'center', my: 0.5 }}>
                {company.signatureDataUrl && (
                  <Box component="img" src={company.signatureDataUrl} alt="Authorized Signature" sx={{ maxHeight: 40, maxWidth: '100%', objectFit: 'contain' }} />
                )}
              </Box>
              <Box sx={{ pt: 0.4, fontSize: '0.68rem' }}>
                <Box><strong>For {(company.registeredName || company.companyName).replace('Private Limited', 'Pvt Ltd')}</strong></Box>
                <Box sx={{ color: '#475569' }}>{company.signatoryName || 'Authorized Signatory'}</Box>
              </Box>
            </Box>
          </Box>

          {/* 10. TERMS & CONDITIONS */}
          <Box component="ul" sx={{ listStyle: 'none', m: 0, p: 0, mb: 1.5, fontSize: '0.64rem', lineHeight: 1.42, color: 'rgb(40, 40, 40)' }}>
            {termsList.map((line, idx) => (
              <Box component="li" key={idx} sx={{ display: 'flex', alignItems: 'flex-start', gap: 0.65, mb: 0.4 }}>
                <Box component="span" sx={{ color: idx === 0 ? '#DC2626' : 'rgb(40, 40, 40)', fontSize: '0.72rem', lineHeight: 1.2, flexShrink: 0 }}>
                  ●
                </Box>
                <Box component="span">{line}</Box>
              </Box>
            ))}
          </Box>
          </Box>

          {/* 11. FOOTER */}
          <Box
            sx={{
              borderTop: 'none',
              pt: '8px',
              pb: '3px',
              mt: 'auto',
              display: 'flex',
              justifyContent: 'space-between',
              fontSize: '0.62rem',
              color: 'rgb(40, 40, 40)',
              gap: 1,
            }}
          >
            <Box>
              {company.registeredName || company.companyName} — {company.email} — {company.phone}
            </Box>
            <Box>
              Tax Invoice {invNo}
              {tourName !== '—' ? ` | ${tourName}` : ''}
              {travelDates !== '—' ? ` ${travelDates}` : ''}
            </Box>
          </Box>
        </Box>
      </Paper>
    </Box>
  );
};
