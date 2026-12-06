export const TRANSACTION_TIME_ZONE = 'Asia/Manila';
const MANILA_UTC_OFFSET_MILLISECONDS = 8 * 60 * 60 * 1000;

export type ManilaCalendarMonth = {
  year: number;
  month: number;
};

function asDate(value: string | Date): Date {
  const date = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(date.getTime())) {
    throw new RangeError('Transaction date must be valid.');
  }
  return date;
}

export function formatTransactionDateTime(value: string | Date): string {
  return new Intl.DateTimeFormat('en-PH', {
    timeZone: TRANSACTION_TIME_ZONE,
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(asDate(value));
}

export function formatTransactionDate(value: string | Date): string {
  return new Intl.DateTimeFormat('en-PH', {
    timeZone: TRANSACTION_TIME_ZONE,
    dateStyle: 'medium',
  }).format(asDate(value));
}

export function formatTransactionTime(value: string | Date): string {
  return new Intl.DateTimeFormat('en-PH', {
    timeZone: TRANSACTION_TIME_ZONE,
    timeStyle: 'short',
  }).format(asDate(value));
}

export function getManilaMonthKey(value: string | Date): string {
  return getManilaDateKey(value).slice(0, 7);
}

export function getManilaDateKey(value: string | Date): string {
  const parts = new Intl.DateTimeFormat('en-PH', {
    timeZone: TRANSACTION_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(asDate(value));
  const year = parts.find((part) => part.type === 'year')?.value;
  const month = parts.find((part) => part.type === 'month')?.value;
  const day = parts.find((part) => part.type === 'day')?.value;
  if (!year || !month || !day) {
    throw new Error('Unable to determine the transaction date in Asia/Manila.');
  }
  return `${year.padStart(4, '0')}-${month}-${day}`;
}

function utcMonthStart(year: number, month: number): Date {
  const date = new Date(0);
  date.setUTCHours(0, 0, 0, 0);
  date.setUTCFullYear(year, month - 1, 1);
  return date;
}

export function getManilaMonthRange(
  year: number,
  month: number,
): { startInclusive: string; endExclusive: string } {
  if (!Number.isInteger(year) || year < 1 || year > 9999) {
    throw new RangeError('Reporting year must be between 1 and 9999.');
  }
  if (!Number.isInteger(month) || month < 1 || month > 12) {
    throw new RangeError('Reporting month must be between 1 and 12.');
  }

  const start = utcMonthStart(year, month).getTime() - MANILA_UTC_OFFSET_MILLISECONDS;
  const end = utcMonthStart(year, month + 1).getTime() - MANILA_UTC_OFFSET_MILLISECONDS;
  return {
    startInclusive: new Date(start).toISOString(),
    endExclusive: new Date(end).toISOString(),
  };
}

export function getCurrentManilaMonth(value = new Date()): ManilaCalendarMonth {
  const key = getManilaMonthKey(value);
  const [yearText, monthText] = key.split('-');
  return { year: Number(yearText), month: Number(monthText) };
}

export function shiftManilaMonth(
  month: ManilaCalendarMonth,
  amount: number,
): ManilaCalendarMonth {
  if (
    !Number.isInteger(month.year) ||
    month.year < 1 ||
    month.year > 9999 ||
    !Number.isInteger(month.month) ||
    month.month < 1 ||
    month.month > 12 ||
    !Number.isInteger(amount)
  ) {
    throw new RangeError('A valid month and whole-month adjustment are required.');
  }

  const absoluteMonth = month.year * 12 + month.month - 1 + amount;
  const year = Math.floor(absoluteMonth / 12);
  if (year < 1 || year > 9999) {
    throw new RangeError('The selected month is outside the supported calendar range.');
  }
  return { year, month: absoluteMonth - year * 12 + 1 };
}

export function isFutureManilaMonth(
  month: ManilaCalendarMonth,
  now = new Date(),
): boolean {
  const current = getCurrentManilaMonth(now);
  return month.year > current.year || (month.year === current.year && month.month > current.month);
}

export function formatManilaMonth(month: ManilaCalendarMonth): string {
  if (
    !Number.isInteger(month.year) ||
    month.year < 1 ||
    month.year > 9999 ||
    !Number.isInteger(month.month) ||
    month.month < 1 ||
    month.month > 12
  ) {
    throw new RangeError('A valid reporting month is required.');
  }
  const displayDate = utcMonthStart(month.year, month.month);
  displayDate.setUTCDate(15);
  return new Intl.DateTimeFormat('en-PH', {
    timeZone: 'UTC',
    month: 'long',
    year: 'numeric',
  }).format(displayDate);
}

export function mergeDateTimeSelection(
  current: Date,
  selected: Date,
  mode: 'date' | 'time',
): Date {
  const merged = new Date(current);
  if (mode === 'date') {
    merged.setFullYear(selected.getFullYear(), selected.getMonth(), selected.getDate());
  } else {
    merged.setHours(selected.getHours(), selected.getMinutes(), 0, 0);
  }
  return merged;
}
