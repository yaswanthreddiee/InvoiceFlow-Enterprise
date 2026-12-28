import React, { useMemo, useState } from 'react';
import {
  Box,
  Button,
  Card,
  CardActions,
  CardContent,
  Chip,
  Dialog,
  DialogContent,
  DialogTitle,
  Grid2 as Grid,
  Stack,
  Typography,
} from '@mui/material';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import HistoryIcon from '@mui/icons-material/History';
import VisibilityOutlinedIcon from '@mui/icons-material/VisibilityOutlined';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { TEMPLATE_CATEGORIES } from '@/constants';
import { useAuth } from '@/contexts/AuthContext';
import { PageContainer } from '@/layouts/PageContainer';
import { companyService } from '@/services/companyService';
import { templateService } from '@/services/templateService';
import { EmptyState } from '@/shared/components/EmptyState';
import { InvoiceDocumentPreview } from '@/shared/components/InvoiceDocumentPreview';
import { LoadingSkeleton } from '@/shared/components/LoadingSkeleton';
import { StatusBadge } from '@/shared/components/StatusBadge';
import type { InvoiceTemplate } from '@/types';
import { formatDate } from '@/utils/formatters';
import { calculateInvoicePreview } from '@/utils/safeFormulaEvaluator';

export const TemplateGalleryPage: React.FC = () => {
  const { hasPermission } = useAuth();
  const navigate = useNavigate();

  const canWrite = hasPermission('templates:write');
  const canCreateInvoice = hasPermission('invoices:write_draft');

  const [previewTmpl, setPreviewTmpl] = useState<InvoiceTemplate | null>(null);

  const { data: templates = [], isLoading } = useQuery({
    queryKey: ['templates', 'active-tour-operator'],
    queryFn: () => templateService.listTemplates(false),
    staleTime: 5 * 60_000,
  });

  const { data: company } = useQuery({
    queryKey: ['company'],
    queryFn: companyService.getCompanyProfile,
    staleTime: 5 * 60_000,
  });

  // Display active published Tour Operator templates (Kashmir + Andaman) and any other published templates
  const activeTemplates = useMemo(
    () =>
      templates.filter(
        (t) =>
          t.status === 'PUBLISHED' ||
          t.code === 'TOUR_OPERATOR_GST_V1' ||
          t.code === 'VEDAGNA_ANDAMAN_TOUR_GST_V1' ||
          t.code === 'AGODA_HOTEL_BOOKING_V1'
      ),
    [templates]
  );

  const isAndamanPreview = previewTmpl?.code === 'VEDAGNA_ANDAMAN_TOUR_GST_V1';
  const isAgodaPreview = previewTmpl?.code === 'AGODA_HOTEL_BOOKING_V1';
  const sampleCalc = useMemo(
    () =>
      calculateInvoicePreview({
        companyStateCode: isAndamanPreview ? '37' : company?.stateCode || '37',
        placeOfSupplyCode: isAndamanPreview ? '37' : company?.stateCode || '37',
        currencyCode: 'INR',
        isReverseCharge: false,
        supportsGst: previewTmpl?.supportsGst ?? true,
        invoiceDiscountType: 'NONE',
        invoiceDiscountValue: 0,
        additionalCharges: 0,
        roundingMode: isAndamanPreview ? 'NONE' : 'HALF_UP',
        items: isAndamanPreview
          ? [
              {
                id: 'andaman-sample-1',
                itemName:
                  'Andaman Islands Escorted Group Tour: Port Blair & Havelock Radhanagar Catamaran – 1 night accommodation (2 × Super Deluxe rooms, 6 Adults).',
                description: '',
                hsnSac: '998552',
                quantity: 1,
                unit: 'DAYS',
                unitPrice: 25000,
                discountType: 'NONE',
                discountValue: 0,
                gstRate: 5,
                taxTreatment: 'TAXABLE',
                isTaxInclusive: true,
              },
            ]
          : [
              {
                id: 'sample-1',
                itemName: 'Kashmir Honeymoon Special',
                description: 'Holiday Tour Package: Hotel Accommodation, Sightseeing, Guided Transfers & Meal Plan',
                hsnSac: '998552',
                quantity: 1,
                unit: 'PKG',
                unitPrice: 50000,
                discountType: 'NONE',
                discountValue: 0,
                gstRate: 5,
                taxTreatment: 'TAXABLE',
                isTaxInclusive: true,
              },
            ],
      }),
    [company?.stateCode, isAndamanPreview, previewTmpl?.supportsGst]
  );

  return (
    <PageContainer
      title="Invoice Template Gallery"
      subtitle="Active published invoice templates ready for Dynamic Form billing and PDF generation."
      breadcrumbs={[{ label: 'Templates' }]}
    >
      {isLoading ? (
        <LoadingSkeleton rows={4} />
      ) : activeTemplates.length === 0 ? (
        <EmptyState
          title="Tour Operator GST Tax Invoice template unavailable"
          description="Ensure TOUR_OPERATOR_GST_V1 is published in template configuration."
        />
      ) : (
        <Grid container spacing={2.5}>
          {activeTemplates.map((tmpl) => {
            const catLabel = TEMPLATE_CATEGORIES.find((c) => c.code === tmpl.category)?.label || tmpl.category;
            return (
              <Grid key={tmpl.id} size={{ xs: 12, md: 8, lg: 6 }}>
                <Card sx={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
                  <Box
                    sx={{
                      height: 8,
                      bgcolor: tmpl.accentColor || '#0B6E4F',
                    }}
                  />
                  <CardContent sx={{ flex: 1 }}>
                    <Stack direction="row" justifyContent="space-between" alignItems="center" mb={1}>
                      <Chip label={catLabel} size="small" variant="outlined" />
                      <StatusBadge status={tmpl.status} />
                    </Stack>

                    <Typography variant="h6" gutterBottom>
                      {tmpl.name}
                    </Typography>
                    <Typography variant="body2" color="text.secondary" mb={2}>
                      {tmpl.description}
                    </Typography>

                    <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap mb={1}>
                      <Chip label={`v${tmpl.versionNumber}`} size="small" />
                      <Chip label={tmpl.paperSize} size="small" />
                      {tmpl.code === 'AGODA_HOTEL_BOOKING_V1' ? (
                        <Chip label="Hotel Booking Voucher" size="small" color="warning" variant="outlined" />
                      ) : (
                        <Chip label="GST Inclusive" size="small" color="info" variant="outlined" />
                      )}
                      {tmpl.code === 'TOUR_OPERATOR_GST_V1' && (
                        <Chip label="Prefix: INV-VIS-876" size="small" variant="outlined" />
                      )}
                      {tmpl.code === 'VEDAGNA_ANDAMAN_TOUR_GST_V1' && (
                        <Chip label="Andaman Tour" size="small" color="success" variant="outlined" />
                      )}
                      {tmpl.code === 'AGODA_HOTEL_BOOKING_V1' && (
                        <Chip label="Non-GST Voucher" size="small" variant="outlined" />
                      )}
                      <Chip label={`${tmpl.fields.length} Fields`} size="small" variant="outlined" />
                    </Stack>

                    <Typography variant="caption" color="text.secondary">
                      Updated {formatDate(tmpl.updatedAt)} • By {tmpl.createdByName}
                    </Typography>
                  </CardContent>

                  <CardActions sx={{ px: 2, pb: 2, pt: 0, flexWrap: 'wrap', gap: 0.5 }}>
                    <Button
                      size="small"
                      startIcon={<VisibilityOutlinedIcon />}
                      onClick={() => setPreviewTmpl(tmpl)}
                    >
                      Preview
                    </Button>
                    {canCreateInvoice && tmpl.status === 'PUBLISHED' && (
                      <Button
                        size="small"
                        variant="contained"
                        startIcon={<PlayArrowIcon />}
                        onClick={() => navigate(`/invoices/new?templateId=${tmpl.id}`)}
                      >
                        Use Template
                      </Button>
                    )}
                    {canWrite && (
                      <>
                        <Button
                          size="small"
                          startIcon={<EditOutlinedIcon />}
                          onClick={() => navigate(`/templates/${tmpl.id}/edit`)}
                        >
                          Edit
                        </Button>
                        <Button
                          size="small"
                          startIcon={<HistoryIcon />}
                          onClick={() => navigate(`/templates/${tmpl.id}/versions`)}
                        >
                          Versions
                        </Button>
                      </>
                    )}
                  </CardActions>
                </Card>
              </Grid>
            );
          })}
        </Grid>
      )}

      <Dialog open={Boolean(previewTmpl)} onClose={() => setPreviewTmpl(null)} maxWidth="lg" fullWidth>
        <DialogTitle>
          Template Layout Preview — {previewTmpl?.name}
        </DialogTitle>
        <DialogContent sx={{ bgcolor: '#F1F5F9', py: 3 }}>
          {previewTmpl && company && (
            <InvoiceDocumentPreview
              template={previewTmpl}
              company={company}
              customer={
                isAgodaPreview
                  ? {
                      id: 'preview-surjan',
                      customerCode: 'SAMPLE-AGODA',
                      name: 'Surjan Kumar',
                      customerType: 'B2C',
                      email: '',
                      mobileNumber: '+91 8142255544',
                      billingAddress:
                        '2, Behind Police Anveshan Bhawan, Badi Main Rd, Hawala Kalan, 313011 Udaipur, India',
                      stateCode: '08',
                      stateName: 'Rajasthan',
                      pinCode: '313011',
                      isArchived: false,
                      totalInvoiced: 0,
                      outstandingBalance: 0,
                      createdAt: new Date().toISOString(),
                    }
                  : isAndamanPreview
                  ? {
                      id: 'preview-prudhvi',
                      customerCode: 'SAMPLE',
                      name: 'Prudhvi',
                      customerType: 'B2C',
                      email: '',
                      mobileNumber: '+91 8142255544',
                      billingAddress:
                        '170/02/38, Shivaji Colony, Garacharama, Sri Vijaya Puram, Andaman and Nicobar Islands 744105',
                      stateCode: '37',
                      stateName: 'Andhra Pradesh',
                      pinCode: '744105',
                      isArchived: false,
                      totalInvoiced: 25000,
                      outstandingBalance: 0,
                      createdAt: new Date().toISOString(),
                    }
                  : undefined
              }
              invoiceNumber={isAndamanPreview ? 'INV-VIS-876718' : 'INV-VIS-876ABC'}
              invoiceDate={isAndamanPreview ? '2026-11-23' : new Date().toISOString().slice(0, 10)}
              dueDate={new Date().toISOString().slice(0, 10)}
              placeOfSupplyCode={isAndamanPreview ? '37' : company.stateCode || '37'}
              currencyCode={previewTmpl.defaultCurrency}
              isReverseCharge={false}
              paymentStatus={isAndamanPreview ? 'PAID' : 'UNPAID'}
              dynamicFieldValues={
                isAgodaPreview
                  ? {
                      booking_id: '1892285435',
                      booking_reference: '',
                      member_id: '796127853',
                      country_of_residence: 'India / India',
                      property_name: 'Lumira Queensbury Villa',
                      property_address:
                        '2, Behind Police Anveshan Bhawan, Badi Main Rd, Hawala Kalan, 313011 Udaipur, India',
                      property_contact_number: '+91 8142255544',
                      number_of_rooms: 6,
                      number_of_extra_beds: 4,
                      number_of_adults: 16,
                      number_of_children: 0,
                      room_type: 'Super Deluxe',
                      promotion: '',
                      arrival_date: 'November 11, 2026',
                      departure_date: 'November 14, 2026',
                      payment_method: 'Visa',
                      masked_card_number: 'XXXX-XXXX-XXXX-8000',
                      remarks: 'NonSmoke, LargeBed',
                      guest_list: 'Surjan Kumar',
                      benefits_included: 'Parking, Free WiFi',
                    }
                  : isAndamanPreview
                  ? {
                      booking_reference: '#AV-630079',
                      country_of_residence: 'India',
                      package_name: 'Andaman Islands Escorted Group Tour: Port Blair & Havelock Radhanagar Catamaran',
                      package_contact_number: '+91 8142255544',
                      sac_code: '998552',
                      checkin_datetime: '8 December 2026, 12:00 PM',
                      checkout_datetime: '9 December 2026, 11:00 AM',
                      travel_dates: '8–9 December 2026',
                      number_of_days: 1,
                      rate_per_day: 25000,
                      number_of_nights: 1,
                      number_of_rooms: 2,
                      room_type: 'Super Deluxe',
                      number_of_adults: 6,
                      children_extra_beds: '0 / 0',
                      buyer_gstin: '37AABCV8500F1Z2 / AABCV8500F',
                      payment_channel: 'Credit Card (CC)',
                      transaction_references: '630116096778, 630117108207',
                      settlement_bank_account: 'HDFC Bank A/C 50200112126581',
                      tour_name: 'Andaman Islands',
                      package_includes: '1 night / 2 × Super Deluxe rooms; 6 adults.',
                      guest_details: '6 Adults (Lead: Prudhvi)',
                    }
                  : { package_name: 'Kashmir Honeymoon Special' }
              }
              items={sampleCalc.items}
              breakdown={sampleCalc.breakdown}
              zoom={0.8}
            />
          )}
        </DialogContent>
      </Dialog>
    </PageContainer>
  );
};
