import { formatVisibleCentavos, HIDDEN_AMOUNT } from '@/utils/privacy';

describe('sensitive amount formatting', () => {
  it('masks amounts consistently when balance visibility is disabled', () => {
    expect(formatVisibleCentavos(123456, true)).toBe(HIDDEN_AMOUNT);
    expect(formatVisibleCentavos(0, true)).toBe(HIDDEN_AMOUNT);
  });

  it('retains the PHP amount when visibility is enabled', () => {
    expect(formatVisibleCentavos(123456, false)).toBe('₱1,234.56');
  });
});
