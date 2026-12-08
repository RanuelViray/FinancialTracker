import type { FinancialTransactionType } from '@/types/finance';
import { parseMoneyToCentavos } from '@/utils/currency';

export function isValidTransactionAmount(value: string): boolean {
  const amountCentavos = parseMoneyToCentavos(value);
  return amountCentavos !== null && amountCentavos > 0;
}

export function canSubmitTransactionForm({
  operation,
  amount,
  sourceAccountId,
  destinationAccountId,
  saving,
}: {
  operation: FinancialTransactionType;
  amount: string;
  sourceAccountId: string;
  destinationAccountId: string;
  saving: boolean;
}): boolean {
  if (saving || !isValidTransactionAmount(amount) || !sourceAccountId) {
    return false;
  }

  return operation !== 'TRANSFER' || Boolean(destinationAccountId && destinationAccountId !== sourceAccountId);
}
