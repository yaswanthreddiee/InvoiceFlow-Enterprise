import { fireEvent, render, screen, waitFor } from '@testing-library/react';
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

  it('enforces Tour Operator Inclusive-only GST, Paid-only status, no Discount col, Package/Product sync, and clean custom customer formatting', async () => {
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

    // Change 2: Only GST Inclusive is selectable; GST Exclusive is absent
    await user.click(screen.getByRole('combobox', { name: /Calculation Mode/i }));
    expect(screen.queryByRole('option', { name: /GST Exclusive/i })).not.toBeInTheDocument();
    await user.click(await screen.findByRole('option', { name: /GST Inclusive/i }));

    // Change 3: Discount column removed from Service Details
    expect(screen.queryByRole('columnheader', { name: /^Discount$/i })).not.toBeInTheDocument();

    // Change 6: Only Paid status is selectable
    await user.click(screen.getByRole('combobox', { name: /Payment Status/i }));
    expect(screen.queryByRole('option', { name: /Unpaid/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('option', { name: /Partially Paid/i })).not.toBeInTheDocument();
    await user.click(await screen.findByRole('option', { name: /Paid \(Full Settlement\)/i }));

    // Change 1: Custom customer without address does not render leading comma before state
    await user.click(screen.getByRole('combobox', { name: /Customer/i }));
    await user.click(await screen.findByText('+ Enter Custom Name'));
    await user.type(await screen.findByLabelText(/Customer Name/i), 'yaswanth');
    await user.click(screen.getByRole('combobox', { name: /Place of Supply/i }));
    await user.click(await screen.findByRole('option', { name: /37 — Andhra Pradesh/i }));

    // Change 8: Fixed prefix INV-VIS-876 is read-only & custom code uppercases to 3 chars
    const fixedPrefixInput = screen.getByLabelText(/Fixed Invoice Prefix/i);
    expect(fixedPrefixInput).toHaveValue('INV-VIS-876');
    expect(fixedPrefixInput).toHaveAttribute('readonly');
    const customCodeInput = screen.getByLabelText(/Custom Invoice Code \(3 Characters\)/i);
    await user.type(customCodeInput, 'ab');

    // Change 9: Row 1 starts with default service description; Add Row populates row 2 without overwriting row 1 edits
    const defaultDesc = 'Holiday Tour Package: Hotel Accommodation, Sightseeing, Guided Transfers & Meal Plan';
    const descFieldsInitial = screen.getAllByPlaceholderText(/Detailed description/i);
    expect(descFieldsInitial[0]).toHaveValue(defaultDesc);
    await user.clear(descFieldsInitial[0]);
    await user.type(descFieldsInitial[0], 'Custom Row 1 Itinerary');
    await user.click(screen.getByRole('button', { name: /Add Row/i }));
    const descFieldsAfterAdd = screen.getAllByPlaceholderText(/Detailed description/i);
    expect(descFieldsAfterAdd).toHaveLength(2);
    expect(descFieldsAfterAdd[0]).toHaveValue('Custom Row 1 Itinerary');
    expect(descFieldsAfterAdd[1]).toHaveValue(defaultDesc);
    const removeButtons = screen.getAllByRole('button', { name: /Remove item row/i });
    await user.click(removeButtons[1]);

    // Change 4 (Scenario 1): Package / Tour Name -> Product / Service
    const pkgInput = screen.getByLabelText(/Package \/ Tour Name/i);
    const serviceInput = screen.getByPlaceholderText('Item name');
    await user.type(pkgInput, 'Kashmir Honeymoon Special');
    expect(serviceInput).toHaveValue('Kashmir Honeymoon Special');

    // Change 4 (Scenario 2): Product / Service -> Package / Tour Name
    await user.clear(serviceInput);
    await user.type(serviceInput, 'Goa Holiday Package');
    expect(pkgInput).toHaveValue('Goa Holiday Package');

    // Change 4 (Req 8): Selecting an existing product from catalog syncs product name to Package / Tour Name
    await user.clear(serviceInput);
    if (!screen.queryByRole('listbox')) {
      await user.click(screen.getByRole('button', { name: /Open/i }));
    }
    const firstActiveProduct = db.products.find((p) => p.isActive)!;
    await user.click(await screen.findByRole('option', { name: firstActiveProduct.name }));
    expect(pkgInput).toHaveValue(firstActiveProduct.name);
    expect(serviceInput).toHaveValue(firstActiveProduct.name);

    // Enter inclusive grand total (₹50,000)
    const inclusiveInput = screen.getByLabelText(/Enter Total Amount \(Including GST\)/i);
    await user.clear(inclusiveInput);
    await user.type(inclusiveInput, '50000');

    await user.type(screen.getByLabelText(/Booking Reference/i), '#AV-999');
    await user.type(screen.getByLabelText(/Travel Departure/i), '2027-01-17');
    await user.type(screen.getByLabelText(/Return Date/i), '2027-01-23');

    // Reject < 3 chars ('AB') on Finalize
    await user.click(screen.getByRole('button', { name: /Finalize & Issue Invoice/i }));
    expect(onFinalize).not.toHaveBeenCalled();
    expect(await screen.findByText(/Custom Invoice Code \(3 Characters\) must be exactly 3 characters/i)).toBeInTheDocument();

    // Complete 3rd character -> lowercase 'c' auto-converts to 'ABC' -> INV-VIS-876ABC in Preview and onFinalize
    await user.type(customCodeInput, 'c');
    expect(customCodeInput).toHaveValue('ABC');
    expect(screen.getByText('INV-VIS-876ABC')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Live Invoice Preview/i }));
    expect(await screen.findByText(/Status: PAID/)).toBeInTheDocument();
    expect(screen.getAllByText('INV-VIS-876ABC').length).toBeGreaterThan(0);
    expect(screen.getByText('yaswanth')).toBeInTheDocument();
    expect(screen.queryByText(/,\s*Andhra Pradesh/)).not.toBeInTheDocument();
    expect(screen.getAllByText('Andhra Pradesh').length).toBeGreaterThan(0);

    const dialog = screen.getByRole('dialog');
    fireEvent.keyDown(dialog, { key: 'Escape', code: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await user.click(screen.getByRole('button', { name: /Finalize & Issue Invoice/i }));

    await waitFor(() => {
      expect(onFinalize).toHaveBeenCalledWith(
        'inv-tour-paid-1',
        expect.objectContaining({ paymentStatus: 'PAID', amount: 50000, customInvoiceCode: 'ABC' })
      );
    });
  }, 30000);
});
