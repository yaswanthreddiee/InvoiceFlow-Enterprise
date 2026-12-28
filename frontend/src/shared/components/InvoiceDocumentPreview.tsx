import React from 'react';
import {
  Box,
  Divider,
  Grid2 as Grid,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material';
import { QRCodeSVG } from 'qrcode.react';
import { INDIAN_STATES } from '@/constants';
import { InvoiceHeader, formatCompanyAddressLine } from './InvoiceHeader';
import { AndamanInvoiceDocument } from './AndamanInvoiceDocument';
import { AgodaBookingDocument } from './AgodaBookingDocument';
import type {
  CompanyProfile,
  Customer,
  GstCalculationBreakdown,
  InvoiceLineItem,
  InvoicePaymentStatus,
  InvoiceTemplate,
  PdfLayoutBlock,
  RepeaterColumnConfig,
} from '@/types';
import { formatCurrency, formatDate } from '@/utils/formatters';

interface InvoiceDocumentPreviewProps {
  template: InvoiceTemplate;
  company: CompanyProfile;
  customer?: Customer | null;
  customerAddress?: string;
  customerPhone?: string;
  customerEmail?: string;
  invoiceNumber: string | null;
  invoiceDate: string;
  dueDate: string;
  placeOfSupplyCode: string;
  currencyCode: string;
  isReverseCharge: boolean;
  dynamicFieldValues: Record<string, unknown>;
  items: InvoiceLineItem[];
  breakdown: GstCalculationBreakdown;
  paymentStatus?: InvoicePaymentStatus;
  paidAmount?: number;
  outstandingAmount?: number;
  latestPaymentMethod?: string;
  notes?: string;
  termsAndConditions?: string;
  zoom?: number;
}

function formatDynamicDisplayValue(val: unknown, fieldType?: string): string {
  if (val === undefined || val === null || val === '') return '—';
  if (typeof val === 'boolean') return val ? 'Yes' : 'No';
  if (fieldType === 'date' && typeof val === 'string') return formatDate(val);
  return String(val);
}

export const InvoiceDocumentPreview: React.FC<InvoiceDocumentPreviewProps> = ({
  template,
  company,
  customer,
  customerAddress,
  customerPhone,
  customerEmail,
  invoiceNumber,
  invoiceDate,
  dueDate,
  placeOfSupplyCode,
  currencyCode,
  isReverseCharge,
  dynamicFieldValues,
  items,
  breakdown,
  paymentStatus = 'UNPAID',
  paidAmount = 0,
  outstandingAmount,
  latestPaymentMethod,
  notes,
  termsAndConditions,
  zoom = 1,
}) => {
  if (template.code === 'AGODA_HOTEL_BOOKING_V1') {
    return (
      <AgodaBookingDocument
        customer={customer}
        signatureDataUrl={company.signatureDataUrl}
        dynamicFieldValues={dynamicFieldValues}
        termsAndConditions={termsAndConditions}
        zoom={zoom}
      />
    );
  }

  if (template.code === 'VEDAGNA_ANDAMAN_TOUR_GST_V1') {
    return (
      <AndamanInvoiceDocument
        company={company}
        customer={customer}
        customerAddress={customerAddress}
        customerPhone={customerPhone}
        customerEmail={customerEmail}
        invoiceNumber={invoiceNumber}
        invoiceDate={invoiceDate}
        placeOfSupplyCode={placeOfSupplyCode}
        currencyCode={currencyCode}
        dynamicFieldValues={dynamicFieldValues}
        items={items}
        breakdown={breakdown}
        paymentStatus={paymentStatus}
        latestPaymentMethod={latestPaymentMethod}
        termsAndConditions={termsAndConditions}
        zoom={zoom}
      />
    );
  }

  const orderedBlocks = [...template.pdfBlocks]
    .filter((b) => b.visible)
    .sort((a, b) => a.order - b.order);

  const getBlock = (type: string): PdfLayoutBlock | undefined =>
    orderedBlocks.find((b) => b.type === type);
  const hasBlock = (type: string) => Boolean(getBlock(type));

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

  const accent = template.accentColor || company.invoiceDefaults.accentColor || '#155EEF';
  const posState = INDIAN_STATES.find((s) => s.code === placeOfSupplyCode);
  const posLabel = posState ? `${posState.name} (${posState.code})` : placeOfSupplyCode;

  const isHeaderMeta = metadataBlock?.zone === 'HEADER';
  const isMutedCustomer = customerBlock?.styleVariant === 'PANEL_MUTED';
  const isMutedTable = tableBlock?.styleVariant === 'PANEL_MUTED';
  const isAccentPayment = paymentBlock?.styleVariant === 'PANEL_ACCENT';
  const isMutedSummary = taxSummaryBlock?.styleVariant === 'PANEL_MUTED';

  const companyName = company.registeredName || company.companyName;
  const displaySacCode =
    company.invoiceDefaults.defaultSacCode ||
    items.find((i) => i.hsnSac?.trim())?.hsnSac ||
    '';

  const resolvedCustomerName = customer?.name || 'Select Customer';
  const resolvedCustomerAddress = customer
    ? formatCompanyAddressLine(customer.billingAddress, customer.stateName, customer.pinCode)
    : formatCompanyAddressLine(customerAddress);
  const resolvedCustomerPhone = customerPhone || customer?.mobileNumber || '';
  const resolvedCustomerEmail = customerEmail || customer?.email || '';
  const resolvedCustomerGstin = String(dynamicFieldValues.buyer_gstin || customer?.gstin || '');

  const upiUri = company.upiId
    ? `upi://pay?pa=${encodeURIComponent(company.upiId)}&pn=${encodeURIComponent(company.companyName)}&am=${breakdown.grandTotal}&cu=${currencyCode}&tn=${encodeURIComponent(invoiceNumber || 'DRAFT')}`
    : '';

  // Fields claimed by any visible DYNAMIC_PANEL so they are not duplicated below
  const panelFieldKeySet = new Set<string>();
  for (const p of dynamicPanels) {
    for (const k of p.mappedFieldKeys ?? []) panelFieldKeySet.add(k);
  }
  if (template.code === 'AGODA_HOTEL_BOOKING_V1') {
    return (
      <AgodaBookingDocument
        customer={customer}
        signatureDataUrl={company.signatureDataUrl}
        dynamicFieldValues={dynamicFieldValues}
        termsAndConditions={termsAndConditions}
        zoom={zoom}
      />
    );
  }

  if (template.code === 'VEDAGNA_ANDAMAN_TOUR_GST_V1') {
    panelFieldKeySet.add('payment_channel');
    panelFieldKeySet.add('settlement_bank_account');
    panelFieldKeySet.add('transaction_references');
  }

  const pdfExtraFields = template.fields.filter(
    (f) =>
      f.includeInPdf &&
      !panelFieldKeySet.has(f.fieldKey) &&
      f.fieldType !== 'repeater' &&
      f.fieldType !== 'hidden' &&
      dynamicFieldValues[f.fieldKey] !== undefined &&
      dynamicFieldValues[f.fieldKey] !== '' &&
      dynamicFieldValues[f.fieldKey] !== false
  );

  const isTourOperator = template.code === 'TOUR_OPERATOR_GST_V1';
  const isAndamanTour = template.code === 'VEDAGNA_ANDAMAN_TOUR_GST_V1';
  const hasInclusiveItems = items.some((i) => Boolean(i.isTaxInclusive));
  const andamanAmountWords =
    isAndamanTour && hasInclusiveItems && breakdown.amountInWords && !breakdown.amountInWords.toLowerCase().includes('gst included')
      ? `${breakdown.amountInWords} (GST included).`
      : breakdown.amountInWords;
  const andamanTxnRefs = String(dynamicFieldValues.transaction_references || '')
    .split(/[\n,]+/)
    .map((r) => r.trim())
    .filter(Boolean);
  const andamanPaymentChannel =
    latestPaymentMethod ||
    (dynamicFieldValues.payment_channel ? String(dynamicFieldValues.payment_channel) : '');
  const andamanSettlementBank = dynamicFieldValues.settlement_bank_account
    ? String(dynamicFieldValues.settlement_bank_account)
    : '';
  // Determine PDF columns from template repeater configuration
  const repeaterField = template.fields.find((f) => f.fieldType === 'repeater');
  const configuredPdfCols: RepeaterColumnConfig[] | null =
    repeaterField?.repeaterColumns?.some((c) => c.showInPdf !== undefined)
      ? repeaterField.repeaterColumns.filter(
          (c) =>
            c.showInPdf !== false &&
            c.key !== 'productId' &&
            ((!isTourOperator && !isAndamanTour) || c.key !== 'discountValue')
        )
      : null;

  const uniformGstRate = (() => {
    const rates = Array.from(new Set(items.filter((i) => i.gstRate > 0).map((i) => i.gstRate)));
    return rates.length === 1 ? rates[0] : null;
  })();

  const reconChannel =
    latestPaymentMethod ||
    (dynamicFieldValues.reconciliation_channel ? String(dynamicFieldValues.reconciliation_channel) : '');

  const resolvedOutstanding =
    outstandingAmount !== undefined
      ? outstandingAmount
      : Math.max(0, Number(breakdown.grandTotal) - paidAmount);

  const renderTableCell = (col: RepeaterColumnConfig, item: InvoiceLineItem) => {
    switch (col.key) {
      case 'itemName':
        return (
          <Box>
            <Typography variant="caption" fontWeight={700} display="block" sx={{ color: '#0F172A' }}>
              {item.itemName || 'Service Item'}
            </Typography>
            {item.description && (
              <Typography variant="caption" sx={{ color: '#64748B', fontSize: '0.7rem', display: 'block' }}>
                {item.description}
              </Typography>
            )}
          </Box>
        );
      case 'hsnSac':
        return item.hsnSac || '—';
      case 'quantity':
        return `${item.quantity} ${item.unit}`;
      case 'unit':
        return item.unit;
      case 'unitPrice':
        return formatCurrency(item.unitPrice, currencyCode);
      case 'discountValue':
        return formatCurrency(item.discountAmount, currencyCode);
      case 'gstRate':
        return `${item.gstRate}%`;
      case 'taxableAmount':
        return <Typography variant="caption" fontWeight={600}>{formatCurrency(item.taxableAmount, currencyCode)}</Typography>;
      case 'lineTotal':
        return <Typography variant="caption" fontWeight={700}>{formatCurrency(item.lineTotal, currencyCode)}</Typography>;
      default:
        return String(item.customColumns?.[col.key] ?? '—');
    }
  };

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
          width: template.paperSize === 'A5' ? '148mm' : '210mm',
          minHeight: template.paperSize === 'A5' ? '210mm' : '297mm',
          p: { xs: 2.5, sm: 4 },
          bgcolor: '#FFFFFF',
          color: '#0F172A',
          transform: `scale(${zoom})`,
          transformOrigin: 'top center',
          border: '1px solid #E2E8F0',
          boxSizing: 'border-box',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          '@media print': {
            transform: 'none',
            boxShadow: 'none',
            border: 'none',
            width: '100%',
            p: 2,
          },
        }}
      >
        <Box>
          {/* SECTION A & B: DYNAMIC REUSABLE INVOICE HEADER */}
          <InvoiceHeader
            company={company}
            accent={accent}
            sacCode={displaySacCode}
            invoiceNumber={invoiceNumber}
            invoiceDate={invoiceDate}
            placeOfSupplyLabel={posLabel}
            isReverseCharge={isReverseCharge}
            showLogo={hasBlock('COMPANY_LOGO')}
            showCompanyDetails={hasBlock('COMPANY_DETAILS')}
            showTitle={hasBlock('INVOICE_TITLE')}
            showHeaderMeta={isHeaderMeta}
            titleBlock={titleBlock}
          />

          {/* SECTION C & D: CUSTOMER & DYNAMIC PANELS (e.g. Booking & Itinerary Summary) */}
          {(hasBlock('CUSTOMER_DETAILS') || (!isHeaderMeta && hasBlock('INVOICE_METADATA')) || dynamicPanels.length > 0) && (
            <Box
              sx={
                isMutedCustomer || dynamicPanels.some((p) => p.styleVariant === 'PANEL_MUTED')
                  ? {
                      my: 2,
                      p: 2,
                      bgcolor: '#F8FAFC',
                      border: '1px solid #E2E8F0',
                      borderRadius: 2.5,
                    }
                  : { py: 2 }
              }
            >
              <Grid container spacing={2}>
                {hasBlock('CUSTOMER_DETAILS') && (
                  <Grid
                    size={{ xs: 12, sm: dynamicPanels.length > 0 || !isHeaderMeta ? 6 : 12 }}
                    sx={
                      dynamicPanels.length > 0 && isMutedCustomer
                        ? { borderRight: { sm: '1px solid #E2E8F0' }, pr: { sm: 2 } }
                        : undefined
                    }
                  >
                    <Typography
                      variant="caption"
                      fontWeight={700}
                      sx={{ color: isMutedCustomer ? '#64748B' : accent, textTransform: 'uppercase', letterSpacing: '0.04em' }}
                      display="block"
                      mb={0.5}
                    >
                      {customerBlock?.customText || 'Billed To (Client / Customer):'}
                    </Typography>
                    <Typography variant="subtitle2" fontWeight={800} sx={{ color: '#0F172A', mb: 0.25 }}>
                      {resolvedCustomerName}
                    </Typography>
                    {resolvedCustomerAddress && (
                      <Typography variant="caption" display="block" sx={{ color: '#475569' }}>
                        {resolvedCustomerAddress}
                      </Typography>
                    )}
                    {resolvedCustomerPhone && (
                      <Typography variant="caption" display="block" sx={{ color: '#475569', mt: 0.25 }}>
                        Phone: {resolvedCustomerPhone}
                      </Typography>
                    )}
                    {resolvedCustomerEmail && (
                      <Typography variant="caption" display="block" sx={{ color: '#475569' }}>
                        Email: {resolvedCustomerEmail}
                      </Typography>
                    )}
                    {Boolean(resolvedCustomerGstin) && (
                      <Typography variant="caption" display="block" fontWeight={600} sx={{ color: accent, mt: 0.25 }}>
                        GSTIN: {resolvedCustomerGstin}
                      </Typography>
                    )}
                    {Boolean(dynamicFieldValues.shipping_address) && (
                      <Typography variant="caption" display="block" sx={{ mt: 0.5, color: '#334155' }}>
                        <strong>Ship To:</strong> {String(dynamicFieldValues.shipping_address)}
                      </Typography>
                    )}
                  </Grid>
                )}

                  {dynamicPanels.map((panel) => {
                  const mappedFields = (panel.mappedFieldKeys ?? [])
                    .map((k) => template.fields.find((f) => f.fieldKey === k))
                    .filter((f): f is NonNullable<typeof f> => Boolean(f));
                  const isFullWidthPanel = isAndamanTour && panel.widthPercent === 100;
                  const visibleMapped = mappedFields.filter((field) => {
                    const raw = dynamicFieldValues[field.fieldKey];
                    return raw !== undefined && raw !== null && raw !== '';
                  });
                  if (isAndamanTour && visibleMapped.length === 0) return null;
                  return (
                    <Grid
                      key={panel.id}
                      size={{ xs: 12, sm: isFullWidthPanel ? 12 : hasBlock('CUSTOMER_DETAILS') ? 6 : 12 }}
                    >
                      <Typography
                        variant="caption"
                        fontWeight={700}
                        sx={{ color: '#64748B', textTransform: 'uppercase', letterSpacing: '0.04em' }}
                        display="block"
                        mb={0.5}
                      >
                        {panel.customText || panel.label}
                      </Typography>
                      <Stack spacing={0.35}>
                        {visibleMapped.map((field, idx) => {
                          const raw = dynamicFieldValues[field.fieldKey];
                          const formatted = formatDynamicDisplayValue(raw, field.fieldType);
                          if (field.fieldType === 'textarea') {
                            return (
                              <Typography
                                key={field.id}
                                variant="caption"
                                sx={{ color: '#334155', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}
                              >
                                {field.label}: <strong>{formatted}</strong>
                              </Typography>
                            );
                          }
                          if (idx === 0 && field.fieldType === 'text' && !isAndamanTour) {
                            return (
                              <Typography key={field.id} variant="subtitle2" fontWeight={800} sx={{ color: '#0F172A' }}>
                                {formatted}
                              </Typography>
                            );
                          }
                          return (
                            <Typography key={field.id} variant="caption" sx={{ color: '#334155' }}>
                              {field.label}: <strong>{formatted}</strong>
                            </Typography>
                          );
                        })}
                      </Stack>
                    </Grid>
                  );
                })}

                {!isHeaderMeta && hasBlock('INVOICE_METADATA') && (
                  <Grid size={{ xs: 12, sm: dynamicPanels.length > 0 ? 12 : 6 }} sx={{ textAlign: { xs: 'left', sm: 'right' } }}>
                    <Stack spacing={0.4}>
                      <Typography variant="caption">
                        <strong>Invoice No:</strong> {invoiceNumber || 'DRAFT (Pending Finalization)'}
                      </Typography>
                      <Typography variant="caption">
                        <strong>Invoice Date:</strong> {formatDate(invoiceDate)}
                      </Typography>
                      <Typography variant="caption">
                        <strong>Due Date:</strong> {formatDate(dueDate)}
                      </Typography>
                      <Typography variant="caption">
                        <strong>Place of Supply:</strong> {posLabel}
                      </Typography>
                      {isReverseCharge && (
                        <Typography variant="caption" fontWeight={700} color="error">
                          Reverse Charge: YES
                        </Typography>
                      )}
                    </Stack>
                  </Grid>
                )}
              </Grid>
            </Box>
          )}

          {/* REMAINING DYNAMIC EXTRA FIELDS MAPPED TO PDF */}
          {pdfExtraFields.length > 0 && (
            <Box sx={{ mb: 2, p: 1.25, bgcolor: '#F8FAFC', borderRadius: 1.5, border: '1px solid #E2E8F0' }}>
              <Grid container spacing={1}>
                {pdfExtraFields.map((f) => (
                  <Grid key={f.id} size={{ xs: 6 }}>
                    <Typography variant="caption" sx={{ color: '#334155' }}>
                      <strong>{f.label}:</strong> {formatDynamicDisplayValue(dynamicFieldValues[f.fieldKey], f.fieldType)}
                    </Typography>
                  </Grid>
                ))}
              </Grid>
            </Box>
          )}

          {/* SECTION E: REPEATABLE LINE ITEMS / SERVICE TABLE */}
          {hasBlock('PRODUCT_TABLE') && (
            <Box
              sx={
                isMutedTable
                  ? { mb: 2.5, border: '1px solid #E2E8F0', borderRadius: 2.5, overflow: 'hidden' }
                  : { mb: 2.5 }
              }
            >
              <Table
                size="small"
                sx={!isMutedTable ? { border: '1px solid #CBD5E1' } : undefined}
              >
                <TableHead>
                  <TableRow
                    sx={
                      isMutedTable
                        ? {
                            '& th': {
                              bgcolor: '#F8FAFC',
                              color: '#475569',
                              fontWeight: 700,
                              fontSize: '0.7rem',
                              textTransform: 'uppercase',
                              letterSpacing: '0.04em',
                              py: 1.25,
                              borderBottom: '1px solid #E2E8F0',
                            },
                          }
                        : {
                            '& th': { bgcolor: accent, color: '#fff', fontWeight: 700, fontSize: '0.75rem', py: 1 },
                          }
                    }
                  >
                    <TableCell sx={{ width: 40 }}>#</TableCell>
                    {configuredPdfCols ? (
                      configuredPdfCols.map((col) => (
                        <TableCell
                          key={col.key}
                          align={['quantity', 'unitPrice', 'discountValue', 'gstRate', 'taxableAmount', 'lineTotal'].includes(col.key) ? 'right' : 'left'}
                        >
                          {col.key === 'taxableAmount' ? `${col.label} (${currencyCode === 'INR' ? '₹' : currencyCode})` : col.label}
                        </TableCell>
                      ))
                    ) : (
                      <>
                        <TableCell>Item & Description</TableCell>
                        <TableCell>HSN/SAC</TableCell>
                        <TableCell align="right">Qty</TableCell>
                        <TableCell align="right">Rate</TableCell>
                        {!isTourOperator && <TableCell align="right">Disc</TableCell>}
                        {template.supportsGst && <TableCell align="right">GST %</TableCell>}
                        <TableCell align="right">Taxable</TableCell>
                        <TableCell align="right">Total</TableCell>
                      </>
                    )}
                  </TableRow>
                </TableHead>
                <TableBody>
                  {items.map((item, idx) => (
                    <TableRow
                      key={item.id}
                      sx={{
                        breakInside: 'avoid',
                        '& td': { fontSize: '0.76rem', color: '#0F172A', borderColor: '#E2E8F0', py: 1.25 },
                      }}
                    >
                      <TableCell>{idx + 1}</TableCell>
                      {configuredPdfCols ? (
                        configuredPdfCols.map((col) => (
                          <TableCell
                            key={col.key}
                            align={['quantity', 'unitPrice', 'discountValue', 'gstRate', 'taxableAmount', 'lineTotal'].includes(col.key) ? 'right' : 'left'}
                          >
                            {renderTableCell(col, item)}
                          </TableCell>
                        ))
                      ) : (
                        <>
                          <TableCell>
                            <Typography variant="caption" fontWeight={600} display="block">
                              {item.itemName || 'Item'}
                            </Typography>
                            {item.description && (
                              <Typography variant="caption" sx={{ color: '#64748B', fontSize: '0.7rem' }}>
                                {item.description}
                              </Typography>
                            )}
                          </TableCell>
                          <TableCell>{item.hsnSac}</TableCell>
                          <TableCell align="right">
                            {item.quantity} {item.unit}
                          </TableCell>
                          <TableCell align="right">{formatCurrency(item.unitPrice, currencyCode)}</TableCell>
                          {!isTourOperator && (
                            <TableCell align="right">{formatCurrency(item.discountAmount, currencyCode)}</TableCell>
                          )}
                          {template.supportsGst && <TableCell align="right">{item.gstRate}%</TableCell>}
                          <TableCell align="right">{formatCurrency(item.taxableAmount, currencyCode)}</TableCell>
                          <TableCell align="right" sx={{ fontWeight: 600 }}>
                            {formatCurrency(item.lineTotal, currencyCode)}
                          </TableCell>
                        </>
                      )}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </Box>
          )}

          {/* SECTION F & G: BANK PAYMENT & SETTLEMENT DETAILS + GST & TOTAL SUMMARY */}
          <Grid container spacing={2.5} alignItems="stretch" className="avoid-break" sx={{ mt: 1 }}>
            <Grid size={{ xs: 12, sm: 6 }}>
              {hasBlock('PAYMENT_DETAILS') && (
                <Box
                  sx={
                    isAccentPayment
                      ? {
                          height: '100%',
                          p: 2,
                          bgcolor: '#ECFDF5',
                          border: '1px solid #A7F3D0',
                          borderRadius: 2.5,
                        }
                      : { height: '100%', p: 1.5, border: '1px solid #E2E8F0', borderRadius: 1.5 }
                  }
                >
                  <Typography variant="caption" fontWeight={800} sx={{ color: isAccentPayment ? '#065F46' : accent }} display="block" gutterBottom>
                    {paymentBlock?.customText || 'Bank & UPI Payment Details'}
                  </Typography>
                  <Stack direction="row" spacing={1.5} alignItems="flex-start" justifyContent="space-between">
                    <Box sx={{ flex: 1 }}>
                      {company.bankDetails.accountName && (
                        <Typography variant="caption" display="block" sx={{ color: '#1E293B' }}>
                          Beneficiary: <strong>{company.bankDetails.accountName}</strong>
                        </Typography>
                      )}
                      <Typography variant="caption" display="block" sx={{ color: '#1E293B' }}>
                        Bank: <strong>{company.bankDetails.bankName}</strong> | A/C No: <strong>{company.bankDetails.accountNumberMasked}</strong>
                      </Typography>
                      <Typography variant="caption" display="block" sx={{ color: '#1E293B' }}>
                        IFSC Code: <strong>{company.bankDetails.ifsc}</strong>
                        {company.bankDetails.branch ? <> | Branch: <strong>{company.bankDetails.branch}</strong></> : null}
                      </Typography>
                      {company.upiId && (
                        <Typography variant="caption" display="block" sx={{ color: '#1E293B' }}>
                          UPI VPA: <strong>{company.upiId}</strong>
                        </Typography>
                      )}
                    </Box>
                    {upiUri && !isAccentPayment && (
                      <Box sx={{ p: 0.5, bgcolor: '#fff', border: '1px solid #E2E8F0' }}>
                        <QRCodeSVG value={upiUri} size={64} />
                      </Box>
                    )}
                  </Stack>

                  {isAccentPayment && (
                    <>
                      <Divider sx={{ my: 1.25, borderColor: '#A7F3D0' }} />
                      <Typography variant="caption" fontWeight={700} sx={{ color: '#065F46' }} display="block">
                        {isAndamanTour ? 'Payment Information:' : 'Payment Reconciliation:'}
                      </Typography>
                      {isAndamanTour ? (
                        <>
                          {andamanPaymentChannel && (
                            <Typography variant="caption" display="block" sx={{ color: '#064E3B' }}>
                              Channel: <strong>{andamanPaymentChannel}</strong>
                            </Typography>
                          )}
                          {andamanSettlementBank && (
                            <Typography variant="caption" display="block" sx={{ color: '#064E3B' }}>
                              Settlement Account: <strong>{andamanSettlementBank}</strong>
                            </Typography>
                          )}
                          {andamanTxnRefs.length > 0 && (
                            <Typography variant="caption" display="block" sx={{ color: '#064E3B', overflowWrap: 'anywhere' }}>
                              UTR / Ref No(s): <strong>{andamanTxnRefs.join(', ')}</strong>
                            </Typography>
                          )}
                        </>
                      ) : (
                        reconChannel && paymentStatus !== 'UNPAID' && (
                          <Typography variant="caption" display="block" sx={{ color: '#064E3B' }}>
                            Channel: <strong>{reconChannel}</strong>
                          </Typography>
                        )
                      )}
                      <Typography variant="caption" fontWeight={800} sx={{ color: paymentStatus === 'PAID' ? '#047857' : '#B45309', mt: 0.5, display: 'block' }}>
                        Status: {paymentStatus.replace('_', ' ')}{paymentStatus === 'PAID' ? ' ✓' : ''}
                      </Typography>
                    </>
                  )}
                </Box>
              )}
            </Grid>

            <Grid size={{ xs: 12, sm: 6 }}>
              {hasBlock('TAX_SUMMARY') && (
                <Stack
                  spacing={0.6}
                  sx={
                    isMutedSummary
                      ? { height: '100%', p: 2, bgcolor: '#F8FAFC', borderRadius: 2.5, border: '1px solid #E2E8F0' }
                      : { height: '100%', p: 1.5, bgcolor: '#F8FAFC', borderRadius: 1.5, border: '1px solid #E2E8F0' }
                  }
                >
                  {!isMutedSummary && (
                    <Stack direction="row" justifyContent="space-between">
                      <Typography variant="caption">Subtotal</Typography>
                      <Typography variant="caption">{formatCurrency(breakdown.subtotalAmount, currencyCode)}</Typography>
                    </Stack>
                  )}
                  {isAndamanTour && hasInclusiveItems && (
                    <Stack direction="row" justifyContent="space-between">
                      <Typography variant="caption" sx={{ color: '#475569' }}>
                        Package Charge (GST Inclusive):
                      </Typography>
                      <Typography variant="caption">{formatCurrency(breakdown.subtotalAmount, currencyCode)}</Typography>
                    </Stack>
                  )}
                  {Number(breakdown.discountAmount) > 0 && (
                    <Stack direction="row" justifyContent="space-between">
                      <Typography variant="caption">Discount</Typography>
                      <Typography variant="caption">-{formatCurrency(breakdown.discountAmount, currencyCode)}</Typography>
                    </Stack>
                  )}
                  <Stack direction="row" justifyContent="space-between">
                    <Typography variant="caption" sx={{ color: '#475569' }}>
                      {isAndamanTour ? 'Taxable Value (before GST):' : 'Taxable Subtotal:'}
                    </Typography>
                    <Typography variant="caption">{formatCurrency(breakdown.taxableAmount, currencyCode)}</Typography>
                  </Stack>
                  {Number(breakdown.cgstAmount) > 0 && (
                    <Stack direction="row" justifyContent="space-between">
                      <Typography variant="caption" sx={{ color: '#475569' }}>
                        Central GST (CGST{uniformGstRate ? ` @ ${uniformGstRate / 2}%` : ''}):
                      </Typography>
                      <Typography variant="caption">{formatCurrency(breakdown.cgstAmount, currencyCode)}</Typography>
                    </Stack>
                  )}
                  {Number(breakdown.sgstAmount) > 0 && (
                    <Stack direction="row" justifyContent="space-between">
                      <Typography variant="caption" sx={{ color: '#475569' }}>
                        State GST (SGST{uniformGstRate ? ` @ ${uniformGstRate / 2}%` : ''}):
                      </Typography>
                      <Typography variant="caption">{formatCurrency(breakdown.sgstAmount, currencyCode)}</Typography>
                    </Stack>
                  )}
                  {Number(breakdown.utgstAmount) > 0 && (
                    <Stack direction="row" justifyContent="space-between">
                      <Typography variant="caption" sx={{ color: '#475569' }}>
                        UTGST{uniformGstRate ? ` @ ${uniformGstRate / 2}%` : ''}:
                      </Typography>
                      <Typography variant="caption">{formatCurrency(breakdown.utgstAmount, currencyCode)}</Typography>
                    </Stack>
                  )}
                  {Number(breakdown.igstAmount) > 0 && (
                    <Stack direction="row" justifyContent="space-between">
                      <Typography variant="caption" sx={{ color: '#475569' }}>
                        Integrated GST (IGST{uniformGstRate ? ` @ ${uniformGstRate}%` : ''}):
                      </Typography>
                      <Typography variant="caption">{formatCurrency(breakdown.igstAmount, currencyCode)}</Typography>
                    </Stack>
                  )}
                  <Stack direction="row" justifyContent="space-between">
                    <Typography variant="caption" fontWeight={700}>
                      Total Tax ({Number(breakdown.igstAmount) > 0 ? 'IGST' : Number(breakdown.utgstAmount) > 0 ? 'CGST+UTGST' : 'CGST+SGST'}{uniformGstRate ? ` ${uniformGstRate}%` : ''}):
                    </Typography>
                    <Typography variant="caption" fontWeight={700}>
                      {formatCurrency(breakdown.totalTaxAmount, currencyCode)}
                    </Typography>
                  </Stack>
                  {Number(breakdown.additionalCharges) > 0 && (
                    <Stack direction="row" justifyContent="space-between">
                      <Typography variant="caption" sx={{ color: '#475569' }}>Additional Charges:</Typography>
                      <Typography variant="caption">{formatCurrency(breakdown.additionalCharges, currencyCode)}</Typography>
                    </Stack>
                  )}
                  <Stack direction="row" justifyContent="space-between">
                    <Typography variant="caption" sx={{ color: '#475569' }}>Round-off:</Typography>
                    <Typography variant="caption">
                      {Number(breakdown.roundingAdjustment) < 0
                        ? `-${formatCurrency(Math.abs(Number(breakdown.roundingAdjustment)), currencyCode)}`
                        : formatCurrency(breakdown.roundingAdjustment, currencyCode)}
                    </Typography>
                  </Stack>
                  <Divider sx={{ my: 0.5 }} />
                  <Stack direction="row" justifyContent="space-between" alignItems="center">
                    <Typography variant="subtitle1" fontWeight={800} sx={{ color: isMutedSummary ? '#0F172A' : accent }}>
                      Grand Total ({currencyCode}):
                    </Typography>
                    <Typography variant="subtitle1" fontWeight={800} sx={{ color: isMutedSummary ? '#0F172A' : accent }}>
                      {formatCurrency(breakdown.grandTotal, currencyCode)}
                    </Typography>
                  </Stack>
                  <Stack direction="row" justifyContent="space-between">
                    <Typography variant="caption" fontWeight={700} sx={{ color: accent }}>
                      Amount Paid / Received:
                    </Typography>
                    <Typography variant="caption" fontWeight={700} sx={{ color: accent }}>
                      {formatCurrency(paidAmount, currencyCode)}
                    </Typography>
                  </Stack>
                  {resolvedOutstanding > 0 && paidAmount > 0 && (
                    <Stack direction="row" justifyContent="space-between">
                      <Typography variant="caption" fontWeight={700} color="warning.dark">
                        Outstanding Amount:
                      </Typography>
                      <Typography variant="caption" fontWeight={700} color="warning.dark">
                        {formatCurrency(resolvedOutstanding, currencyCode)}
                      </Typography>
                    </Stack>
                  )}
                  <Typography variant="caption" sx={{ fontStyle: 'italic', color: '#475569', pt: 0.25 }}>
                    {andamanAmountWords}
                  </Typography>
                </Stack>
              )}
            </Grid>
          </Grid>
        </Box>

        {/* SECTION H: FOOTER ZONE */}
        <Box className="avoid-break" sx={{ mt: 4, pt: 2, borderTop: '1px solid #E2E8F0' }}>
          <Grid container spacing={2} alignItems="flex-end">
            {hasBlock('TERMS_AND_CONDITIONS') && (
              <Grid size={{ xs: 12, sm: 8 }}>
                {notes && (
                  <Typography variant="caption" display="block" mb={0.5}>
                    <strong>Notes:</strong> {notes}
                  </Typography>
                )}
                <Typography variant="caption" fontWeight={700} display="block" mb={0.25}>
                  {termsBlock?.customText || 'Terms & Conditions:'}
                </Typography>
                <Typography variant="caption" sx={{ color: '#475569', whiteSpace: 'pre-line', display: 'block' }}>
                  {termsAndConditions || company.invoiceDefaults.defaultPaymentTerms}
                </Typography>
              </Grid>
            )}
            {hasBlock('SIGNATURE_AREA') && (
              <Grid size={{ xs: 12, sm: 4 }} sx={{ textAlign: { xs: 'left', sm: 'right' } }}>
                {company.signatureDataUrl ? (
                  <Box component="img" src={company.signatureDataUrl} alt="Authorized Signature" sx={{ maxHeight: 40, mb: 0.5 }} />
                ) : isAndamanTour ? (
                  <Box sx={{ height: 28, mb: 0.5 }} />
                ) : (
                  <Typography variant="caption" sx={{ color: '#94A3B8', fontStyle: 'italic', display: 'block', mb: 1.5 }}>
                    {sigBlock?.customText || '[Digital Seal & Signature]'}
                  </Typography>
                )}
                <Box sx={{ borderTop: '1px dashed #94A3B8', pt: 0.5 }}>
                  <Typography variant="caption" fontWeight={800} display="block">
                    For {isAndamanTour ? 'Vedagna Holidays & Tours' : companyName}
                  </Typography>
                  <Typography variant="caption" sx={{ color: '#64748B' }}>
                    {company.signatoryName || 'Authorized Signatory'}
                  </Typography>
                  {isAndamanTour && (
                    <Typography variant="caption" display="block" sx={{ color: '#64748B', fontSize: '0.68rem' }}>
                      Authorized Signature
                    </Typography>
                  )}
                </Box>
              </Grid>
            )}
          </Grid>

          {hasBlock('FOOTER') && (
            <Typography
              variant="caption"
              display="block"
              textAlign="center"
              sx={{ mt: 2, pt: 1, borderTop: '1px solid #E2E8F0', color: '#64748B' }}
            >
              {footerBlock?.customText || company.invoiceDefaults.defaultFooter}
            </Typography>
          )}
        </Box>
      </Paper>
    </Box>
  );
};
