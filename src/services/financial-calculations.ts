import type { Account, FinancialSummary } from '@/types/finance';

function addSafe(total: number, amount: number): number {
  if (!Number.isSafeInteger(total) || !Number.isSafeInteger(amount)) {
    throw new RangeError('Financial calculations require safe integer centavo amounts.');
  }

  const result = total + amount;
  if (!Number.isSafeInteger(result)) {
    throw new RangeError('The total exceeds the supported integer-centavo range.');
  }
  return result;
}

export function calculateFinancialSummary(accounts: readonly Account[]): FinancialSummary {
  let overallCentavos = 0;
  let currentCentavos = 0;
  let savingsCentavos = 0;
  let physicalCashCentavos = 0;
  let accountCount = 0;

  for (const account of accounts) {
    if (account.isArchived || account.isDeleted) {
      continue;
    }

    accountCount += 1;
    overallCentavos = addSafe(overallCentavos, account.balanceCentavos);
    if (account.accountType === 'PHYSICAL_CASH') {
      physicalCashCentavos = addSafe(physicalCashCentavos, account.balanceCentavos);
    } else if (account.classification === 'CURRENT') {
      currentCentavos = addSafe(currentCentavos, account.balanceCentavos);
    } else if (account.classification === 'SAVINGS') {
      savingsCentavos = addSafe(savingsCentavos, account.balanceCentavos);
    } else {
      throw new Error('Financial summary invariant failed: account has an unsupported classification.');
    }
  }

  const classifiedTotal = addSafe(addSafe(currentCentavos, savingsCentavos), physicalCashCentavos);
  if (overallCentavos !== classifiedTotal) {
    throw new Error('Financial summary invariant failed: overall must equal all three categories.');
  }

  return {
    overallCentavos,
    currentCentavos,
    savingsCentavos,
    physicalCashCentavos,
    accountCount,
  };
}
