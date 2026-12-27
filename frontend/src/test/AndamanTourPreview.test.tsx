import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { resetMockDb } from '@/services/mockDb';
import { InvoiceDocumentPreview } from '@/shared/components/InvoiceDocumentPreview';
import { calculateInvoicePreview } from '@/utils/safeFormulaEvaluator';

describe('Vedagna Holidays & Tours – Andaman Tour Tax Invoice Preview', () => {
  it('keeps existing Kashmir template intact and renders Andaman template with exact GST-inclusive ₹25,000 breakdown and UNPAID status', () => {
    const db = resetMockDb();
    const kashmirTemplate = db.templates.find((t) => t.code === 'TOUR_OPERATOR_GST_V1');
    const andamanTemplate = db.templates.find((t) => t.code === 'VEDAGNA_ANDAMAN_TOUR_GST_V1');

    expect(kashmirTemplate).toBeDefined();
    expect(kashmirTemplate?.status).toBe('PUBLISHED');
    expect(andamanTemplate).toBeDefined();
    expect(andamanTemplate?.name).toBe('Vedagna Holidays & Tours – Andaman Tour Tax Invoice');
    expect(andamanTemplate?.status).toBe('PUBLISHED');

    const calc = calculateInvoicePreview({
      companyStateCode: '37',
      placeOfSupplyCode: '37',
      currencyCode: 'INR',
      isReverseCharge: false,
      supportsGst: true,
      invoiceDiscountType: 'NONE',
      invoiceDiscountValue: 0,
      additionalCharges: 0,
      roundingMode: 'NONE',
      items: [
        {
          id: 'and-1',
          itemName: 'Andaman Islands Escorted Group Tour: Port Blair & Havelock Radhanagar Catamaran',
          description: '2 Super Deluxe Rooms, 6 Adults, Catamaran Transfers & Sightseeing',
          hsnSac: '998552',
          quantity: 2,
          unit: 'DAYS',
          unitPrice: 12500,
          discountType: 'NONE',
          discountValue: 0,
          gstRate: 5,
          taxTreatment: 'TAXABLE',
          isTaxInclusive: true,
        },
      ],
    });

    expect(calc.breakdown.taxableAmount).toBe('23809.52');
    expect(calc.breakdown.cgstAmount).toBe('595.24');
    expect(calc.breakdown.sgstAmount).toBe('595.24');
    expect(calc.breakdown.totalTaxAmount).toBe('1190.48');
    expect(calc.breakdown.grandTotal).toBe('25000.00');

    render(
      <InvoiceDocumentPreview
        template={andamanTemplate!}
        company={{
          ...db.company,
          stateCode: '37',
          stateName: 'Andhra Pradesh',
        }}
        customer={{
          ...db.customers[0],
          name: 'Prudhvi',
          billingAddress: 'Guntur, Andhra Pradesh',
          stateCode: '37',
          stateName: 'Andhra Pradesh',
          pinCode: '522002',
          gstin: '',
        }}
        invoiceNumber="INV-VIS-876718"
        invoiceDate="2026-12-08"
        dueDate="2026-12-09"
        placeOfSupplyCode="37"
        currencyCode="INR"
        isReverseCharge={false}
        dynamicFieldValues={{
          booking_reference: 'AV-630079',
          package_name: 'Andaman Islands Escorted Group Tour: Port Blair & Havelock Radhanagar Catamaran',
          sac_code: '998552',
          travel_dates: '8–9 December 2026',
          number_of_days: 2,
          number_of_rooms: 2,
          room_type: 'Super Deluxe',
          number_of_adults: 6,
          package_includes: 'Hotel stay, catamaran transfers, guided sightseeing',
          payment_channel: 'BANK_TRANSFER',
          transaction_references: 'UTR-001, UTR-002',
          settlement_bank_account: 'HDFC Bank A/C ending 6581',
        }}
        items={calc.items}
        breakdown={calc.breakdown}
        paymentStatus="UNPAID"
        paidAmount={0}
        outstandingAmount={25000}
      />
    );

    expect(screen.getByText('INV-VIS-876718')).toBeInTheDocument();
    expect(screen.getByText('Prudhvi')).toBeInTheDocument();
    expect(screen.getByText('#AV-630079')).toBeInTheDocument();
    expect(screen.getByText('Package Includes')).toBeInTheDocument();
    expect(screen.getByText('SERVICE DESCRIPTION')).toBeInTheDocument();
    expect(screen.getByText('DAYS')).toBeInTheDocument();
    expect(screen.getByText('RATE (₹)')).toBeInTheDocument();
    expect(screen.getByText('AMOUNT (₹)')).toBeInTheDocument();
    expect(screen.getByText('Package Charge (GST inclusive):')).toBeInTheDocument();
    expect(screen.getByText('Taxable Value (Before GST):')).toBeInTheDocument();
    expect(screen.getByText('Booked, Billed And Payable Through :')).toBeInTheDocument();
    expect(screen.getByText('UNPAID')).toBeInTheDocument();
    expect(screen.getByText(/UTR-001, UTR-002/)).toBeInTheDocument();
    expect(screen.getByText(/Rupees Twenty Five Thousand Only \(GST Included\)/)).toBeInTheDocument();
    expect(screen.getByText('Authorised Signature')).toBeInTheDocument();
  });
});
