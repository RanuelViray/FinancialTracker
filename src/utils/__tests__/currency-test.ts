import { formatCentavos, parseMoneyToCentavos } from '@/utils/currency';

describe('Philippine peso centavo helpers', () => {
  it.each([
    ['0', 0],
    ['1', 100],
    ['1.2', 120],
    ['1.20', 120],
    ['1.05', 105],
    ['90071992547409.91', Number.MAX_SAFE_INTEGER],
  ])('parses %s to integer centavos', (value, expected) => {
    expect(parseMoneyToCentavos(value)).toBe(expected);
  });

  it.each(['', '-1', '+1', '1.234', '1,000.00', '90071992547409.92'])(
    'rejects invalid or unsafe amount %s',
    (value) => {
      expect(parseMoneyToCentavos(value)).toBeNull();
    },
  );

  it.each([
    [0, '₱0.00'],
    [125050, '₱1,250.50'],
    [2500000, '₱25,000.00'],
    [-105, '-₱1.05'],
  ])('formats %s centavos as %s', (amount, expected) => {
    expect(formatCentavos(amount)).toBe(expected);
  });

  it('rejects fractional centavo values and unsafe integers', () => {
    expect(() => formatCentavos(1.5)).toThrow(RangeError);
    expect(() => formatCentavos(Number.MAX_SAFE_INTEGER + 1)).toThrow(RangeError);
  });
});
