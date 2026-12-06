import * as Crypto from 'expo-crypto';
import type { SQLiteDatabase } from 'expo-sqlite';

import {
  recordFinancialTransaction,
  updateFinancialTransactionRecord,
  voidFinancialTransactionRecord,
} from '@/repositories/transaction-repository';
import {
  ADD_CATEGORIES,
  SUBTRACT_CATEGORIES,
  type FinancialTransactionDraft,
  type TransactionCategory,
} from '@/types/finance';

export type TransactionDraftErrors = Partial<
  Record<'account' | 'destination' | 'amount' | 'occurredAt' | 'category' | 'note', string>
>;

function isCategoryForOperation(
  type: FinancialTransactionDraft['type'],
  category: TransactionCategory | null | undefined,
): boolean {
  if (category == null) {
    return true;
  }
  if (type === 'ADD') {
    return (ADD_CATEGORIES as readonly string[]).includes(category);
  }
  if (type === 'SUBTRACT') {
    return (SUBTRACT_CATEGORIES as readonly string[]).includes(category);
  }
  return false;
}

export function validateTransactionDraft(
  draft: FinancialTransactionDraft,
  now = new Date(),
): TransactionDraftErrors {
  const errors: TransactionDraftErrors = {};
  if (!draft.accountId.trim()) {
    errors.account = 'Choose an account.';
  }
  if (draft.type === 'TRANSFER') {
    if (!draft.relatedAccountId?.trim()) {
      errors.destination = 'Choose a destination account.';
    } else if (draft.relatedAccountId === draft.accountId) {
      errors.destination = 'Choose a different destination account.';
    }
  } else if (draft.relatedAccountId) {
    errors.destination = 'Only transfers can have a destination account.';
  }
  if (
    draft.amountCentavos == null ||
    !Number.isSafeInteger(draft.amountCentavos) ||
    draft.amountCentavos <= 0
  ) {
    errors.amount = 'Enter an amount greater than zero within the supported range.';
  }
  if (
    !(draft.occurredAt instanceof Date) ||
    !Number.isFinite(draft.occurredAt.getTime())
  ) {
    errors.occurredAt = 'Choose a valid transaction date and time.';
  } else if (draft.occurredAt.getTime() > now.getTime()) {
    errors.occurredAt = 'Future-dated transactions are not allowed.';
  }
  if (!isCategoryForOperation(draft.type, draft.category)) {
    errors.category = 'Choose a category valid for this transaction.';
  }
  if ((draft.note?.length ?? 0) > 500) {
    errors.note = 'Notes must be 500 characters or fewer.';
  }
  return errors;
}

export async function createFinancialTransaction(
  db: SQLiteDatabase,
  draft: FinancialTransactionDraft,
): Promise<void> {
  const errors = validateTransactionDraft(draft);
  if (Object.keys(errors).length > 0) {
    throw new Error(Object.values(errors)[0]);
  }
  if (draft.amountCentavos == null || !Number.isSafeInteger(draft.amountCentavos)) {
    throw new Error('Enter a valid transaction amount.');
  }

  await recordFinancialTransaction(db, {
    id: Crypto.randomUUID(),
    type: draft.type,
    accountId: draft.accountId,
    relatedAccountId: draft.type === 'TRANSFER' ? draft.relatedAccountId ?? null : null,
    amountCentavos: draft.amountCentavos,
    occurredAt: draft.occurredAt.toISOString(),
    createdAt: new Date().toISOString(),
    category: draft.type === 'TRANSFER' ? null : draft.category ?? null,
    note: draft.note?.trim() || null,
  });
}

export async function editFinancialTransaction(
  db: SQLiteDatabase,
  transactionId: string,
  draft: FinancialTransactionDraft,
): Promise<void> {
  const errors = validateTransactionDraft(draft);
  if (Object.keys(errors).length > 0) {
    throw new Error(Object.values(errors)[0]);
  }
  if (draft.amountCentavos == null || !Number.isSafeInteger(draft.amountCentavos)) {
    throw new Error('Enter a valid transaction amount.');
  }

  const updatedAt = new Date().toISOString();
  await updateFinancialTransactionRecord(db, transactionId, {
    type: draft.type,
    accountId: draft.accountId,
    relatedAccountId: draft.type === 'TRANSFER' ? draft.relatedAccountId ?? null : null,
    amountCentavos: draft.amountCentavos,
    occurredAt: draft.occurredAt.toISOString(),
    category: draft.type === 'TRANSFER' ? null : draft.category ?? null,
    note: draft.note?.trim() || null,
    updatedAt,
    revisionId: Crypto.randomUUID(),
  });
}

export async function deleteFinancialTransaction(
  db: SQLiteDatabase,
  transactionId: string,
): Promise<void> {
  const timestamp = new Date().toISOString();
  await voidFinancialTransactionRecord(
    db,
    transactionId,
    Crypto.randomUUID(),
    timestamp,
  );
}
