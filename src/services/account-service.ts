import * as Crypto from 'expo-crypto';
import type { SQLiteDatabase } from 'expo-sqlite';
import type { PinVerification } from '@/services/local-pin';

import {
  archiveZeroBalanceAccount,
  createAccountWithOpeningBalance,
  softDeleteAccount,
  getAccountDeletionAssessment,
  restoreArchivedAccount,
  updateAccountMetadata,
} from '@/repositories/account-repository';
import type { Account, AccountDraft } from '@/types/finance';

export type AccountDraftErrors = Partial<
  Record<'name' | 'accountType' | 'classification' | 'initialBalance' | 'color' | 'icon', string>
>;

export const ACCOUNT_DELETE_CONFIRMATION = 'DELETE';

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
  if (draft.accountType === 'OTHER' && requireInitialBalance) {
    errors.accountType = 'Choose a supported Bank, E-Wallet, or Physical Cash account type.';
  }
  if (draft.accountType === 'PHYSICAL_CASH' && draft.classification !== 'PHYSICAL_CASH') {
    errors.classification = 'Physical Cash accounts are classified as Physical Cash.';
  } else if (
    (draft.accountType === 'TRADITIONAL_BANK' ||
      draft.accountType === 'DIGITAL_BANK' ||
      draft.accountType === 'E_WALLET') &&
    draft.classification !== 'CURRENT' && draft.classification !== 'SAVINGS') {
    errors.classification = 'Choose Current or Savings.';
  } else if (
    draft.accountType === 'OTHER' &&
    !requireInitialBalance &&
    draft.classification !== 'CURRENT' &&
    draft.classification !== 'SAVINGS'
  ) {
    errors.classification = 'Choose a supported Bank or E-Wallet classification.';
  } else if (!draft.accountType) {
    errors.classification = 'Choose an account type first.';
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
    isDeleted: false,
    createdAt: timestamp,
    updatedAt: timestamp,
    archivedAt: null,
    deletedAt: null,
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

export async function getAccountDeletionReview(db: SQLiteDatabase, accountId: string) {
  return getAccountDeletionAssessment(db, accountId);
}

export async function deleteAccount(
  db: SQLiteDatabase,
  accountId: string,
  confirmation: string,
  options: {
    pinEnabled: boolean;
    pin?: string;
    verifyPin?: (pin: string) => Promise<PinVerification>;
    authorizationIsCurrent?: () => boolean;
  },
): Promise<void> {
  if (confirmation !== ACCOUNT_DELETE_CONFIRMATION) {
    throw new Error(`Type ${ACCOUNT_DELETE_CONFIRMATION} to confirm.`);
  }
  if (options.pinEnabled) {
    if (options.pin === undefined || options.verifyPin === undefined) {
      throw new Error('Verify the current app PIN before deleting this account.');
    }
    const verification = await options.verifyPin(options.pin);
    if (!verification.success) {
      throw new Error(
        verification.retryAt
          ? 'Too many attempts. Wait for the retry timer before trying again.'
          : 'The current app PIN is incorrect.',
      );
    }
  }
  await softDeleteAccount(db, accountId, new Date().toISOString(), options.authorizationIsCurrent);
}
