/**
 * Timezone-safe date-only (YYYY-MM-DD) helpers and Tour Operator booking date validation.
 */

export function getLocalTodayDateOnly(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function normalizeDateOnly(value: unknown): string | null {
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

export function addDaysDateOnly(isoDate: string, days: number): string | null {
  const normalized = normalizeDateOnly(isoDate);
  if (!normalized) return null;
  const [y, m, d] = normalized.split('-').map(Number);
  const utc = new Date(Date.UTC(y, m - 1, d + days));
  return utc.toISOString().slice(0, 10);
}

export function formatDdMmYyyy(isoDate: string): string {
  const normalized = normalizeDateOnly(isoDate);
  if (!normalized) return isoDate;
  const [y, m, d] = normalized.split('-');
  return `${d}/${m}/${y}`;
}

export function computeTourOperatorDateBounds(
  invoiceDate: string,
  travelDepartureDate?: unknown
): { minDepartureDate: string; minReturnDate: string } {
  const inv = normalizeDateOnly(invoiceDate) || '';
  const dep = normalizeDateOnly(travelDepartureDate);
  const afterInv = inv ? addDaysDateOnly(inv, 1) || '' : '';
  const afterDep = dep ? addDaysDateOnly(dep, 1) || '' : '';
  const minReturnDate = [afterInv, afterDep].filter(Boolean).sort().pop() || '';
  return {
    minDepartureDate: inv,
    minReturnDate,
  };
}

export function validateTourOperatorBookingDates(params: {
  invoiceDate: string;
  dynamicValues: Record<string, unknown>;
}): Record<string, string> {
  const errors: Record<string, string> = {};
  const inv = normalizeDateOnly(params.invoiceDate);
  if (!inv) {
    return errors;
  }

  const rawDep = params.dynamicValues.travel_departure_date;
  const hasDep = typeof rawDep === 'string' && rawDep.trim() !== '';
  const dep = hasDep ? normalizeDateOnly(rawDep) : null;

  if (hasDep && !dep) {
    errors.travel_departure_date = 'Enter a valid Travel Departure date.';
  } else if (dep && dep < inv) {
    errors.travel_departure_date = `Travel Departure cannot be earlier than Invoice Date (${formatDdMmYyyy(inv)}).`;
  }

  const rawRet = params.dynamicValues.return_date;
  const hasRet = typeof rawRet === 'string' && rawRet.trim() !== '';
  const ret = hasRet ? normalizeDateOnly(rawRet) : null;

  if (hasRet && !ret) {
    errors.return_date = 'Enter a valid Return Date.';
  } else if (ret) {
    if (ret <= inv) {
      errors.return_date = `Return Date must be after Invoice Date (${formatDdMmYyyy(inv)}). Please select a valid date.`;
    } else if (dep && ret <= dep) {
      errors.return_date = `Return Date must be after Travel Departure (${formatDdMmYyyy(dep)}). Please select a valid date.`;
    }
  }

  return errors;
}
