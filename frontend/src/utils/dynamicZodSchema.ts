import { z } from 'zod';
import type { TemplateFieldConfig } from '@/types';
import { evaluateVisibilityRule } from './conditionEvaluator';

const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/;

export function validateDynamicFormValues(
  fields: TemplateFieldConfig[],
  values: Record<string, unknown>,
  mode: 'DRAFT' | 'FINAL'
): Record<string, string> {
  const errors: Record<string, string> = {};

  for (const field of fields) {
    if (field.fieldType === 'calculated' || field.fieldType === 'hidden' || field.fieldType === 'repeater') continue;
    const isVisible = evaluateVisibilityRule(field.visibilityRule, values);
    if (!isVisible) continue;

    const val = values[field.fieldKey];
    const isEffectivelyRequired =
      mode === 'FINAL' &&
      (field.isRequired || (field.requiredRule ? evaluateVisibilityRule(field.requiredRule, values) : false));

    const isEmpty =
      val === undefined ||
      val === null ||
      (typeof val === 'string' && val.trim() === '') ||
      (Array.isArray(val) && val.length === 0);

    if (isEffectivelyRequired && isEmpty) {
      errors[field.fieldKey] = `${field.label} is required`;
      continue;
    }

    if (isEmpty) continue;

    if (field.fieldType === 'email' && typeof val === 'string') {
      if (!z.string().email().safeParse(val).success) {
        errors[field.fieldKey] = 'Enter a valid email address';
      }
    }

    if (field.fieldType === 'phone' && typeof val === 'string') {
      if (!/^[+]?[0-9\s-]{8,15}$/.test(val.trim())) {
        errors[field.fieldKey] = 'Enter a valid phone number';
      }
    }

    if (field.fieldType === 'gstin' && typeof val === 'string') {
      if (!GSTIN_REGEX.test(val.trim().toUpperCase())) {
        errors[field.fieldKey] = 'Invalid 15-character GSTIN (e.g., 29ABCDE1234F1Z5)';
      }
    }

    if (field.fieldType === 'pan' && typeof val === 'string') {
      if (!PAN_REGEX.test(val.trim().toUpperCase())) {
        errors[field.fieldKey] = 'Invalid 10-character PAN (e.g., ABCDE1234F)';
      }
    }

    if (field.fieldType === 'number') {
      const num = Number(val);
      if (Number.isNaN(num)) {
        errors[field.fieldKey] = `${field.label} must be a valid number`;
      } else {
        if (field.validationRules?.min !== undefined && num < field.validationRules.min) {
          errors[field.fieldKey] = `${field.label} must be at least ${field.validationRules.min}`;
        }
        if (field.validationRules?.max !== undefined && num > field.validationRules.max) {
          errors[field.fieldKey] = `${field.label} must be at most ${field.validationRules.max}`;
        }
      }
    }

    if (typeof val === 'string' && field.validationRules) {
      if (field.validationRules.minLength && val.length < field.validationRules.minLength) {
        errors[field.fieldKey] = `Minimum ${field.validationRules.minLength} characters required`;
      }
      if (field.validationRules.maxLength && val.length > field.validationRules.maxLength) {
        errors[field.fieldKey] = `Maximum ${field.validationRules.maxLength} characters allowed`;
      }
      if (field.validationRules.pattern) {
        const regex = new RegExp(field.validationRules.pattern);
        if (!regex.test(val)) {
          errors[field.fieldKey] = `${field.label} format is invalid`;
        }
      }
    }
  }

  return errors;
}
