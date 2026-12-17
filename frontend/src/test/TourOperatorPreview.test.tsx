import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { resetMockDb } from '@/services/mockDb';
import { DynamicFormRenderer } from '@/shared/components/DynamicFormRenderer';
import { InvoiceDocumentPreview } from '@/shared/components/InvoiceDocumentPreview';
import { calculateInvoicePreview } from '@/utils/safeFormulaEvaluator';

describe('Tour Operator GST Tax Invoice Preview', () => {
  it('renders booking panel, 4-col service table, green settlement panel, and applicable GST lines from template config', () => {
    const db = resetMockDb();
    const tourTemplate = db.templates.find((t) => t.code === 'TOUR_OPERATOR_GST_V1');
    expect(tourTemplate).toBeDefined();

    const customer = db.customers[1]; // Bengaluru / Karnataka (29) -> intra-state CGST + SGST
    const calc = calculateInvoicePreview({
      companyStateCode: db.company.stateCode,
      placeOfSupplyCode: '29',
      currencyCode: 'INR',
      isReverseCharge: false,
      supportsGst: tourTemplate!.supportsGst,
      invoiceDiscountType: 'NONE',
      invoiceDiscountValue: 0,
      additionalCharges: 0,
      roundingMode: 'HALF_UP',
      items: [
        {
          id: 't-item-1',
          itemName: 'Kashmir Honeymoon Special: Dal Lake Luxury Houseboat',
          description: 'Holiday Tour Package: Hotel Accommodation, Sightseeing & Meal Plan',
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
    });

    render(
      <InvoiceDocumentPreview
        template={tourTemplate!}
        company={{
          ...db.company,
          invoiceDefaults: { ...db.company.invoiceDefaults, defaultSacCode: '998552' },
        }}
        customer={customer}
        invoiceNumber="INV/2026-27/0099"
        invoiceDate="2026-11-01"
        dueDate="2026-11-16"
        placeOfSupplyCode="29"
        currencyCode="INR"
        isReverseCharge={false}
        dynamicFieldValues={{
          package_name: 'Kashmir Honeymoon Special: Dal Lake Luxury Houseboat',
          booking_reference: '#AV-630086',
          travel_departure_date: '2027-01-17',
          return_date: '2027-01-23',
          number_of_guests: 2,
          adults_count: 2,
          reconciliation_channel: 'CC',
        }}
        items={calc.items}
        breakdown={calc.breakdown}
        paymentStatus="PAID"
        paidAmount={50000}
        outstandingAmount={0}
        latestPaymentMethod="CC"
      />
    );

    expect(screen.getByText('TAX INVOICE')).toBeInTheDocument();
    expect(screen.getByText('INV/2026-27/0099')).toBeInTheDocument();
    expect(screen.getByText('BOOKING & ITINERARY SUMMARY:')).toBeInTheDocument();
    expect(screen.getByText('#AV-630086')).toBeInTheDocument();
    expect(screen.getByText('Service Description')).toBeInTheDocument();
    expect(screen.getByText('SAC Code')).toBeInTheDocument();
    expect(screen.getByText('Taxable Value (₹)')).toBeInTheDocument();
    expect(screen.getByText('Official Bank Payment & Settlement Details:')).toBeInTheDocument();
    expect(screen.getByText(/Status: PAID/)).toBeInTheDocument();
    expect(screen.getByText(/Central GST \(CGST @ 2.5%\)/)).toBeInTheDocument();
    expect(screen.getByText(/State GST \(SGST @ 2.5%\)/)).toBeInTheDocument();
    expect(screen.queryByText(/Integrated GST/)).not.toBeInTheDocument();
  });

  it('allows selecting Paid / Unpaid status in invoice creation and reflects it in Live Invoice Preview', async () => {
    const db = resetMockDb();
    const tourTemplate = db.templates.find((t) => t.code === 'TOUR_OPERATOR_GST_V1')!;
    const onSaveDraft = vi.fn(async (payload) => ({
      ...db.invoices[0],
      ...payload,
      id: 'inv-tour-paid-1',
    }));
    const onFinalize = vi.fn(async () => {});

    const user = userEvent.setup();
    render(
      <DynamicFormRenderer
        template={tourTemplate}
        company={db.company}
        customers={db.customers}
        products={db.products}
        canRecordPayment={true}
        onSaveDraft={onSaveDraft}
        onFinalize={onFinalize}
      />
    );

    await user.click(screen.getByLabelText(/Payment Status/i));
    await user.click(await screen.findByRole('option', { name: /Paid \(Full Settlement\)/i }));

    await user.type(screen.getByPlaceholderText('Item name'), 'Kashmir Honeymoon Package');
    await user.click(screen.getByRole('button', { name: /Live Invoice Preview/i }));
    expect(await screen.findByText(/Status: PAID/)).toBeInTheDocument();

    // Fill required Tour fields and verify onFinalize receives PAID settlement details
    await user.keyboard('{Escape}');
    await user.type(screen.getByLabelText(/Package \/ Tour Name/i), 'Kashmir Honeymoon');
    await user.type(screen.getByLabelText(/Booking Reference/i), '#AV-999');
    await user.type(screen.getByLabelText(/Travel Departure/i), '2027-01-17');
    await user.type(screen.getByLabelText(/Return Date/i), '2027-01-23');
    await user.click(screen.getByRole('button', { name: /Finalize & Issue Invoice/i }));

    await waitFor(() => {
      expect(onFinalize).toHaveBeenCalledWith(
        'inv-tour-paid-1',
        expect.objectContaining({ paymentStatus: 'PAID' })
      );
    });
  }, 25000);
});
