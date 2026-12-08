import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';

import { getAccounts } from '@/repositories/account-repository';
import {
  getMonthlyFinancialSummary,
  getRecentTransactions,
} from '@/repositories/transaction-repository';
import { calculateFinancialSummary } from '@/services/financial-calculations';
import type {
  Account,
  FinancialSummary,
  FinancialTransaction,
  MonthlyFinancialSummary,
} from '@/types/finance';
import { getCurrentManilaMonth, getManilaMonthRange } from '@/utils/transaction-date';
import { measurePinStage, pinPerformanceNow, recordPinDuration } from '@/utils/pin-performance';

const emptySummary: FinancialSummary = {
  overallCentavos: 0,
  currentCentavos: 0,
  savingsCentavos: 0,
  physicalCashCentavos: 0,
  accountCount: 0,
};
const emptyMonthlySummary: MonthlyFinancialSummary = {
  openingBalanceCentavos: 0,
  moneyAddedCentavos: 0,
  moneyDeductedCentavos: 0,
  initialBalancesIntroducedCentavos: 0,
  internalTransfersCentavos: 0,
  netMovementCentavos: 0,
  closingBalanceCentavos: 0,
};

export type FinanceSnapshotOptions = {
  includeArchived?: boolean;
  includeRecentTransactions?: boolean;
  includeMonthlySummary?: boolean;
};

export function useFinanceSnapshot({
  includeArchived = false,
  includeRecentTransactions = true,
  includeMonthlySummary = true,
}: FinanceSnapshotOptions = {}) {
  const db = useSQLiteContext();
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [recentTransactions, setRecentTransactions] = useState<FinancialTransaction[]>([]);
  const [summary, setSummary] = useState(emptySummary);
  const [monthlySummary, setMonthlySummary] = useState(emptyMonthlySummary);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadSnapshot = useCallback(
    async (isCurrent: () => boolean = () => true) => {
      const startedAt = pinPerformanceNow();
      if (isCurrent()) {
        setLoading(true);
        setError(null);
      }

      try {
        const currentMonth = getCurrentManilaMonth();
        const monthRange = getManilaMonthRange(currentMonth.year, currentMonth.month);
        const [nextAccounts, nextTransactions, nextMonthlySummary] = await Promise.all([
          measurePinStage('dashboard_accounts_query', () =>
            getAccounts(db, includeArchived),
          ),
          includeRecentTransactions
            ? measurePinStage('dashboard_recent_transactions_query', () =>
                getRecentTransactions(db, 5),
              )
            : Promise.resolve([]),
          includeMonthlySummary
            ? measurePinStage('dashboard_month_summary_query', () =>
                getMonthlyFinancialSummary(db, monthRange.startInclusive, monthRange.endExclusive),
              )
            : Promise.resolve(emptyMonthlySummary),
        ]);
        if (isCurrent()) {
          setAccounts(nextAccounts);
          setSummary(calculateFinancialSummary(nextAccounts));
          setRecentTransactions(nextTransactions);
          setMonthlySummary(nextMonthlySummary);
        }
      } catch (loadError) {
        if (isCurrent()) {
          setError(
            loadError instanceof Error
              ? loadError.message
              : 'Unable to load account information from local storage.',
          );
        }
      } finally {
        if (isCurrent()) {
          setLoading(false);
          recordPinDuration('dashboard_snapshot_total', startedAt);
        }
      }
    },
    [db, includeArchived, includeMonthlySummary, includeRecentTransactions],
  );

  const refresh = useCallback(() => loadSnapshot(), [loadSnapshot]);

  useFocusEffect(
    useCallback(() => {
      let isFocused = true;
      void loadSnapshot(() => isFocused);
      return () => {
        isFocused = false;
      };
    }, [loadSnapshot]),
  );

  return { accounts, recentTransactions, summary, monthlySummary, loading, error, refresh };
}
