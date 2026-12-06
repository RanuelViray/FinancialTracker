import {
  formatManilaMonth,
  formatTransactionDateTime,
  getCurrentManilaMonth,
  getManilaDateKey,
  getManilaMonthRange,
  getManilaMonthKey,
  isFutureManilaMonth,
  mergeDateTimeSelection,
  shiftManilaMonth,
} from '@/utils/transaction-date';

describe('transaction date utilities', () => {
  it('groups UTC timestamps by their Asia/Manila calendar month', () => {
    expect(getManilaMonthKey('2025-01-31T15:59:00.000Z')).toBe('2025-01');
    expect(getManilaMonthKey('2025-01-31T16:00:00.000Z')).toBe('2025-02');
  });

  it('uses inclusive Manila month starts and exclusive month ends across year boundaries', () => {
    const december = getManilaMonthRange(2026, 12);
    expect(december).toEqual({
      startInclusive: '2026-11-30T16:00:00.000Z',
      endExclusive: '2026-12-31T16:00:00.000Z',
    });
    expect(getManilaMonthKey(december.startInclusive)).toBe('2026-12');
    expect(getManilaMonthKey(december.endExclusive)).toBe('2027-01');
    expect(getManilaDateKey(december.startInclusive)).toBe('2026-12-01');
  });

  it('handles leap-year February and validates reporting periods', () => {
    expect(getManilaMonthRange(2024, 2)).toEqual({
      startInclusive: '2024-01-31T16:00:00.000Z',
      endExclusive: '2024-02-29T16:00:00.000Z',
    });
    expect(() => getManilaMonthRange(2026, 13)).toThrow('between 1 and 12');
    expect(() => getManilaMonthRange(0, 1)).toThrow('between 1 and 9999');
  });

  it('moves between months and prevents future reporting periods', () => {
    const december = { year: 2026, month: 12 };
    expect(shiftManilaMonth(december, 1)).toEqual({ year: 2027, month: 1 });
    expect(shiftManilaMonth({ year: 2027, month: 1 }, -1)).toEqual(december);
    expect(getCurrentManilaMonth(new Date('2026-12-31T16:00:00.000Z'))).toEqual({
      year: 2027,
      month: 1,
    });
    expect(isFutureManilaMonth({ year: 2027, month: 1 }, new Date('2026-12-06T00:00:00.000Z')))
      .toBe(true);
    expect(formatManilaMonth(december)).toContain('December');
  });

  it('formats transaction timestamps in Asia/Manila', () => {
    const formatted = formatTransactionDateTime('2025-01-31T16:00:00.000Z');
    expect(formatted).toContain('Feb');
    expect(formatted).toContain('1, 2025');
  });

  it('preserves the other half of the selected local date and time', () => {
    const current = new Date(2025, 0, 10, 14, 25, 30, 500);
    const newDate = mergeDateTimeSelection(current, new Date(2025, 1, 3, 8, 0), 'date');
    const newTime = mergeDateTimeSelection(newDate, new Date(2025, 0, 1, 9, 45), 'time');

    expect([
      newTime.getFullYear(),
      newTime.getMonth(),
      newTime.getDate(),
      newTime.getHours(),
      newTime.getMinutes(),
      newTime.getSeconds(),
      newTime.getMilliseconds(),
    ]).toEqual([2025, 1, 3, 9, 45, 0, 0]);
  });
});
