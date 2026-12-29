import React from 'react';
import { Box, Paper, Typography } from '@mui/material';
import type { Customer } from '@/types';

const DEFAULT_CANCELLATION =
  'This booking is Non-Refundable and cannot be amended or modified. Failure to arrive at your hotel or property will be treated as a No-Show and will incur a charge of 100% of the booking value (Hotel policy).';

const DEFAULT_NOTES = [
  'IMPORTANT: At check-in, you must present a valid photo ID with your address confirming the same name as the lead guest on the booking. For bookings paid with a credit card, you may also need to present the card used to make the payment. Failure to do so may result in the hotel requesting additional payment or your reservation not being honored.',
  'All rooms are guaranteed on the day of arrival. In the case of a no-show, your room(s) will be released and you will be subject to the terms and conditions of the Cancellation/No-Show Policy specified at the time you made the booking as well as noted in the Confirmation Email.',
  'The total price for this booking does not include mini-bar items, telephone usage, laundry service, etc. The property will bill you directly.',
  'In cases where Breakfast is included with the room rate, please note that certain properties may charge extra for children travelling with their parents. If applicable, the property will bill you directly. Upon arrival, if you have any questions, please verify with the property.',
];

interface AgodaBookingDocumentProps {
  customer?: Customer | null;
  signatureDataUrl?: string;
  dynamicFieldValues: Record<string, unknown>;
  termsAndConditions?: string;
  zoom?: number;
}

function dvStr(dv: Record<string, unknown>, key: string, fallback = ''): string {
  const v = dv[key];
  if (v === undefined || v === null || String(v).trim() === '') return fallback;
  return String(v).trim();
}

export const AgodaBookingDocument: React.FC<AgodaBookingDocumentProps> = ({
  customer,
  signatureDataUrl,
  dynamicFieldValues: dv,
  termsAndConditions,
  zoom = 1,
}) => {
  const bookingId = dvStr(dv, 'booking_id', '—');
  const bookingRef = dvStr(dv, 'booking_reference', '');
  const client = customer?.name || dvStr(dv, 'guest_list', '—');
  const memberId = dvStr(dv, 'member_id', '—');
  const country = dvStr(dv, 'country_of_residence', 'India / India');
  const property = dvStr(dv, 'property_name', '—');
  const address = dvStr(dv, 'property_address', '—');
  const contact = dvStr(dv, 'property_contact_number', '—');
  const rooms = dvStr(dv, 'number_of_rooms', '—');
  const extraBeds = dvStr(dv, 'number_of_extra_beds', '0');
  const adults = dvStr(dv, 'number_of_adults', '—');
  const children = dvStr(dv, 'number_of_children', '0');
  const roomType = dvStr(dv, 'room_type', '—');
  const promotion = dvStr(dv, 'promotion', '');
  const arrival = dvStr(dv, 'arrival_date', '—');
  const departure = dvStr(dv, 'departure_date', '—');
  const cancellationPolicy = dvStr(dv, 'cancellation_policy', DEFAULT_CANCELLATION);
  const benefits = dvStr(dv, 'benefits_included', 'Parking, Free WiFi');
  const paymentMethod = dvStr(dv, 'payment_method', '');
  const rawCard = dvStr(dv, 'masked_card_number', '');
  const maskedCard = /^\d{12,19}$/.test(rawCard.replace(/[\s-]/g, ''))
    ? `XXXX-XXXX-XXXX-${rawCard.replace(/[\s-]/g, '').slice(-4)}`
    : rawCard;
  const bookedName = dvStr(dv, 'booked_through_name', 'Agoda Company Pte, Ltd.');
  const bookedAddr = dvStr(dv, 'booked_through_address', '36 Robinson Road, City House #20-01,\nSingapore 068877');
  const remarks = dvStr(dv, 'remarks', '');
  const guestList = dvStr(dv, 'guest_list', client);
  const specialReq = dvStr(dv, 'special_requests_note', 'All special requests are subject to availability upon arrival');

  const rawNotes = (termsAndConditions || '').trim();
  const isGeneric = !rawNotes || /^payment due within \d+ days/i.test(rawNotes);
  const notesList = isGeneric ? DEFAULT_NOTES : rawNotes.split('\n').map((l) => l.trim()).filter(Boolean);

  return (
    <Box sx={{ overflowX: 'auto', display: 'flex', justifyContent: 'center', py: 1 }}>
      <Paper
        elevation={2}
        sx={{
          width: '210mm',
          minHeight: '297mm',
          p: '8mm 10mm 10mm 10mm',
          bgcolor: '#FFFFFF',
          color: '#111111',
          transform: `scale(${zoom})`,
          transformOrigin: 'top center',
          boxSizing: 'border-box',
          fontFamily: 'Arial, Helvetica, sans-serif',
        }}
      >
        <Box sx={{ border: '2px solid #000000', bgcolor: '#FFFFFF', overflow: 'hidden' }}>
          {/* Header */}
          <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', p: '2.8mm 3.5mm 1.8mm 3.5mm' }}>
            <Box>
              <Typography sx={{ fontSize: '1.7rem', fontWeight: 400, color: '#5F5F5F', letterSpacing: '0.03em', lineHeight: 0.95, mb: 0.55 }}>
                agoda
              </Typography>
              <Box sx={{ display: 'flex', gap: '1.4mm' }}>
                {['#E52833', '#FAB800', '#02A447', '#A73D8E', '#1CA7DF'].map((c) => (
                  <Box key={c} sx={{ width: 16, height: 16, borderRadius: '50%', bgcolor: c }} />
                ))}
              </Box>
            </Box>
            <Box sx={{ textAlign: 'right' }}>
              <Typography sx={{ fontSize: '1.75rem', fontWeight: 700, lineHeight: 1.02, mb: 0.45 }}>
                <Box component="span" sx={{ color: '#000000' }}>Booking </Box>
                <Box component="span" sx={{ color: '#FF0000' }}>Confirmation</Box>
              </Typography>
              <Typography sx={{ fontSize: '0.62rem', color: '#111111' }}>
                Please present either an electronic or paper copy of your booking confirmation upon check-in.
              </Typography>
            </Box>
          </Box>

          {/* Repeated Agoda strip */}
          <Box
            sx={{
              bgcolor: '#C7C7C5',
              color: '#FFFFFF',
              fontWeight: 700,
              fontSize: '0.65rem',
              px: '4.2mm',
              py: '0.85mm',
              display: 'flex',
              justifyContent: 'space-between',
              mx: '3.5mm',
              mb: '3mm',
            }}
          >
            {Array.from({ length: 11 }).map((_, idx) => (
              <span key={idx}>agoda</span>
            ))}
          </Box>

          <Box sx={{ px: '3.5mm', pb: '4mm' }}>
            {/* Main 2-column grid */}
            <Box sx={{ display: 'flex', gap: 1.2, mb: 1.4, alignItems: 'stretch' }}>
              <Box sx={{ width: '49%', fontSize: '0.64rem', lineHeight: 1.32 }}>
                {[
                  ['Booking ID :', bookingId, false],
                  ['Booking Reference No :', bookingRef, false],
                  ['Client :', client, false],
                  ['Member ID :', memberId, false],
                  ['Country of Residence :', country, false],
                  ['Property :', property, true],
                  ['Address :', address, true],
                  ['Property Contact Number :', contact, true],
                ].map(([label, val, boxed]) => (
                  <Box key={String(label)} sx={{ display: 'flex', mb: 0.45, alignItems: 'flex-start' }}>
                    <Box sx={{ width: '39%', pr: 0.5, whiteSpace: 'nowrap', pt: boxed ? 0.35 : 0 }}>{label}</Box>
                    <Box sx={{ width: '61%', fontWeight: 700 }}>
                      {boxed ? (
                        <Box sx={{ border: '1px solid #D4D4D4', px: 0.65, py: 0.35, whiteSpace: 'pre-line', bgcolor: '#FFFFFF' }}>{val}</Box>
                      ) : (
                        val
                      )}
                    </Box>
                  </Box>
                ))}
              </Box>

              <Box sx={{ width: '51%', bgcolor: '#E6E6E6', p: '1.5mm 2mm 3mm 2mm', fontSize: '0.62rem' }}>
                {[
                  ['Number of Rooms:', rooms, false],
                  ['Number of Extra Beds :', extraBeds, false],
                  ['Number of Adults :', adults, false],
                  ['Number of Children :', children, false],
                  ['Room Type :', roomType, false],
                  ['Promotion :', promotion, true],
                ].map(([label, val, isPromo]) => (
                  <Box key={String(label)} sx={{ display: 'flex', alignItems: 'center', mb: 0.45 }}>
                    <Box sx={{ width: '33.5%', pr: 0.6, whiteSpace: 'nowrap' }}>{label}</Box>
                    <Box
                      sx={{
                        width: '66.5%',
                        border: '1px solid #FFFFFF',
                        bgcolor: '#E2E2E2',
                        textAlign: 'center',
                        fontWeight: 700,
                        py: isPromo ? 0.1 : 0.4,
                        minHeight: isPromo ? 16 : 22,
                      }}
                    >
                      {val}
                    </Box>
                  </Box>
                ))}
                <Typography sx={{ fontSize: '0.63rem', mt: 0.8 }}>
                  For Full Promotion details and conditions see confirmation email
                </Typography>
              </Box>
            </Box>

            {/* Cancellation Policy */}
            <Box sx={{ bgcolor: '#E5E5E5', p: '2mm 2.5mm', fontSize: '0.65rem', lineHeight: 1.38, mb: 0.9 }}>
              Cancellation Policy: {cancellationPolicy}
            </Box>

            {/* Benefits */}
            <Box sx={{ bgcolor: '#D9D9D9', p: '1.6mm 2.5mm', fontSize: '0.66rem', mb: 1.2 }}>
              Benefits Included {benefits}
            </Box>

            {/* Grey-bordered Arrival + Payment + Booked Through + Signature panel */}
            <Box sx={{ border: '1px solid #BDBDBD', p: '2.5mm 3mm', mb: 1.5, bgcolor: '#FFFFFF' }}>
              {/* Arrival / Departure */}
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1.0, fontSize: '0.66rem' }}>
                <Box sx={{ width: '11%' }}>Arrival :</Box>
                <Box sx={{ width: '34%', bgcolor: '#E5E5E5', py: 0.55, textAlign: 'center', fontWeight: 700 }}>{arrival}</Box>
                <Box sx={{ width: '11%', ml: 1.2 }}>Departure :</Box>
                <Box sx={{ width: '34%', bgcolor: '#E5E5E5', py: 0.55, textAlign: 'center', fontWeight: 700 }}>{departure}</Box>
              </Box>

              {/* Payment + Booked Through + Signature */}
              <Box sx={{ display: 'flex', gap: 1.6, alignItems: 'flex-end' }}>
                <Box sx={{ width: '72%' }}>
                  <Box sx={{ display: 'flex', gap: 1.6, mb: 0.9 }}>
                    <Box sx={{ bgcolor: '#E5E5E5', color: '#6B7280', fontSize: '0.63rem', px: 0.9, py: 0.4, width: '42%' }}>
                      Payment Method : {paymentMethod}
                    </Box>
                    <Box sx={{ bgcolor: '#E5E5E5', color: '#6B7280', fontSize: '0.63rem', px: 0.9, py: 0.4, width: '52%' }}>
                      Card No : {maskedCard}
                    </Box>
                  </Box>
                  <Typography sx={{ fontSize: '0.66rem', fontWeight: 700, mb: 0.45 }}>
                    Booked And Payable Through :
                  </Typography>
                  <Box sx={{ bgcolor: '#D9D9D9', p: '2mm 2.8mm', fontSize: '0.65rem', lineHeight: 1.45, whiteSpace: 'pre-line' }}>
                    {bookedName}
                    {'\n'}
                    {bookedAddr}
                  </Box>
                </Box>
                <Box
                  sx={{
                    width: '28%',
                    border: '1px solid #D4D4D4',
                    p: 1,
                    minHeight: 108,
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    textAlign: 'center',
                  }}
                >
                  <Box sx={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', width: '100%' }}>
                    {signatureDataUrl ? (
                      <Box
                        component="img"
                        src={signatureDataUrl}
                        alt="Authorized Signature"
                        sx={{ maxHeight: 74, maxWidth: '100%', objectFit: 'contain', display: 'block' }}
                      />
                    ) : null}
                  </Box>
                  <Typography sx={{ fontSize: '0.6rem' }}>Authorized Stamp &amp; Signature</Typography>
                </Box>
              </Box>
            </Box>

            {/* Remarks */}
            <Box sx={{ fontSize: '0.66rem', lineHeight: 1.42, mb: 1.4 }}>
              <Box sx={{ fontWeight: 700 }}>Remarks :</Box>
              {remarks && <Box>{remarks}</Box>}
              <Box>Guest List: {guestList}</Box>
              <Box sx={{ fontWeight: 700 }}>{specialReq}</Box>
            </Box>

            {/* Notes */}
            <Box sx={{ border: '1px solid #999999', p: '2.5mm 3mm' }}>
              <Typography sx={{ fontSize: '0.68rem', mb: 0.5 }}>Notes</Typography>
              <Box component="ul" sx={{ listStyle: 'none', m: 0, p: 0, fontSize: '0.62rem', lineHeight: 1.44 }}>
                {notesList.map((line, idx) => {
                  const isImp = idx === 0 && /^IMPORTANT:/i.test(line);
                  return (
                    <Box component="li" key={idx} sx={{ display: 'flex', gap: 0.6, mb: 0.45 }}>
                      <span>•</span>
                      <span>
                        {isImp ? (
                          <>
                            <Box component="span" sx={{ color: '#E12D2D', fontWeight: 700 }}>IMPORTANT:</Box>
                            {line.replace(/^IMPORTANT:/i, '')}
                          </>
                        ) : (
                          line
                        )}
                      </span>
                    </Box>
                  );
                })}
              </Box>
            </Box>
          </Box>
        </Box>
      </Paper>
    </Box>
  );
};
