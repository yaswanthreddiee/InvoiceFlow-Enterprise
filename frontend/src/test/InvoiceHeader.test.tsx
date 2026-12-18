import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { InvoiceHeader, formatCompanyAddressLine } from '@/shared/components/InvoiceHeader';
import type { CompanyProfile } from '@/types';

const sampleCompany: CompanyProfile = {
  id: 'comp-vedagna',
  companyName: 'Vedagna Info Solutions',
  registeredName: 'Vedagna Info Solutions Private Limited',
  gstin: '37AABCV8500F1Z2',
  pan: 'AABCV8500F',
  address: 'Flat No 3-20-40, Main Road, Pattabhipuram, Guntur, Andhra Pradesh - 522002, India',
  stateCode: '37',
  stateName: 'Andhra Pradesh',
  pinCode: '522002',
  phone: '+91 8500338425',
  email: 'info@vispay.in',
  website: 'https://vispay.in',
  signatoryName: 'Authorized Signatory',
  upiId: '8500338425@upi',
  bankDetails: {
    bankName: 'HDFC Bank',
    accountName: 'Vedagna Info Solutions Private Limited',
    accountNumberMasked: '50200112126581',
    ifsc: 'HDFC0007970',
    branch: 'Pattabhipuram Main Branch, Guntur, AP',
  },
  invoiceDefaults: {
    defaultCurrency: 'INR',
    financialYearStartMonth: 4,
    defaultPaymentTerms: '1. Tax invoice issued under Tour Operator Services (SAC 998552) as per GST rules.',
    defaultFooter: 'This is an authentic computer-generated GST tax invoice.',
    roundingMode: 'HALF_UP',
    amountInWordsFormat: 'INDIAN',
    accentColor: '#0B6E4F',
    defaultThemeMode: 'light',
    defaultSacCode: '998552',
    sacCategoryLabel: '(Tour Operator)',
  },
  numberingConfig: {
    prefix: 'INV/',
    suffix: '',
    financialYearFormat: 'YYYY-YY',
    startingNumber: 1,
    nextNumber: 1,
    digitCount: 4,
    resetRule: 'FINANCIAL_YEAR',
  },
};

describe('InvoiceHeader reusable component', () => {
  it('renders Vedagna company header fields with fallback icon when no logo is uploaded', () => {
    render(
      <InvoiceHeader
        company={sampleCompany}
        accent="#0B6E4F"
        sacCode="998552"
        invoiceNumber="INV-VIS-876726"
        invoiceDate="2026-11-01"
        placeOfSupplyLabel="Andhra Pradesh (37)"
        showLogo
        showCompanyDetails
        showTitle
        showHeaderMeta
        titleBlock={{
          id: 'blk_title',
          type: 'INVOICE_TITLE',
          label: 'Invoice Title',
          visible: true,
          order: 3,
          zone: 'HEADER',
          alignment: 'right',
          widthPercent: 30,
          styleVariant: 'PILL_BADGE',
          customText: 'TAX INVOICE',
        }}
      />
    );

    expect(screen.getByLabelText('Company icon')).toBeInTheDocument();
    expect(screen.getByText('Vedagna Info Solutions Private Limited')).toBeInTheDocument();
    expect(screen.getByText(/Flat No 3-20-40, Main Road, Pattabhipuram, Guntur/i)).toBeInTheDocument();
    expect(screen.getByText('37AABCV8500F1Z2')).toBeInTheDocument();
    expect(screen.getByText('AABCV8500F')).toBeInTheDocument();
    expect(screen.getByText(/Andhra Pradesh \(Code: 37\)/i)).toBeInTheDocument();
    expect(screen.getByText(/998552 \(Tour Operator\)/i)).toBeInTheDocument();
    expect(screen.getByText('info@vispay.in')).toBeInTheDocument();
    expect(screen.getByText('+91 8500338425')).toBeInTheDocument();
    expect(screen.getByText('TAX INVOICE')).toBeInTheDocument();
    expect(screen.getByText('INV-VIS-876726')).toBeInTheDocument();
  });

  it('renders uploaded company logo image when logoDataUrl is configured', () => {
    render(
      <InvoiceHeader
        company={{ ...sampleCompany, logoDataUrl: 'data:image/png;base64,iVBORw0KGgo=' }}
        accent="#0B6E4F"
        sacCode="998552"
        invoiceNumber={null}
        invoiceDate="2026-11-01"
        placeOfSupplyLabel="Andhra Pradesh (37)"
        showLogo
        showCompanyDetails
        showTitle
        showHeaderMeta
      />
    );

    const logoImg = screen.getByRole('img', { name: 'Vedagna Info Solutions Private Limited' });
    expect(logoImg).toBeInTheDocument();
    expect(screen.getByText('DRAFT (Pending)')).toBeInTheDocument();
  });

  it('formats customer and company addresses cleanly without leading commas or empty separators', () => {
    expect(formatCompanyAddressLine('', 'Andhra Pradesh', '')).toBe('Andhra Pradesh');
    expect(formatCompanyAddressLine(', Andhra Pradesh', 'Andhra Pradesh', '')).toBe('Andhra Pradesh');
    expect(formatCompanyAddressLine('', '', '522002')).toBe('522002');
    expect(formatCompanyAddressLine('', '', '')).toBe('');
    expect(formatCompanyAddressLine('Main Road', 'Andhra Pradesh', '522002', 'Guntur')).toBe(
      'Main Road, Guntur, Andhra Pradesh - 522002'
    );
  });
});
