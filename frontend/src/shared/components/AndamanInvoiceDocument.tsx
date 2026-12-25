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

function dvStr(dv: Record<string, unknown>, key: string, fallback = '—'): string {
  const v = dv[key];
  if (v === undefined || v === null || String(v).trim() === '') return fallback;
  return String(v).trim();
}

const cellLabelSx = {
  bgcolor: '#EDF2F7',
  fontWeight: 700,
  color: '#1E293B',
  border: '1px solid #CBD5E1',
  fontSize: '0.72rem',
  py: 0.45,
  px: 0.75,
  width: '18%',
  whiteSpace: 'nowrap',
};

const cellValSx = {
  border: '1px solid #CBD5E1',
  fontSize: '0.72rem',
  color: '#0F172A',
  py: 0.45,
  px: 0.75,
  width: '32%',
  overflowWrap: 'anywhere' as const,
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
  const bookingRef = dvStr(dv, 'booking_reference');
  const country = dvStr(dv, 'country_of_residence', 'India');
  const packageName = dvStr(dv, 'package_name', items[0]?.itemName || '—');
  const address = customer?.billingAddress || customerAddress || '—';
  const packageContact = dvStr(dv, 'package_contact_number', customerPhone || customer?.mobileNumber || '—');
  const sacRaw = dvStr(dv, 'sac_code', items[0]?.hsnSac || '998552');
  const sacDisplay = sacRaw.toLowerCase().includes('tour') ? sacRaw : `${sacRaw} (Tour Operator)`;
  const checkin = dvStr(dv, 'checkin_datetime');
  const checkout = dvStr(dv, 'checkout_datetime');
  const checkinOutCombined =
    checkin !== '—' && checkout !== '—' ? `${checkin} / ${checkout}` : checkin !== '—' ? checkin : checkout;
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
  const paymentMethod = dvStr(dv, 'payment_channel', latestPaymentMethod || '—');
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
    `IMPORTANT: At check-in, every guest must present a valid government-issued photo ID with the same name as the lead guest${customer?.name ? ` (${customer.name})` : ''}.`,
    'For payments made by credit card, the card used for payment may be requested at check-in.',
    'All rooms are guaranteed on the day of arrival. Sightseeing order may change due to traffic, weather, local restrictions, or monument timings.',
    'Minibar, laundry, telephone, shopping, and other personal expenses are billed directly.',
    `This tax invoice is issued under Tour Operator Services (SAC ${sacRaw}). GST${uniformGstRate ? ` @ ${uniformGstRate}% (${igstNum > 0 ? `IGST ${uniformGstRate}%` : `CGST ${uniformGstRate / 2}% + SGST ${uniformGstRate / 2}%`})` : ''} is ${hasInclusive ? 'included in the package charge shown above' : 'charged as shown above'}. Subject to Guntur jurisdiction only.`,
  ];
  const termsList = termsAndConditions
    ? termsAndConditions
        .split('\n')
        .map((l) => l.replace(/^\d+\.\s*/, '').trim())
        .filter(Boolean)
    : defaultTerms;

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
          p: '10mm',
          bgcolor: '#FFFFFF',
          color: '#0F172A',
          transform: `scale(${zoom})`,
          transformOrigin: 'top center',
          boxSizing: 'border-box',
          '@media print': {
            transform: 'none',
            boxShadow: 'none',
            width: '100%',
            p: 0,
          },
        }}
      >
        <Box sx={{ border: '1.5px solid #475569', p: 2, bgcolor: '#FFFFFF' }}>
          {/* 1. HEADER */}
          <Box
            sx={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'flex-start',
              gap: 2,
              pb: 1.25,
              borderBottom: '1.5px dashed #94A3B8',
              mb: 1.25,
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
          <Table size="small" sx={{ border: '1px solid #94A3B8', mb: 1, borderCollapse: 'collapse' }}>
            <TableBody>
              <TableRow>
                <TableCell sx={cellLabelSx}>Invoice No :</TableCell>
                <TableCell sx={cellValSx}><strong>{invNo}</strong></TableCell>
                <TableCell sx={cellLabelSx}>Number of Days :</TableCell>
                <TableCell sx={{ ...cellValSx, textAlign: 'center' }}><strong>{numDays}</strong></TableCell>
              </TableRow>
              <TableRow>
                <TableCell sx={cellLabelSx}>Booking Reference No :</TableCell>
                <TableCell sx={cellValSx}>{bookingRef}</TableCell>
                <TableCell sx={cellLabelSx}>Rate Per Day :</TableCell>
                <TableCell sx={{ ...cellValSx, textAlign: 'center' }}>{ratePerDayDisplay}</TableCell>
              </TableRow>
              <TableRow>
                <TableCell sx={cellLabelSx}>Client :</TableCell>
                <TableCell sx={cellValSx}><strong>{customer?.name || 'Select Customer'}</strong></TableCell>
                <TableCell sx={cellLabelSx}>Number of Rooms :</TableCell>
                <TableCell sx={{ ...cellValSx, textAlign: 'center' }}>{numRooms}</TableCell>
              </TableRow>
              <TableRow>
                <TableCell sx={cellLabelSx}>Country of Residence :</TableCell>
                <TableCell sx={cellValSx}>{country}</TableCell>
                <TableCell sx={cellLabelSx}>Room Type :</TableCell>
                <TableCell sx={{ ...cellValSx, textAlign: 'center' }}>{roomType}</TableCell>
              </TableRow>
              <TableRow>
                <TableCell sx={cellLabelSx}>Package :</TableCell>
                <TableCell sx={cellValSx}><strong>{packageName}</strong></TableCell>
                <TableCell sx={cellLabelSx}>Number of Adults :</TableCell>
                <TableCell sx={{ ...cellValSx, textAlign: 'center' }}>{numAdults}</TableCell>
              </TableRow>
              <TableRow>
                <TableCell sx={cellLabelSx}>Address :</TableCell>
                <TableCell sx={cellValSx}>{address}</TableCell>
                <TableCell sx={cellLabelSx}>Children / Extra Beds :</TableCell>
                <TableCell sx={{ ...cellValSx, textAlign: 'center' }}>{childrenExtra}</TableCell>
              </TableRow>
              <TableRow>
                <TableCell sx={cellLabelSx}>Package Contact Number :</TableCell>
                <TableCell sx={cellValSx}>{packageContact}</TableCell>
                <TableCell sx={cellLabelSx}>Travel Dates :</TableCell>
                <TableCell sx={cellValSx}>{travelDates}</TableCell>
              </TableRow>
              <TableRow>
                <TableCell sx={cellLabelSx}>SAC Code :</TableCell>
                <TableCell sx={cellValSx}>{sacDisplay}</TableCell>
                <TableCell sx={cellLabelSx}>GSTIN / PAN :</TableCell>
                <TableCell sx={cellValSx}>{gstinPanDisplay}</TableCell>
              </TableRow>
              <TableRow>
                <TableCell sx={cellLabelSx}>Check-in / Check-out :</TableCell>
                <TableCell sx={cellValSx}>{checkinOutCombined}</TableCell>
                <TableCell sx={cellLabelSx}>Invoice Date :</TableCell>
                <TableCell sx={cellValSx}>{formatDate(invoiceDate)}</TableCell>
              </TableRow>
              <TableRow>
                <TableCell sx={cellLabelSx}>Place of Supply :</TableCell>
                <TableCell sx={cellValSx}>{posLabel}</TableCell>
                <TableCell sx={cellLabelSx}>Payment Method :</TableCell>
                <TableCell sx={cellValSx}>{paymentMethod}</TableCell>
              </TableRow>
            </TableBody>
          </Table>

          {/* 3. PAYMENT STATUS BAR */}
          <Box sx={{ border: '1px solid #94A3B8', bgcolor: '#F8FAFC', px: 1, py: 0.7, mb: 1, fontSize: '0.72rem', overflowWrap: 'anywhere' }}>
            <strong>Payment Status: </strong>
            <Box component="span" sx={{ fontWeight: 800, color: statusColor }}>
              {paymentStatus.replace('_', ' ')}
              {paymentStatus === 'PAID' ? ' ✓' : ''}
            </Box>
            {paymentMethod !== '—' && <> — received via <strong>{paymentMethod}</strong></>}
            {txnRefs.length > 0 && <> | <strong>UTR / Ref No:</strong> {txnRefs.join(', ')}</>}
            {settlementBank !== '—' && <> | <strong>Settlement account:</strong> {settlementBank}</>}
          </Box>

          {/* 4. PACKAGE INCLUDES */}
          <Box sx={{ border: '1px solid #94A3B8', bgcolor: '#EDF2F7', px: 1, py: 0.7, mb: 1, fontSize: '0.72rem', overflowWrap: 'anywhere' }}>
            <Box><strong>Package Includes</strong> {packageName}</Box>
            <Box>{packageIncludes}</Box>
          </Box>

          {/* 5. ARRIVAL, DEPARTURE & GUESTS */}
          <Table size="small" sx={{ border: '1px solid #94A3B8', mb: 1, borderCollapse: 'collapse' }}>
            <TableBody>
              <TableRow>
                <TableCell sx={{ ...cellLabelSx, width: '13%' }}>Arrival :</TableCell>
                <TableCell sx={{ ...cellValSx, width: '37%' }}><strong>{checkin}</strong></TableCell>
                <TableCell sx={{ ...cellLabelSx, width: '13%' }}>Departure :</TableCell>
                <TableCell sx={{ ...cellValSx, width: '37%' }}><strong>{checkout}</strong></TableCell>
              </TableRow>
              <TableRow>
                <TableCell sx={{ ...cellLabelSx, width: '13%' }}>Guests :</TableCell>
                <TableCell sx={{ ...cellValSx, width: '37%' }}><strong>{guestDetails}</strong></TableCell>
                <TableCell sx={{ ...cellLabelSx, width: '13%' }}>Tour :</TableCell>
                <TableCell sx={{ ...cellValSx, width: '37%' }}>
                  <strong>
                    {tourName}
                    {numNights !== '—' ? ` — ${numNights} Night${numNights === '1' ? '' : 's'}` : ''}
                  </strong>
                </TableCell>
              </TableRow>
            </TableBody>
          </Table>

          {/* 6. SERVICE DESCRIPTION TABLE */}
          <Table size="small" sx={{ border: '1px solid #94A3B8', borderCollapse: 'collapse' }}>
            <TableHead>
              <TableRow
                sx={{
                  '& th': {
                    bgcolor: '#E2E8F0',
                    color: '#0F172A',
                    fontWeight: 800,
                    fontSize: '0.7rem',
                    border: '1px solid #94A3B8',
                    py: 0.7,
                    px: 0.85,
                  },
                }}
              >
                <TableCell align="center" sx={{ width: 34 }}>#</TableCell>
                <TableCell>SERVICE DESCRIPTION</TableCell>
                <TableCell align="center" sx={{ width: 70 }}>DAYS</TableCell>
                <TableCell align="right" sx={{ width: 92 }}>RATE (₹)</TableCell>
                <TableCell align="right" sx={{ width: 105 }}>AMOUNT (₹)</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {items.map((item, idx) => (
                <TableRow
                  key={item.id}
                  sx={{
                    '& td': {
                      border: '1px solid #CBD5E1',
                      fontSize: '0.74rem',
                      py: 0.85,
                      px: 0.85,
                      verticalAlign: 'top',
                    },
                  }}
                >
                  <TableCell align="center">{idx + 1}</TableCell>
                  <TableCell sx={{ overflowWrap: 'anywhere' }}>
                    <strong>{item.itemName || 'Tour Service'}</strong>
                    {item.description && (
                      <Typography variant="caption" display="block" sx={{ color: '#475569', fontSize: '0.67rem', mt: 0.2 }}>
                        {item.description}
                      </Typography>
                    )}
                  </TableCell>
                  <TableCell align="center">{fmtNum(item.quantity)}</TableCell>
                  <TableCell align="right">{fmtNum(item.unitPrice)}</TableCell>
                  <TableCell align="right" sx={{ fontWeight: 700 }}>{fmtNum(Number(item.lineTotal).toFixed(2))}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>

          {/* 7. GST CALCULATION SECTION */}
          <Table size="small" sx={{ border: '1px solid #94A3B8', borderTop: 'none', mb: 1, borderCollapse: 'collapse' }}>
            <TableBody>
              {hasInclusive && (
                <TableRow>
                  <TableCell sx={{ fontSize: '0.72rem', py: 0.4, px: 1, borderBottom: '1px solid #E2E8F0', color: '#334155' }}>
                    Package Charge (GST inclusive):
                  </TableCell>
                  <TableCell align="right" sx={{ fontSize: '0.72rem', py: 0.4, px: 1, borderBottom: '1px solid #E2E8F0', fontWeight: 600 }}>
                    {formatCurrency(breakdown.subtotalAmount, currencyCode)}
                  </TableCell>
                </TableRow>
              )}
              <TableRow>
                <TableCell sx={{ fontSize: '0.72rem', py: 0.4, px: 1, borderBottom: '1px solid #E2E8F0', color: '#334155' }}>
                  Taxable Value (Before GST):
                </TableCell>
                <TableCell align="right" sx={{ fontSize: '0.72rem', py: 0.4, px: 1, borderBottom: '1px solid #E2E8F0', fontWeight: 600 }}>
                  {formatCurrency(breakdown.taxableAmount, currencyCode)}
                </TableCell>
              </TableRow>
              {cgstNum > 0 && (
                <TableRow>
                  <TableCell sx={{ fontSize: '0.72rem', py: 0.4, px: 1, borderBottom: '1px solid #E2E8F0', color: '#334155' }}>
                    Central GST (CGST{uniformGstRate ? ` @ ${uniformGstRate / 2}%` : ''}):
                  </TableCell>
                  <TableCell align="right" sx={{ fontSize: '0.72rem', py: 0.4, px: 1, borderBottom: '1px solid #E2E8F0', fontWeight: 600 }}>
                    {formatCurrency(breakdown.cgstAmount, currencyCode)}
                  </TableCell>
                </TableRow>
              )}
              {sgstNum > 0 && (
                <TableRow>
                  <TableCell sx={{ fontSize: '0.72rem', py: 0.4, px: 1, borderBottom: '1px solid #E2E8F0', color: '#334155' }}>
                    State GST (SGST{uniformGstRate ? ` @ ${uniformGstRate / 2}%` : ''}):
                  </TableCell>
                  <TableCell align="right" sx={{ fontSize: '0.72rem', py: 0.4, px: 1, borderBottom: '1px solid #E2E8F0', fontWeight: 600 }}>
                    {formatCurrency(breakdown.sgstAmount, currencyCode)}
                  </TableCell>
                </TableRow>
              )}
              {utgstNum > 0 && (
                <TableRow>
                  <TableCell sx={{ fontSize: '0.72rem', py: 0.4, px: 1, borderBottom: '1px solid #E2E8F0', color: '#334155' }}>
                    UTGST{uniformGstRate ? ` @ ${uniformGstRate / 2}%` : ''}:
                  </TableCell>
                  <TableCell align="right" sx={{ fontSize: '0.72rem', py: 0.4, px: 1, borderBottom: '1px solid #E2E8F0', fontWeight: 600 }}>
                    {formatCurrency(breakdown.utgstAmount, currencyCode)}
                  </TableCell>
                </TableRow>
              )}
              {igstNum > 0 && (
                <TableRow>
                  <TableCell sx={{ fontSize: '0.72rem', py: 0.4, px: 1, borderBottom: '1px solid #E2E8F0', color: '#334155' }}>
                    Integrated GST (IGST{uniformGstRate ? ` @ ${uniformGstRate}%` : ''}):
                  </TableCell>
                  <TableCell align="right" sx={{ fontSize: '0.72rem', py: 0.4, px: 1, borderBottom: '1px solid #E2E8F0', fontWeight: 600 }}>
                    {formatCurrency(breakdown.igstAmount, currencyCode)}
                  </TableCell>
                </TableRow>
              )}
              <TableRow>
                <TableCell sx={{ fontSize: '0.72rem', py: 0.4, px: 1, borderBottom: '1px solid #E2E8F0', fontWeight: 700 }}>
                  Total Tax ({taxGroupLabel}{uniformGstRate ? ` @ ${uniformGstRate}%` : ''}):
                </TableCell>
                <TableCell align="right" sx={{ fontSize: '0.72rem', py: 0.4, px: 1, borderBottom: '1px solid #E2E8F0', fontWeight: 700 }}>
                  {formatCurrency(breakdown.totalTaxAmount, currencyCode)}
                </TableCell>
              </TableRow>
              <TableRow sx={{ bgcolor: '#FFF5F5' }}>
                <TableCell sx={{ fontSize: '0.9rem', py: 0.65, px: 1, borderTop: '1.5px solid #475569', borderBottom: 'none', fontWeight: 800, color: '#0F172A' }}>
                  Grand Total ({currencyCode}):
                </TableCell>
                <TableCell align="right" sx={{ fontSize: '0.95rem', py: 0.65, px: 1, borderTop: '1.5px solid #475569', borderBottom: 'none', fontWeight: 800, color: '#DC2626' }}>
                  {formatCurrency(breakdown.grandTotal, currencyCode)}
                </TableCell>
              </TableRow>
            </TableBody>
          </Table>

          {/* 8. AMOUNT IN WORDS */}
          <Box sx={{ border: '1px solid #94A3B8', bgcolor: '#EDF2F7', px: 1, py: 0.65, mb: 1.25, fontSize: '0.72rem' }}>
            <strong>Amount in words:</strong> {amountWords}
          </Box>

          {/* 9. BANK DETAILS & AUTHORIZED SIGNATURE */}
          <Box sx={{ display: 'flex', gap: 1.25, mb: 1.25, alignItems: 'stretch' }}>
            <Box sx={{ flex: 1.65, border: '1px solid #94A3B8' }}>
              <Box sx={{ bgcolor: '#E2E8F0', borderBottom: '1px solid #94A3B8', px: 1, py: 0.5, fontSize: '0.72rem', fontWeight: 800 }}>
                Booked, Billed And Payable Through :
              </Box>
              <Box sx={{ px: 1, py: 0.75, fontSize: '0.68rem', lineHeight: 1.45, color: '#1E293B', overflowWrap: 'anywhere' }}>
                <Box><strong>{company.registeredName || company.companyName}</strong></Box>
                <Box>(Vedagna Holidays &amp; Tours)</Box>
                <Box>{company.address}</Box>
                <Box>
                  Bank: <strong>{company.bankDetails.bankName}</strong> | A/C No: <strong>{company.bankDetails.accountNumberMasked}</strong> | IFSC: <strong>{company.bankDetails.ifsc}</strong>
                  {company.bankDetails.branch ? ` | Branch: ${company.bankDetails.branch}` : ''}
                </Box>
                <Box>
                  {company.upiId ? <>UPI VPA: <strong>{company.upiId}</strong> | </> : null}
                  Email: <strong>{company.email}</strong> | 24x7 Helpline: <strong>{company.phone}</strong>
                </Box>
              </Box>
            </Box>
            <Box
              sx={{
                flex: 1,
                border: '1px solid #94A3B8',
                p: 0.85,
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                textAlign: 'center',
              }}
            >
              <Typography sx={{ fontSize: '0.68rem', fontWeight: 700, color: '#334155' }}>
                Authorized Signature
              </Typography>
              <Box sx={{ height: 42, display: 'flex', alignItems: 'center', justifyContent: 'center', my: 0.5 }}>
                {company.signatureDataUrl && (
                  <Box component="img" src={company.signatureDataUrl} alt="Authorized Signature" sx={{ maxHeight: 40, maxWidth: '100%', objectFit: 'contain' }} />
                )}
              </Box>
              <Box sx={{ borderTop: '1px dashed #94A3B8', pt: 0.4, fontSize: '0.68rem' }}>
                <Box><strong>For {(company.registeredName || company.companyName).replace('Private Limited', 'Pvt Ltd')}</strong></Box>
                <Box sx={{ color: '#475569' }}>{company.signatoryName || 'Authorized Signatory'}</Box>
              </Box>
            </Box>
          </Box>

          {/* 10. TERMS & CONDITIONS */}
          <Box component="ul" sx={{ listStyle: 'none', m: 0, p: 0, mb: 1.5, fontSize: '0.64rem', lineHeight: 1.4, color: '#334155' }}>
            {termsList.map((line, idx) => (
              <Box component="li" key={idx} sx={{ mb: 0.35 }}>
                <Box component="span" sx={{ color: idx === 0 ? '#DC2626' : '#475569', mr: 0.5 }}>
                  ●
                </Box>
                {line}
              </Box>
            ))}
          </Box>

          {/* 11. FOOTER */}
          <Box
            sx={{
              borderTop: '1px solid #CBD5E1',
              pt: 0.65,
              display: 'flex',
              justifyContent: 'space-between',
              fontSize: '0.63rem',
              color: '#475569',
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
