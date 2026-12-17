import { describe, expect, it } from 'vitest';
import {
  calculateInvoicePreview,
  evaluateSafeExpression,
  validateSafeExpressionSyntax,
} from '@/utils/safeFormulaEvaluator';

describe('Safe Formula & GST Calculation Engine', () => {
  it('evaluates safe arithmetic and whitelisted functions without eval', () => {
    const res = evaluateSafeExpression('ROUND((subtotal - discount) * 1.18, 2)', {
      subtotal: 2000,
      discount: 200,
    });
    expect(res.toNumber()).toBe(2124);
  });

  it('rejects arbitrary JavaScript or disallowed function calls', () => {
    expect(validateSafeExpressionSyntax('process.exit(1)').valid).toBe(false);
    expect(validateSafeExpressionSyntax('alert(1)').valid).toBe(false);
    expect(validateSafeExpressionSyntax('window.location').valid).toBe(false);
    expect(validateSafeExpressionSyntax('SUM(1, 2, 3)').valid).toBe(true);
  });

  it('computes PRD §10.3 intra-state CGST + SGST accurately', () => {
    const { breakdown } = calculateInvoicePreview({
      companyStateCode: '29',
      placeOfSupplyCode: '29',
      currencyCode: 'INR',
      isReverseCharge: false,
      supportsGst: true,
      invoiceDiscountType: 'NONE',
      invoiceDiscountValue: 0,
      additionalCharges: 0,
      roundingMode: 'HALF_UP',
      items: [
        {
          id: '1',
          itemName: 'Test Item',
          hsnSac: '998314',
          quantity: 1,
          unit: 'NOS',
          unitPrice: 2000,
          discountType: 'FIXED',
          discountValue: 200,
          gstRate: 18,
          taxTreatment: 'TAXABLE',
          isTaxInclusive: false,
        },
      ],
    });

    expect(breakdown.taxMode).toBe('INTRA_STATE_CGST_SGST');
    expect(breakdown.taxableAmount).toBe('1800.00');
    expect(breakdown.cgstAmount).toBe('162.00');
    expect(breakdown.sgstAmount).toBe('162.00');
    expect(breakdown.igstAmount).toBe('0.00');
    expect(breakdown.grandTotal).toBe('2124.00');
    expect(breakdown.amountInWords).toContain('Two Thousand One Hundred Twenty Four');
  });

  it('computes inter-state IGST and UTGST union territory splits', () => {
    const igstRes = calculateInvoicePreview({
      companyStateCode: '29',
      placeOfSupplyCode: '27',
      currencyCode: 'INR',
      isReverseCharge: false,
      supportsGst: true,
      invoiceDiscountType: 'NONE',
      invoiceDiscountValue: 0,
      additionalCharges: 0,
      roundingMode: 'HALF_UP',
      items: [
        {
          id: '1',
          itemName: 'License',
          hsnSac: '998314',
          quantity: 1,
          unit: 'LIC',
          unitPrice: 1000,
          discountType: 'NONE',
          discountValue: 0,
          gstRate: 18,
          taxTreatment: 'TAXABLE',
          isTaxInclusive: false,
        },
      ],
    });
    expect(igstRes.breakdown.taxMode).toBe('INTER_STATE_IGST');
    expect(igstRes.breakdown.igstAmount).toBe('180.00');

    const utRes = calculateInvoicePreview({
      companyStateCode: '04',
      placeOfSupplyCode: '04',
      currencyCode: 'INR',
      isReverseCharge: false,
      supportsGst: true,
      invoiceDiscountType: 'NONE',
      invoiceDiscountValue: 0,
      additionalCharges: 0,
      roundingMode: 'HALF_UP',
      items: [
        {
          id: '1',
          itemName: 'License',
          hsnSac: '998314',
          quantity: 1,
          unit: 'LIC',
          unitPrice: 1000,
          discountType: 'NONE',
          discountValue: 0,
          gstRate: 18,
          taxTreatment: 'TAXABLE',
          isTaxInclusive: false,
        },
      ],
    });
    expect(utRes.breakdown.taxMode).toBe('INTRA_STATE_CGST_UTGST');
    expect(utRes.breakdown.cgstAmount).toBe('90.00');
    expect(utRes.breakdown.utgstAmount).toBe('90.00');
  });

  it('does not auto-apply domestic GST to foreign currency transactions', () => {
    const res = calculateInvoicePreview({
      companyStateCode: '29',
      placeOfSupplyCode: '27',
      currencyCode: 'USD',
      isReverseCharge: false,
      supportsGst: true,
      invoiceDiscountType: 'NONE',
      invoiceDiscountValue: 0,
      additionalCharges: 0,
      roundingMode: 'NONE',
      items: [
        {
          id: '1',
          itemName: 'Export Consulting',
          hsnSac: '998313',
          quantity: 1,
          unit: 'HRS',
          unitPrice: 500,
          discountType: 'NONE',
          discountValue: 0,
          gstRate: 18,
          taxTreatment: 'TAXABLE',
          isTaxInclusive: false,
        },
      ],
    });
    expect(res.breakdown.taxMode).toBe('EXEMPT_OR_ZERO');
    expect(res.breakdown.totalTaxAmount).toBe('0.00');
    expect(res.breakdown.grandTotal).toBe('500.00');
  });
});
