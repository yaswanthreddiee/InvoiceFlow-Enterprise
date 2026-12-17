import { describe, expect, it } from 'vitest';
import type { TemplateFieldConfig } from '@/types';
import { evaluateVisibilityRule } from '@/utils/conditionEvaluator';
import { validateDynamicFormValues } from '@/utils/dynamicZodSchema';

describe('Conditional Visibility & Dynamic Validation', () => {
  it('evaluates AND/OR visibility predicates accurately', () => {
    expect(
      evaluateVisibilityRule(
        {
          operator: 'AND',
          conditions: [{ field: 'customer_registration_type', op: 'eq', value: 'BUSINESS' }],
        },
        { customer_registration_type: 'BUSINESS' }
      )
    ).toBe(true);

    expect(
      evaluateVisibilityRule(
        {
          operator: 'AND',
          conditions: [{ field: 'customer_registration_type', op: 'eq', value: 'BUSINESS' }],
        },
        { customer_registration_type: 'INDIVIDUAL' }
      )
    ).toBe(false);
  });

  it('skips required validation on hidden conditional fields and validates visible GSTIN', () => {
    const fields: TemplateFieldConfig[] = [
      {
        id: 'f1',
        sectionId: 's1',
        fieldKey: 'customer_type',
        label: 'Customer Type',
        fieldType: 'radio',
        isRequired: true,
        isReadOnly: false,
        includeInPdf: true,
        includeInCalc: false,
        displayOrder: 1,
      },
      {
        id: 'f2',
        sectionId: 's1',
        fieldKey: 'buyer_gstin',
        label: 'Buyer GSTIN',
        fieldType: 'gstin',
        isRequired: true,
        isReadOnly: false,
        includeInPdf: true,
        includeInCalc: false,
        displayOrder: 2,
        visibilityRule: {
          operator: 'AND',
          conditions: [{ field: 'customer_type', op: 'eq', value: 'BUSINESS' }],
        },
      },
    ];

    // Hidden GSTIN should not produce error for INDIVIDUAL
    const individualErrors = validateDynamicFormValues(fields, { customer_type: 'INDIVIDUAL' }, 'FINAL');
    expect(individualErrors.buyer_gstin).toBeUndefined();

    // Visible invalid GSTIN should produce error for BUSINESS
    const badGstinErrors = validateDynamicFormValues(
      fields,
      { customer_type: 'BUSINESS', buyer_gstin: 'BAD123' },
      'FINAL'
    );
    expect(badGstinErrors.buyer_gstin).toContain('Invalid 15-character GSTIN');
  });
});
