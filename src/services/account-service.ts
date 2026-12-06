import * as Crypto from 'expo-crypto';
import type { SQLiteDatabase } from 'expo-sqlite';

import {
  archiveZeroBalanceAccount,
  createAccountWithOpeningBalance,
  restoreArchivedAccount,
  updateAccountMetadata,
} from '@/repositories/account-repository';
import type { Account, AccountDraft } from '@/types/finance';

export type AccountDraftErrors = Partial<
  Record<'name' | 'accountType' | 'classification' | 'initialBalance' | 'color' | 'icon', string>
>;

const validIcons = new Set(['wallet', 'bank', 'cash', 'card']);

export function validateAccountDraft(
  draft: AccountDraft,
  requireInitialBalance = true,
): AccountDraftErrors {
  const errors: AccountDraftErrors = {};
  const name = draft.name.trim();

  if (!name) {
    errors.name = 'Enter an account name.';
  } else if (name.length > 80) {
    errors.name = 'Account names must be 80 characters or fewer.';
  }
  if (!draft.accountType) {
    errors.accountType = 'Choose an account type.';
  }
  if (!draft.classification) {
    errors.classification = 'Choose Current or Savings.';
  }
  if (
    requireInitialBalance &&
    (draft.initialBalanceCentavos == null ||
      !Number.isSafeInteger(draft.initialBalanceCentavos) ||
      draft.initialBalanceCentavos < 0)
  ) {
    errors.initialBalance = 'Enter a non-negative amount with up to two decimal places.';
  }
  if (!/^#[0-9A-Fa-f]{6}$/.test(draft.color)) {
    errors.color = 'Choose a valid account color.';
  }
  if (draft.icon !== null && !validIcons.has(draft.icon)) {
    errors.icon = 'Choose a supported account icon.';
  }

  return errors;
}

function assertValidDraft(draft: AccountDraft, requireInitialBalance: boolean): void {
  const errors = validateAccountDraft(draft, requireInitialBalance);
  if (Object.keys(errors).length > 0) {
    throw new Error(Object.values(errors)[0]);
  }
}

export async function createAccount(db: SQLiteDatabase, draft: AccountDraft): Promise<Account> {
  assertValidDraft(draft, true);
  if (!draft.accountType || !draft.classification || draft.initialBalanceCentavos == null) {
    throw new Error('Account details are incomplete.');
  }

  const timestamp = new Date().toISOString();
  const account: Account = {
    id: Crypto.randomUUID(),
    name: draft.name.trim(),
    accountType: draft.accountType,
    classification: draft.classification,
    color: draft.color,
    icon: draft.icon,
    isArchived: false,
    createdAt: timestamp,
    updatedAt: timestamp,
    archivedAt: null,
    balanceCentavos: draft.initialBalanceCentavos,
  };

  await createAccountWithOpeningBalance(db, {
    ...account,
    openingTransactionId: Crypto.randomUUID(),
    initialBalanceCentavos: draft.initialBalanceCentavos,
  });
  return account;
}

export async function editAccount(
  db: SQLiteDatabase,
  accountId: string,
  draft: AccountDraft,
): Promise<void> {
  assertValidDraft(draft, false);
  if (!draft.accountType || !draft.classification) {
    throw new Error('Account details are incomplete.');
  }

  await updateAccountMetadata(db, {
    id: accountId,
    name: draft.name.trim(),
    accountType: draft.accountType,
    classification: draft.classification,
    color: draft.color,
    icon: draft.icon,
    updatedAt: new Date().toISOString(),
  });
}

export async function archiveAccount(db: SQLiteDatabase, accountId: string): Promise<void> {
  const timestamp = new Date().toISOString();
  await archiveZeroBalanceAccount(db, accountId, timestamp);
}

export async function restoreAccount(db: SQLiteDatabase, accountId: string): Promise<void> {
  await restoreArchivedAccount(db, accountId, new Date().toISOString());
}
