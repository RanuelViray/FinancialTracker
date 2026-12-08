import type {
  FinancialTransactionDraft,
  TransactionHistoryRecord,
} from '@/types/finance';

function accountDelta(
  transaction: Pick<FinancialTransactionDraft, 'type' | 'accountId' | 'relatedAccountId' | 'amountCentavos'> | TransactionHistoryRecord,
  accountId: string,
): bigint {
  const amount = BigInt(transaction.amountCentavos ?? 0);

  if (transaction.accountId === accountId) {
    if (transaction.type === 'ADD' || transaction.type === 'OPENING_BALANCE') {
      return amount;
    }
    return -amount;
  }

  if (transaction.type === 'TRANSFER' && transaction.relatedAccountId === accountId) {
    return amount;
  }

  return 0n;
}

/** Projects the current account balance after replacing an existing transaction. */
export function projectTransactionBalance(
  currentBalanceCentavos: number,
  accountId: string,
  draft: FinancialTransactionDraft,
  existingTransaction?: TransactionHistoryRecord | null,
): number | null {
  if (
    !Number.isSafeInteger(currentBalanceCentavos) ||
    draft.amountCentavos === null ||
    !Number.isSafeInteger(draft.amountCentavos) ||
    draft.amountCentavos <= 0
  ) {
    return null;
  }

  let projected = BigInt(currentBalanceCentavos);
  if (existingTransaction) {
    projected -= accountDelta(existingTransaction, accountId);
  }
  projected += accountDelta(draft, accountId);

  if (projected > BigInt(Number.MAX_SAFE_INTEGER) || projected < BigInt(Number.MIN_SAFE_INTEGER)) {
    return null;
  }
  return Number(projected);
}
