import { describe, expect, it } from 'vitest';
import {
  amountToIndianWords,
  calculationService,
  evaluateSafeFormula,
  validateSafeFormula,
} from '../modules/calculations/calculation.service.js';

describe('Backend Financial & GST Calculation Engine', () => {
  it('computes basic qty*rate, item discount, and intra-state CGST + SGST with decimal accuracy', () => {
    const res = calculationService.calculate({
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
          itemName: 'License',
          hsnSac: '998314',
          quantity: 1,
          unit: 'LIC',
          unitPrice: 2000,
          discountType: 'FIXED',
          discountValue: 200,
          gstRate: 18,
          taxTreatment: 'TAXABLE',
          isTaxInclusive: false,
        },
      ],
    });

    expect(res.breakdown.taxMode).toBe('INTRA_STATE_CGST_SGST');
    expect(res.breakdown.subtotalAmount).toBe('2000.00');
    expect(res.breakdown.discountAmount).toBe('200.00');
    expect(res.breakdown.taxableAmount).toBe('1800.00');
    expect(res.breakdown.cgstAmount).toBe('162.00');
    expect(res.breakdown.sgstAmount).toBe('162.00');
    expect(res.breakdown.igstAmount).toBe('0.00');
    expect(res.breakdown.grandTotal).toBe('2124.00');
  });

  it('handles floating-point trap values cleanly (0.1 + 0.2) and tax-inclusive pricing', () => {
    const res = calculationService.calculate({
      companyStateCode: '29',
      placeOfSupplyCode: '27',
      currencyCode: 'INR',
      isReverseCharge: false,
      supportsGst: true,
      invoiceDiscountType: 'PERCENT',
      invoiceDiscountValue: 10,
      additionalCharges: 50,
      roundingMode: 'NONE',
      items: [
        {
          itemName: 'Precision Item A',
          hsnSac: '9983',
          quantity: 1,
          unit: 'NOS',
          unitPrice: 0.1,
          gstRate: 0,
        },
        {
          itemName: 'Precision Item B',
          hsnSac: '9983',
          quantity: 1,
          unit: 'NOS',
          unitPrice: 0.2,
          gstRate: 0,
        },
        {
          itemName: 'Inclusive Item',
          hsnSac: '9983',
          quantity: 1,
          unit: 'NOS',
          unitPrice: 118,
          gstRate: 18,
          isTaxInclusive: true,
        },
      ],
    });

    // 0.1 + 0.2 + 100 = 100.30 taxable -> 10% invoice discount = 90.27 taxable
    expect(res.breakdown.taxMode).toBe('INTER_STATE_IGST');
    expect(res.breakdown.taxableAmount).toBe('90.27');
    expect(res.breakdown.igstAmount).toBe('16.20');
    expect(res.breakdown.additionalCharges).toBe('50.00');
    expect(res.breakdown.grandTotal).toBe('156.47');
  });

  it('computes UTGST for Union Territories and exempts foreign currencies', () => {
    const utRes = calculationService.calculate({
      companyStateCode: '04',
      placeOfSupplyCode: '04',
      currencyCode: 'INR',
      isReverseCharge: false,
      supportsGst: true,
      invoiceDiscountType: 'NONE',
      invoiceDiscountValue: 0,
      additionalCharges: 0,
      roundingMode: 'HALF_UP',
      items: [{ itemName: 'UT Item', hsnSac: '9983', quantity: 2, unit: 'NOS', unitPrice: 500, gstRate: 18 }],
    });
    expect(utRes.breakdown.taxMode).toBe('INTRA_STATE_CGST_UTGST');
    expect(utRes.breakdown.cgstAmount).toBe('90.00');
    expect(utRes.breakdown.utgstAmount).toBe('90.00');

    const usdRes = calculationService.calculate({
      companyStateCode: '29',
      placeOfSupplyCode: '27',
      currencyCode: 'USD',
      isReverseCharge: false,
      supportsGst: true,
      invoiceDiscountType: 'NONE',
      invoiceDiscountValue: 0,
      additionalCharges: 0,
      roundingMode: 'NONE',
      items: [{ itemName: 'Export Service', hsnSac: '9983', quantity: 1, unit: 'HRS', unitPrice: 1000, gstRate: 18 }],
    });
    expect(usdRes.breakdown.taxMode).toBe('EXEMPT_OR_ZERO');
    expect(usdRes.breakdown.totalTaxAmount).toBe('0.00');
    expect(usdRes.breakdown.grandTotal).toBe('1000.00');
  });

  it('rejects invalid quantities, rates, and arbitrary JavaScript in formulas', () => {
    expect(() =>
      calculationService.calculate({
        companyStateCode: '29',
        placeOfSupplyCode: '29',
        currencyCode: 'INR',
        isReverseCharge: false,
        supportsGst: true,
        invoiceDiscountType: 'NONE',
        invoiceDiscountValue: 0,
        additionalCharges: 0,
        roundingMode: 'HALF_UP',
        items: [{ itemName: 'Bad', hsnSac: '9983', quantity: -1, unit: 'NOS', unitPrice: 100 }],
      })
    ).toThrow(/quantity must be positive/i);

    expect(validateSafeFormula('process.exit(1)').valid).toBe(false);
    expect(validateSafeFormula('require("fs")').valid).toBe(false);
    expect(validateSafeFormula('eval("1+1")').valid).toBe(false);
    expect(evaluateSafeFormula('ROUND(IF(taxableAmount > 1000, taxableAmount * 0.02, 0), 2)', { taxableAmount: 2500 }).toNumber()).toBe(50);
    expect(amountToIndianWords(125430.5)).toContain('One Lakh Twenty Five Thousand Four Hundred Thirty and Fifty Paise');
  });
});
