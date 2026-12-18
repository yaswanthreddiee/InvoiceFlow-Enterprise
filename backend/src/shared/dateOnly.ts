/**
 * Timezone-safe date-only (YYYY-MM-DD) helpers and Tour Operator booking date validation.
 */

export function normalizeDateOnly(value: unknown): string | null {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString().slice(0, 10);
  }
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;

  let year: number;
  let month: number;
  let day: number;

  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})(?:T.*)?$/.exec(trimmed);
  if (isoMatch) {
    year = Number(isoMatch[1]);
    month = Number(isoMatch[2]);
    day = Number(isoMatch[3]);
  } else {
    const dmyMatch = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(trimmed);
    if (!dmyMatch) return null;
    day = Number(dmyMatch[1]);
    month = Number(dmyMatch[2]);
    year = Number(dmyMatch[3]);
  }

  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const utc = new Date(Date.UTC(year, month - 1, day));
  if (
    utc.getUTCFullYear() !== year ||
    utc.getUTCMonth() + 1 !== month ||
    utc.getUTCDate() !== day
  ) {
    return null;
  }

  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function formatDdMmYyyy(isoDate: string): string {
  const normalized = normalizeDateOnly(isoDate);
  if (!normalized) return isoDate;
  const [y, m, d] = normalized.split('-');
  return `${d}/${m}/${y}`;
}

export function validateTourOperatorBookingDates(params: {
  invoiceDate: string | Date;
  dynamicValues: Record<string, unknown>;
  requireDates?: boolean;
}): void {
  const inv = normalizeDateOnly(params.invoiceDate);
  if (!inv) {
    throw new Error('Invoice Date must be a valid calendar date.');
  }

  const rawDep = params.dynamicValues.travel_departure_date;
  const hasDep = typeof rawDep === 'string' && rawDep.trim() !== '';
  const dep = hasDep ? normalizeDateOnly(rawDep) : null;

  if (hasDep && !dep) {
    throw new Error('Travel Departure Date must be a valid calendar date.');
  }
  if (params.requireDates && !dep) {
    throw new Error('Travel Departure Date is required.');
  }
  if (dep && dep < inv) {
    throw new Error(
      `Travel Departure Date (${formatDdMmYyyy(dep)}) cannot be earlier than Invoice Date (${formatDdMmYyyy(inv)}).`
    );
  }

  const rawRet = params.dynamicValues.return_date;
  const hasRet = typeof rawRet === 'string' && rawRet.trim() !== '';
  const ret = hasRet ? normalizeDateOnly(rawRet) : null;

  if (hasRet && !ret) {
    throw new Error('Return Date must be a valid calendar date.');
  }
  if (params.requireDates && !ret) {
    throw new Error('Return Date is required.');
  }
  if (ret && ret <= inv) {
    throw new Error(
      `Return Date (${formatDdMmYyyy(ret)}) must be after Invoice Date (${formatDdMmYyyy(inv)}).`
    );
  }
  if (ret && dep && ret <= dep) {
    throw new Error(
      `Return Date (${formatDdMmYyyy(ret)}) must be after Travel Departure Date (${formatDdMmYyyy(dep)}).`
    );
  }
}
