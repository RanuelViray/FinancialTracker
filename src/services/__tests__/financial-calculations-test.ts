import { calculateFinancialSummary } from '@/services/financial-calculations';
import type { Account } from '@/types/finance';

function account(
  id: string,
  balanceCentavos: number,
  classification: Account['classification'],
  accountType: Account['accountType'] = 'OTHER',
  isArchived = false,
): Account {
  return {
    id,
    name: id,
    accountType,
    classification,
    color: '#14532D',
    icon: null,
    isArchived,
    createdAt: '',
    updatedAt: '',
    archivedAt: isArchived ? '' : null,
    balanceCentavos,
  };
}

describe('calculateFinancialSummary', () => {
  it('computes current, savings, overall, and physical cash once', () => {
    const summary = calculateFinancialSummary([
      account('cash', 7000, 'CURRENT', 'PHYSICAL_CASH'),
      account('savings', 8000, 'SAVINGS'),
      account('archived', 2000, 'CURRENT', 'PHYSICAL_CASH', true),
    ]);

    expect(summary).toEqual({
      overallCentavos: 15000,
      currentCentavos: 7000,
      savingsCentavos: 8000,
      physicalCashCentavos: 7000,
      accountCount: 2,
    });
    expect(summary.overallCentavos).toBe(summary.currentCentavos + summary.savingsCentavos);
  });

  it('returns zero totals for no active accounts', () => {
    expect(calculateFinancialSummary([]).overallCentavos).toBe(0);
  });

  it('rejects totals outside the safe integer range', () => {
    expect(() =>
      calculateFinancialSummary([
        account('one', Number.MAX_SAFE_INTEGER, 'CURRENT'),
        account('two', 1, 'SAVINGS'),
      ]),
    ).toThrow(RangeError);
  });
});
