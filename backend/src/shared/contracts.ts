export interface VisibilityCondition {
  field: string;
  op: 'eq' | 'neq' | 'in' | 'gt' | 'lt' | 'isEmpty' | 'isNotEmpty';
  value?: unknown;
}

export interface VisibilityRule {
  operator: 'AND' | 'OR';
  conditions: VisibilityCondition[];
}
