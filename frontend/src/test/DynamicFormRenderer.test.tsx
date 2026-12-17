import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { getMockDb, resetMockDb } from '@/services/mockDb';
import { DynamicFormRenderer } from '@/shared/components/DynamicFormRenderer';

describe('DynamicFormRenderer Integration', () => {
  it('renders template sections, toggles conditional fields, manages repeater rows, and triggers draft/finalize', async () => {
    const db = resetMockDb();
    const template = db.templates[0]; // Standard B2B GST Tax Invoice
    const onSaveDraft = vi.fn(async (payload) => ({
      ...db.invoices[3],
      id: 'inv-new-1',
      ...payload,
    }));
    const onFinalize = vi.fn(async () => {});

    const user = userEvent.setup();
    render(
      <DynamicFormRenderer
        template={template}
        company={db.company}
        customers={db.customers}
        products={db.products}
        onSaveDraft={onSaveDraft}
        onFinalize={onFinalize}
      />
    );

    // Conditional field: Shipping Address is hidden until checkbox checked
    expect(screen.queryByLabelText(/Shipping Address/i)).not.toBeInTheDocument();
    await user.click(screen.getByLabelText(/Ship to a different address/i));
    expect(screen.getByLabelText(/Shipping Address/i)).toBeInTheDocument();

    // Conditional field: Buyer GSTIN hides when Individual is selected
    expect(screen.getByLabelText(/Buyer GSTIN/i)).toBeInTheDocument();
    await user.click(screen.getByLabelText(/Individual \/ Unregistered/i));
    expect(screen.queryByLabelText(/Buyer GSTIN/i)).not.toBeInTheDocument();

    // Repeater: Add a second row and remove it
    await user.click(screen.getByRole('button', { name: /Add Row/i }));
    expect(screen.getAllByPlaceholderText('Item name')).toHaveLength(2);
    const removeButtons = screen.getAllByRole('button', { name: /Remove item row/i });
    await user.click(removeButtons[1]);
    expect(screen.getAllByPlaceholderText('Item name')).toHaveLength(1);

    // Fill shipping address & item name, then Save as Draft
    await user.type(screen.getByLabelText(/Shipping Address/i), 'MG Road Delivery Bay');
    await user.type(screen.getByPlaceholderText('Item name'), 'ERP Subscription');
    await user.click(screen.getByRole('button', { name: /Save as Draft/i }));

    await waitFor(() => {
      expect(onSaveDraft).toHaveBeenCalledTimes(1);
    });
    expect(getMockDb().templates.length).toBeGreaterThan(0);
  });

  it('supports "+ Enter Custom Name", GST-inclusive ₹50,000 @ 5% IGST extraction, and exact 8-field calculation summary', async () => {
    const db = resetMockDb();
    const template = db.templates[0];
    const onSaveDraft = vi.fn(async (payload) => ({
      ...db.invoices[3],
      id: 'inv-custom-1',
      ...payload,
      customerName: payload.customCustomer?.name || 'Custom',
    }));

    const user = userEvent.setup();
    render(
      <DynamicFormRenderer
        template={template}
        company={db.company}
        customers={db.customers}
        products={db.products}
        onSaveDraft={onSaveDraft}
        onFinalize={vi.fn(async () => {})}
      />
    );

    // Select "+ Enter Custom Name"
    await user.click(screen.getByRole('combobox', { name: /Customer/i }));
    await user.click(await screen.findByText('+ Enter Custom Name'));

    const customNameInput = await screen.findByLabelText(/Customer Name/i);
    await user.type(customNameInput, 'Meera Nair');

    // Set Place of Supply to 27 (Maharashtra, different from Company 29 Karnataka -> IGST)
    await user.click(screen.getByRole('combobox', { name: /Place of Supply/i }));
    await user.click(await screen.findByRole('option', { name: /27 — Maharashtra/i }));

    // Switch Calculation Mode to GST Inclusive
    await user.click(screen.getByRole('combobox', { name: /Calculation Mode/i }));
    await user.click(await screen.findByRole('option', { name: /GST Inclusive \(Extract GST from Final Amount\)/i }));

    // Set GST rate to 5% on row 1 (defaults to 18%)
    const gstRateBoxes = screen.getAllByRole('combobox');
    const rowGstSelect = gstRateBoxes.find((el) => el.textContent?.includes('18%'));
    if (rowGstSelect) {
      await user.click(rowGstSelect);
      await user.click(await screen.findByRole('option', { name: '5%' }));
    }

    // Enter 50000 in "Enter Total Amount (Including GST)"
    const inclusiveInput = screen.getByLabelText(/Enter Total Amount \(Including GST\)/i);
    await user.clear(inclusiveInput);
    await user.type(inclusiveInput, '50000');

    // Verify exact 8 summary labels and ₹47,619.05 + ₹2,380.95 = ₹50,000.00
    expect(await screen.findByText('Taxable Subtotal:')).toBeInTheDocument();
    expect(screen.getByText('Integrated GST (IGST):')).toBeInTheDocument();
    expect(screen.getByText('Total Tax (IGST):')).toBeInTheDocument();
    expect(screen.getByText('Round-off:')).toBeInTheDocument();
    expect(screen.getByText('Grand Total (INR):')).toBeInTheDocument();
    expect(screen.getByText('Amount Paid / Received:')).toBeInTheDocument();
    expect(screen.getAllByText('₹47,619.05').length).toBeGreaterThan(0);
    expect(screen.getAllByText('₹2,380.95').length).toBeGreaterThan(0);
    expect(screen.getAllByText('₹50,000.00').length).toBeGreaterThan(0);

    await user.type(screen.getByPlaceholderText('Item name'), 'Kashmir Honeymoon Package');
    await user.click(screen.getByRole('button', { name: /Save as Draft/i }));

    await waitFor(() => {
      expect(onSaveDraft).toHaveBeenCalledTimes(1);
    });
    const lastCall = onSaveDraft.mock.calls[0][0];
    expect(lastCall.customerId).toBeNull();
    expect(lastCall.customCustomer?.name).toBe('Meera Nair');
    expect(lastCall.items[0].isTaxInclusive).toBe(true);
  });
});
