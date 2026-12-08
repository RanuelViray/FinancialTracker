import type { FinancialTransactionDraft, TransactionHistoryRecord } from '@/types/finance';
import { projectTransactionBalance } from '@/utils/transaction-preview';

const transactionBase: Omit<TransactionHistoryRecord, 'type' | 'accountId' | 'relatedAccountId' | 'amountCentavos'> = {
  id: 'transaction-1',
  accountName: 'Current',
  relatedAccountName: null,
  occurredAt: '2026-01-10T12:00:00.000Z',
  createdAt: '2026-01-10T12:00:00.000Z',
  updatedAt: null,
  voidedAt: null,
  category: null,
  note: null,
};

function draft(
  type: FinancialTransactionDraft['type'],
  accountId: string,
  amountCentavos: number | null,
  relatedAccountId: string | null = null,
): FinancialTransactionDraft {
  return {
    type,
    accountId,
    relatedAccountId,
    amountCentavos,
    occurredAt: new Date('2026-01-10T12:00:00.000Z'),
    category: null,
    note: null,
  };
}

describe('transaction balance preview', () => {
  it('projects a new addition using integer centavos', () => {
    expect(projectTransactionBalance(10_000, 'account-a', draft('ADD', 'account-a', 2_501))).toBe(
      12_501,
    );
  });

  it('replaces the prior effect when editing a deduction', () => {
    const existing: TransactionHistoryRecord = {
      ...transactionBase,
      type: 'SUBTRACT',
      accountId: 'account-a',
      relatedAccountId: null,
      amountCentavos: 3_000,
    };

    expect(
      projectTransactionBalance(7_000, 'account-a', draft('SUBTRACT', 'account-a', 5_000), existing),
    ).toBe(5_000);
  });

  it('reverses and reapplies both sides of an edited transfer', () => {
    const existing: TransactionHistoryRecord = {
      ...transactionBase,
      type: 'TRANSFER',
      accountId: 'account-a',
      relatedAccountId: 'account-b',
      relatedAccountName: 'Savings',
      amountCentavos: 5_000,
    };
    const replacement = draft('TRANSFER', 'account-a', 2_000, 'account-b');

    expect(projectTransactionBalance(95_000, 'account-a', replacement, existing)).toBe(98_000);
    expect(projectTransactionBalance(25_000, 'account-b', replacement, existing)).toBe(22_000);
  });

  it('returns null for invalid amounts and unsafe projected totals', () => {
    expect(projectTransactionBalance(10_000, 'account-a', draft('ADD', 'account-a', null))).toBeNull();
    expect(
      projectTransactionBalance(Number.MAX_SAFE_INTEGER, 'account-a', draft('ADD', 'account-a', 1)),
    ).toBeNull();
  });
});
