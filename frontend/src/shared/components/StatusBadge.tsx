import React from 'react';
import { Chip, type ChipProps } from '@mui/material';

const STATUS_MAP: Record<string, { label: string; color: ChipProps['color'] }> = {
  DRAFT: { label: 'Draft', color: 'default' },
  FINALIZED: { label: 'Finalized', color: 'info' },
  ISSUED: { label: 'Issued', color: 'primary' },
  CANCELLED: { label: 'Cancelled / Void', color: 'error' },
  UNPAID: { label: 'Unpaid', color: 'warning' },
  PARTIALLY_PAID: { label: 'Partially Paid', color: 'info' },
  PAID: { label: 'Paid', color: 'success' },
  OVERDUE: { label: 'Overdue', color: 'error' },
  OVERPAID: { label: 'Overpaid', color: 'secondary' },
  PUBLISHED: { label: 'Published', color: 'success' },
  ARCHIVED: { label: 'Archived', color: 'default' },
  SUPERSEDED: { label: 'Superseded', color: 'default' },
  ACTIVE: { label: 'Active', color: 'success' },
  INACTIVE: { label: 'Inactive', color: 'error' },
  INVITED: { label: 'Invited', color: 'warning' },
};

export const StatusBadge: React.FC<{ status: string; size?: 'small' | 'medium' }> = ({
  status,
  size = 'small',
}) => {
  const cfg = STATUS_MAP[status] ?? { label: status, color: 'default' as const };
  return <Chip label={cfg.label} color={cfg.color} size={size} variant="outlined" sx={{ fontWeight: 600 }} />;
};
