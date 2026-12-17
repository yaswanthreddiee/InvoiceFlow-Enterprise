import type { VisibilityCondition, VisibilityRule } from '@/types';

function evaluateCondition(cond: VisibilityCondition, values: Record<string, unknown>): boolean {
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
      return current === undefined || current === null || current === '' || (Array.isArray(current) && current.length === 0);
    case 'isNotEmpty':
      return !(current === undefined || current === null || current === '' || (Array.isArray(current) && current.length === 0));
    default:
      return true;
  }
}

export function evaluateVisibilityRule(
  rule: VisibilityRule | undefined,
  values: Record<string, unknown>
): boolean {
  if (!rule || rule.conditions.length === 0) return true;
  if (rule.operator === 'OR') {
    return rule.conditions.some((c) => evaluateCondition(c, values));
  }
  return rule.conditions.every((c) => evaluateCondition(c, values));
}
