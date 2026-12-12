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
    isDeleted: false,
    createdAt: '',
    updatedAt: '',
    archivedAt: isArchived ? '' : null,
    deletedAt: null,
    balanceCentavos,
  };
}

describe('calculateFinancialSummary', () => {
  it('matches the independent category example without double counting cash', () => {
    const summary = calculateFinancialSummary([
      account('bank', 257109, 'CURRENT', 'TRADITIONAL_BANK'),
      account('cash', 100200, 'PHYSICAL_CASH', 'PHYSICAL_CASH'),
    ]);

    expect(summary).toMatchObject({
      currentCentavos: 257109,
      savingsCentavos: 0,
      physicalCashCentavos: 100200,
      overallCentavos: 357309,
    });
  });

  it('keeps current, savings, and physical cash independent in the total', () => {
    const summary = calculateFinancialSummary([
      account('cash', 7000, 'PHYSICAL_CASH', 'PHYSICAL_CASH'),
      account('bank', 5000, 'CURRENT', 'TRADITIONAL_BANK'),
      account('savings', 8000, 'SAVINGS'),
      account('archived', 2000, 'PHYSICAL_CASH', 'PHYSICAL_CASH', true),
    ]);

    expect(summary).toEqual({
      overallCentavos: 20000,
      currentCentavos: 5000,
      savingsCentavos: 8000,
      physicalCashCentavos: 7000,
      accountCount: 3,
    });
    expect(summary.overallCentavos).toBe(
      summary.currentCentavos + summary.savingsCentavos + summary.physicalCashCentavos,
    );
  });

  it('returns zero totals for no active accounts', () => {
    expect(calculateFinancialSummary([]).overallCentavos).toBe(0);
  });

  it('excludes deleted account balances from active dashboard totals', () => {
    const deleted = { ...account('deleted', 15_000, 'CURRENT'), isDeleted: true };
    const active = account('active', 4_500, 'SAVINGS');
    expect(calculateFinancialSummary([deleted, active])).toMatchObject({
      overallCentavos: 4_500,
      savingsCentavos: 4_500,
      accountCount: 1,
    });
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
