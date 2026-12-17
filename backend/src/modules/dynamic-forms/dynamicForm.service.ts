import { z } from 'zod';
import type { VisibilityCondition, VisibilityRule } from '../../shared/contracts.js';
import { getPrisma } from '../../db/prisma.js';
import { NotFoundError, ValidationError } from '../../shared/errors.js';
import { calculationService, type RawLineItemInput, type TransactionTaxType } from '../calculations/calculation.service.js';
import { companyService } from '../company/company.service.js';

const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/;

function evalCond(cond: VisibilityCondition, values: Record<string, unknown>): boolean {
  const current = values[cond.field];
  switch (cond.op) {
    case 'eq':
      return current === cond.value;
    case 'neq':
      return current !== cond.value;
    case 'in':
      return Array.isArray(cond.value) && cond.value.includes(current);
    case 'gt':
      return Number(current) > Number(cond.value);
    case 'lt':
      return Number(current) < Number(cond.value);
    case 'isEmpty':
      return current === undefined || current === null || current === '';
    case 'isNotEmpty':
      return !(current === undefined || current === null || current === '');
    default:
      return true;
  }
}

export function evaluateVisibilityRule(
  rule: VisibilityRule | null | undefined,
  values: Record<string, unknown>
): boolean {
  if (!rule || !Array.isArray(rule.conditions) || rule.conditions.length === 0) return true;
  return rule.operator === 'OR'
    ? rule.conditions.some((c) => evalCond(c, values))
    : rule.conditions.every((c) => evalCond(c, values));
}

export const dynamicFormService = {
  async getFormSchema(templateId: string) {
    const prisma = await getPrisma();
    const tmpl = await prisma.template.findFirst({
      where: { id: templateId, deletedAt: null },
      include: { category: true },
    });
    if (!tmpl) throw new NotFoundError('Template not found');

    const versionId = tmpl.activeVersionId;
    const version = versionId
      ? await prisma.templateVersion.findUnique({
          where: { id: versionId },
          include: {
            sections: { orderBy: { displayOrder: 'asc' } },
            fields: { orderBy: { displayOrder: 'asc' } },
            calculations: { orderBy: { executionOrder: 'asc' } },
            mappings: true,
          },
        })
      : await prisma.templateVersion.findFirst({
          where: { templateId: tmpl.id },
          orderBy: { versionNumber: 'desc' },
          include: {
            sections: { orderBy: { displayOrder: 'asc' } },
            fields: { orderBy: { displayOrder: 'asc' } },
            calculations: { orderBy: { executionOrder: 'asc' } },
            mappings: true,
          },
        });

    if (!version) throw new NotFoundError('Template version not found');
    const company = await companyService.getProfile();

    return {
      templateId: tmpl.id,
      templateCode: tmpl.code,
      name: tmpl.name,
      category: tmpl.category.code,
      versionId: version.id,
      versionNumber: version.versionNumber,
      status: version.status,
      supportsGst: tmpl.supportsGst,
      defaultCurrency: tmpl.defaultCurrency,
      paperSize: tmpl.paperSize,
      sections: version.sections,
      fields: version.fields,
      calculations: version.calculations,
      companyAutofill: {
        companyName: company.companyName,
        gstin: company.gstin,
        stateCode: company.stateCode,
        stateName: company.stateName,
        bankDetails: company.bankDetails,
        upiId: company.upiId,
      },
    };
  },

  async validateDynamicInput(
    templateVersionId: string,
    values: Record<string, unknown>,
    mode: 'DRAFT' | 'FINAL'
  ): Promise<{ valid: boolean; errors: Array<{ field: string; message: string }> }> {
    const prisma = await getPrisma();
    const fields = await prisma.templateField.findMany({
      where: { templateVersionId },
      orderBy: { displayOrder: 'asc' },
    });

    const errors: Array<{ field: string; message: string }> = [];

    for (const field of fields) {
      if (field.fieldType === 'calculated' || field.fieldType === 'hidden' || field.fieldType === 'repeater') {
        continue;
      }
      const visRule = field.visibilityRule as VisibilityRule | null;
      if (!evaluateVisibilityRule(visRule, values)) continue;

      const reqRule = field.requiredRule as VisibilityRule | null;
      const isRequired =
        mode === 'FINAL' &&
        (field.isRequired || (reqRule ? evaluateVisibilityRule(reqRule, values) : false));

      const val = values[field.fieldKey];
      const isEmpty =
        val === undefined ||
        val === null ||
        (typeof val === 'string' && val.trim() === '');

      if (isRequired && isEmpty) {
        errors.push({ field: field.fieldKey, message: `${field.label} is required` });
        continue;
      }
      if (isEmpty) continue;

      if (field.fieldType === 'email' && typeof val === 'string') {
        if (!z.string().email().safeParse(val).success) {
          errors.push({ field: field.fieldKey, message: `${field.label} must be a valid email` });
        }
      }

      if (field.fieldType === 'gstin' && typeof val === 'string') {
        if (!GSTIN_REGEX.test(val.trim().toUpperCase())) {
          errors.push({ field: field.fieldKey, message: `${field.label} must be a valid 15-character GSTIN` });
        }
      }

      if (field.fieldType === 'pan' && typeof val === 'string') {
        if (!PAN_REGEX.test(val.trim().toUpperCase())) {
          errors.push({ field: field.fieldKey, message: `${field.label} must be a valid 10-character PAN` });
        }
      }

      const rules = (field.validationRules as Record<string, unknown> | null) || {};
      if (field.fieldType === 'number') {
        const num = Number(val);
        if (Number.isNaN(num)) {
          errors.push({ field: field.fieldKey, message: `${field.label} must be a number` });
        } else {
          if (typeof rules.min === 'number' && num < rules.min) {
            errors.push({ field: field.fieldKey, message: `${field.label} must be >= ${rules.min}` });
          }
          if (typeof rules.max === 'number' && num > rules.max) {
            errors.push({ field: field.fieldKey, message: `${field.label} must be <= ${rules.max}` });
          }
        }
      }
    }

    if (errors.length > 0 && mode === 'FINAL') {
      throw new ValidationError(errors[0].message, errors);
    }

    return { valid: errors.length === 0, errors };
  },

  async calculateForTemplate(
    templateId: string,
    payload: {
      placeOfSupplyCode?: string;
      taxType?: TransactionTaxType;
      targetInclusiveGrandTotal?: number | null;
      currencyCode?: string;
      isReverseCharge?: boolean;
      invoiceDiscountType?: 'NONE' | 'FIXED' | 'PERCENT';
      invoiceDiscountValue?: number;
      additionalCharges?: number;
      items: RawLineItemInput[];
    }
  ) {
    const prisma = await getPrisma();
    const tmpl = await prisma.template.findFirst({ where: { id: templateId, deletedAt: null } });
    if (!tmpl) throw new NotFoundError('Template not found');

    const company = await companyService.getProfile();
    const version = tmpl.activeVersionId
      ? await prisma.templateVersion.findUnique({
          where: { id: tmpl.activeVersionId },
          include: { calculations: { orderBy: { executionOrder: 'asc' } } },
        })
      : null;

    const roundingMode =
      ((company.invoiceDefaults as Record<string, unknown>)?.roundingMode as
        | 'HALF_UP'
        | 'CEIL'
        | 'FLOOR'
        | 'NONE') || 'HALF_UP';

    return calculationService.calculate({
      companyStateCode: company.stateCode,
      placeOfSupplyCode: payload.placeOfSupplyCode || company.stateCode,
      taxType: payload.taxType,
      targetInclusiveGrandTotal: payload.targetInclusiveGrandTotal,
      currencyCode: payload.currencyCode || tmpl.defaultCurrency,
      isReverseCharge: Boolean(payload.isReverseCharge),
      supportsGst: tmpl.supportsGst,
      invoiceDiscountType: payload.invoiceDiscountType || 'NONE',
      invoiceDiscountValue: payload.invoiceDiscountValue ?? 0,
      additionalCharges: payload.additionalCharges ?? 0,
      roundingMode,
      items: payload.items,
      customCalculations: version?.calculations ?? [],
    });
  },
};
