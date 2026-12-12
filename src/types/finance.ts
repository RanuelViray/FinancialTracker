export const ACCOUNT_TYPES = [
  'TRADITIONAL_BANK',
  'DIGITAL_BANK',
  'E_WALLET',
  'PHYSICAL_CASH',
  'OTHER',
] as const;

export type AccountType = (typeof ACCOUNT_TYPES)[number];
export type AccountClassification = 'CURRENT' | 'SAVINGS' | 'PHYSICAL_CASH';
export type AccountIcon = 'wallet' | 'bank' | 'cash' | 'card';
export type LedgerTransactionType = 'OPENING_BALANCE' | 'ADD' | 'SUBTRACT' | 'TRANSFER';
export type FinancialTransactionType = Extract<LedgerTransactionType, 'ADD' | 'SUBTRACT' | 'TRANSFER'>;

export const ADD_CATEGORIES = [
  'Salary',
  'Allowance',
  'Interest',
  'Gift',
  'Refund',
  'Other',
] as const;
export const SUBTRACT_CATEGORIES = [
  'Food',
  'Transportation',
  'Bills',
  'Shopping',
  'Entertainment',
  'Health',
  'Education',
  'Other',
] as const;
export type TransactionCategory =
  | (typeof ADD_CATEGORIES)[number]
  | (typeof SUBTRACT_CATEGORIES)[number];

export const ACCOUNT_TYPE_LABELS: Record<AccountType, string> = {
  TRADITIONAL_BANK: 'Traditional Bank',
  DIGITAL_BANK: 'Digital Bank',
  E_WALLET: 'E-Wallet',
  PHYSICAL_CASH: 'Physical Cash',
  OTHER: 'Other',
};

export type Account = {
  id: string;
  name: string;
  accountType: AccountType;
  classification: AccountClassification;
  color: string;
  icon: AccountIcon | null;
  isArchived: boolean;
  isDeleted: boolean;
  createdAt: string;
  updatedAt: string;
  archivedAt: string | null;
  deletedAt: string | null;
  balanceCentavos: number;
};

export type AccountDraft = {
  name: string;
  accountType: AccountType | null;
  classification: AccountClassification | null;
  initialBalanceCentavos?: number | null;
  color: string;
  icon: AccountIcon | null;
};

export type FinancialSummary = {
  overallCentavos: number;
  currentCentavos: number;
  savingsCentavos: number;
  physicalCashCentavos: number;
  accountCount: number;
};

export type FinancialTransactionDraft = {
  type: FinancialTransactionType;
  accountId: string;
  relatedAccountId?: string | null;
  amountCentavos: number | null;
  occurredAt: Date;
  category?: TransactionCategory | null;
  note?: string | null;
};

export type FinancialTransaction = {
  id: string;
  type: FinancialTransactionType;
  accountId: string;
  accountName: string;
  relatedAccountId: string | null;
  relatedAccountName: string | null;
  amountCentavos: number;
  occurredAt: string;
  createdAt: string;
  category: TransactionCategory | null;
  note: string | null;
};

export type TransactionHistoryRecord = {
  id: string;
  type: LedgerTransactionType;
  accountId: string;
  accountName: string | null;
  relatedAccountId: string | null;
  relatedAccountName: string | null;
  amountCentavos: number;
  occurredAt: string;
  createdAt: string;
  updatedAt: string | null;
  voidedAt: string | null;
  category: TransactionCategory | null;
  note: string | null;
};

export type TransactionRevision = {
  id: string;
  transactionId: string;
  modificationType: 'EDIT' | 'DELETE';
  previousValues: TransactionHistoryRecord;
  newValues: TransactionHistoryRecord;
  changedAt: string;
};

export type TransactionHistoryTypeFilter = 'ALL' | LedgerTransactionType;

export type TransactionHistoryFilters = {
  startInclusive: string;
  endExclusive: string;
  search?: string;
  type?: TransactionHistoryTypeFilter;
  accountId?: string | null;
  category?: TransactionCategory | null;
  includeVoided?: boolean;
  limit?: number;
  offset?: number;
};

export type TransactionHistoryPage = {
  items: TransactionHistoryRecord[];
  hasMore: boolean;
};

export type MonthlyFinancialSummary = {
  openingBalanceCentavos: number;
  moneyAddedCentavos: number;
  moneyDeductedCentavos: number;
  initialBalancesIntroducedCentavos: number;
  internalTransfersCentavos: number;
  netMovementCentavos: number;
  closingBalanceCentavos: number;
};
