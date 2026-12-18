import React from 'react';
import { Box, Grid2 as Grid, Stack, Typography } from '@mui/material';
import AccountBalanceIcon from '@mui/icons-material/AccountBalance';
import type { CompanyProfile, PdfLayoutBlock } from '@/types';
import { formatDate } from '@/utils/formatters';

export function formatCompanyAddressLine(
  address?: string,
  stateName?: string,
  pinCode?: string,
  city?: string
): string {
  const clean = (val?: string) =>
    (val || '')
      .trim()
      .replace(/^[\s,\-]+|[\s,\-]+$/g, '')
      .trim();

  const parts = clean(address)
    .split(',')
    .map((p) => clean(p))
    .filter(Boolean);

  const cityStr = clean(city);
  if (cityStr && !parts.some((p) => p.toLowerCase() === cityStr.toLowerCase())) {
    parts.push(cityStr);
  }

  const stateStr = clean(stateName);
  if (stateStr && !parts.some((p) => p.toLowerCase().includes(stateStr.toLowerCase()))) {
    parts.push(stateStr);
  }

  const baseLine = parts.join(', ');
  const pinStr = clean(pinCode);
  if (!pinStr) return baseLine;
  if (!baseLine) return pinStr;
  return baseLine.includes(pinStr) ? baseLine : `${baseLine} - ${pinStr}`;
}

export const CompanyLogo: React.FC<{
  logoDataUrl?: string;
  companyName: string;
  accent: string;
  size?: number;
}> = ({ logoDataUrl, companyName, accent, size = 44 }) => {
  if (logoDataUrl) {
    return (
      <Box
        component="img"
        src={logoDataUrl}
        alt={companyName}
        sx={{
          width: size,
          height: size,
          objectFit: 'contain',
          borderRadius: 1,
          flexShrink: 0,
        }}
      />
    );
  }
  return (
    <Box
      aria-label="Company icon"
      sx={{
        width: size,
        height: size,
        borderRadius: 1.5,
        bgcolor: '#F1F5F9',
        color: accent,
        border: '1px solid #E2E8F0',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
      }}
    >
      <AccountBalanceIcon fontSize="medium" />
    </Box>
  );
};

export const CompanyIdentity: React.FC<{ companyName: string }> = ({ companyName }) => (
  <Typography
    variant="h6"
    fontWeight={800}
    sx={{
      color: '#0F172A',
      lineHeight: 1.2,
      fontSize: '1.22rem',
      wordBreak: 'break-word',
    }}
  >
    {companyName}
  </Typography>
);

export const CompanyAddress: React.FC<{
  address?: string;
  stateName?: string;
  pinCode?: string;
}> = ({ address, stateName, pinCode }) => {
  const formatted = formatCompanyAddressLine(address, stateName, pinCode);
  if (!formatted) return null;
  return (
    <Typography
      variant="caption"
      display="block"
      sx={{ color: '#475569', mt: 0.75, fontSize: '0.78rem', lineHeight: 1.4 }}
    >
      {formatted}
    </Typography>
  );
};

export const CompanyTaxInformation: React.FC<{
  gstin?: string;
  pan?: string;
  stateName?: string;
  stateCode?: string;
  sacCode?: string;
  sacCategoryLabel?: string;
  email?: string;
  helpline?: string;
  accent: string;
}> = ({
  gstin,
  pan,
  stateName,
  stateCode,
  sacCode,
  sacCategoryLabel,
  email,
  helpline,
  accent,
}) => (
  <Grid container spacing={0.5} sx={{ mt: 0.75 }}>
    <Grid size={{ xs: 12, sm: 6 }}>
      <Typography variant="caption" display="block" sx={{ color: '#334155', lineHeight: 1.55 }}>
        <strong>GSTIN:</strong>{' '}
        <Box component="span" sx={{ color: accent, fontWeight: 700 }}>
          {gstin || 'N/A'}
        </Box>
      </Typography>
      <Typography variant="caption" display="block" sx={{ color: '#334155', lineHeight: 1.55 }}>
        <strong>State:</strong> {stateName || '—'}
        {stateCode ? ` (Code: ${stateCode})` : ''}
      </Typography>
      <Typography variant="caption" display="block" sx={{ color: '#334155', lineHeight: 1.55 }}>
        <strong>Email:</strong> {email || '—'}
      </Typography>
    </Grid>
    <Grid size={{ xs: 12, sm: 6 }}>
      <Typography variant="caption" display="block" sx={{ color: '#334155', lineHeight: 1.55 }}>
        <strong>PAN:</strong> {pan || 'N/A'}
      </Typography>
      {sacCode ? (
        <Typography variant="caption" display="block" sx={{ color: '#334155', lineHeight: 1.55 }}>
          <strong>SAC Code:</strong> {sacCode}
          {sacCategoryLabel ? ` ${sacCategoryLabel}` : ''}
        </Typography>
      ) : null}
      <Typography variant="caption" display="block" sx={{ color: '#334155', lineHeight: 1.55 }}>
        <strong>Helpline:</strong> {helpline || '—'}
      </Typography>
    </Grid>
  </Grid>
);

export const TaxInvoiceBadge: React.FC<{
  titleText: string;
  accent: string;
  isPill?: boolean;
  isIssued?: boolean;
}> = ({ titleText, accent, isPill = true, isIssued = false }) => {
  if (isPill) {
    return (
      <Box
        sx={{
          display: 'inline-block',
          bgcolor: accent,
          color: '#FFFFFF',
          px: 2.25,
          py: 0.65,
          borderRadius: 1.5,
          fontWeight: 800,
          fontSize: '0.82rem',
          letterSpacing: '0.04em',
          mb: 1,
        }}
      >
        {titleText}
      </Box>
    );
  }
  return (
    <>
      <Typography variant="h5" fontWeight={800} sx={{ color: accent, letterSpacing: '0.02em' }}>
        {titleText}
      </Typography>
      <Typography variant="caption" sx={{ color: '#64748B', display: 'block' }}>
        {isIssued ? 'Original for Recipient' : 'DRAFT PREVIEW'}
      </Typography>
    </>
  );
};

export const InvoiceMetadata: React.FC<{
  invoiceNumber: string | null;
  invoiceDate: string;
  placeOfSupplyLabel: string;
  isReverseCharge?: boolean;
}> = ({ invoiceNumber, invoiceDate, placeOfSupplyLabel, isReverseCharge }) => (
  <Stack spacing={0.35} sx={{ mt: 0.5 }}>
    <Typography variant="caption" sx={{ color: '#64748B' }}>
      Invoice No:
    </Typography>
    <Typography variant="subtitle2" fontWeight={800} sx={{ color: '#0F172A', fontSize: '0.96rem' }}>
      {invoiceNumber || 'DRAFT (Pending)'}
    </Typography>
    <Typography variant="caption" sx={{ color: '#334155' }}>
      Invoice Date: <strong>{formatDate(invoiceDate)}</strong>
    </Typography>
    <Typography variant="caption" sx={{ color: '#334155' }}>
      Place of Supply: <strong>{placeOfSupplyLabel}</strong>
    </Typography>
    {isReverseCharge && (
      <Typography variant="caption" fontWeight={700} color="error">
        Reverse Charge: YES
      </Typography>
    )}
  </Stack>
);

export interface InvoiceHeaderProps {
  company: CompanyProfile;
  accent: string;
  sacCode?: string;
  invoiceNumber: string | null;
  invoiceDate: string;
  placeOfSupplyLabel: string;
  isReverseCharge?: boolean;
  showLogo: boolean;
  showCompanyDetails: boolean;
  showTitle: boolean;
  showHeaderMeta: boolean;
  titleBlock?: PdfLayoutBlock;
}

export const InvoiceHeader: React.FC<InvoiceHeaderProps> = ({
  company,
  accent,
  sacCode,
  invoiceNumber,
  invoiceDate,
  placeOfSupplyLabel,
  isReverseCharge,
  showLogo,
  showCompanyDetails,
  showTitle,
  showHeaderMeta,
  titleBlock,
}) => {
  const companyName = company.registeredName || company.companyName;
  const isPillTitle = titleBlock?.styleVariant === 'PILL_BADGE';

  return (
    <Grid
      container
      spacing={2}
      alignItems="flex-start"
      data-testid="invoice-header"
      sx={{ pb: 2, borderBottom: `2.5px solid ${accent}` }}
    >
      {showLogo && !showCompanyDetails && (
        <Grid size={{ xs: 3 }}>
          <CompanyLogo logoDataUrl={company.logoDataUrl} companyName={companyName} accent={accent} size={52} />
        </Grid>
      )}

      {showCompanyDetails && (
        <Grid size={{ xs: 12, sm: 8 }}>
          <Stack direction="row" spacing={1.5} alignItems="center">
            {showLogo && (
              <CompanyLogo logoDataUrl={company.logoDataUrl} companyName={companyName} accent={accent} size={44} />
            )}
            <CompanyIdentity companyName={companyName} />
          </Stack>
          <CompanyAddress
            address={company.address}
            stateName={company.stateName}
            pinCode={company.pinCode}
          />
          <CompanyTaxInformation
            gstin={company.gstin}
            pan={company.pan}
            stateName={company.stateName}
            stateCode={company.stateCode}
            sacCode={sacCode}
            sacCategoryLabel={company.invoiceDefaults.sacCategoryLabel}
            email={company.email}
            helpline={company.phone}
            accent={accent}
          />
        </Grid>
      )}

      {(showTitle || showHeaderMeta) && (
        <Grid size={{ xs: 12, sm: 4 }} sx={{ textAlign: { xs: 'left', sm: 'right' } }}>
          {showTitle && (
            <TaxInvoiceBadge
              titleText={titleBlock?.customText || 'TAX INVOICE'}
              accent={accent}
              isPill={isPillTitle}
              isIssued={Boolean(invoiceNumber)}
            />
          )}
          {showHeaderMeta && (
            <InvoiceMetadata
              invoiceNumber={invoiceNumber}
              invoiceDate={invoiceDate}
              placeOfSupplyLabel={placeOfSupplyLabel}
              isReverseCharge={isReverseCharge}
            />
          )}
        </Grid>
      )}
    </Grid>
  );
};
