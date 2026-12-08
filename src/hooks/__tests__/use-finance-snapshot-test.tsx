/* eslint-disable @typescript-eslint/no-require-imports -- Register Expo Router and SQLite doubles before importing the hook. */
import { act, render, waitFor } from '@testing-library/react-native';
import { Text } from 'react-native';

const database = {};
const focusCallbacks: (() => void | (() => void))[] = [];
const repositoryMocks = {
  getAccounts: jest.fn(async () => []),
  getMonthlyFinancialSummary: jest.fn(async () => ({
    openingBalanceCentavos: 0,
    moneyAddedCentavos: 0,
    moneyDeductedCentavos: 0,
    initialBalancesIntroducedCentavos: 0,
    internalTransfersCentavos: 0,
    netMovementCentavos: 0,
    closingBalanceCentavos: 0,
  })),
  getRecentTransactions: jest.fn(async () => []),
};

jest.doMock('expo-sqlite', () => ({
  useSQLiteContext: () => database,
}));

jest.doMock('expo-router', () => {
  const React = require('react');
  return {
    useFocusEffect: (callback: () => void | (() => void)) => {
      React.useEffect(() => {
        focusCallbacks.push(callback);
        return callback();
      }, [callback]);
    },
  };
});

jest.doMock('@/repositories/account-repository', () => ({
  getAccounts: repositoryMocks.getAccounts,
}));

jest.doMock('@/repositories/transaction-repository', () => ({
  getMonthlyFinancialSummary: repositoryMocks.getMonthlyFinancialSummary,
  getRecentTransactions: repositoryMocks.getRecentTransactions,
}));

jest.doMock('@/utils/pin-performance', () => ({
  measurePinStage: async (_stage: string, operation: () => Promise<unknown>) => operation(),
  pinPerformanceNow: () => 0,
  recordPinDuration: jest.fn(),
}));

const { useFinanceSnapshot } =
  require('@/hooks/use-finance-snapshot') as typeof import('@/hooks/use-finance-snapshot');

function SnapshotProbe() {
  const snapshot = useFinanceSnapshot({
    includeArchived: true,
    includeRecentTransactions: false,
    includeMonthlySummary: false,
  });
  return <Text>{snapshot.loading ? 'Loading' : 'Ready'}</Text>;
}

describe('finance snapshot query scope', () => {
  beforeEach(() => {
    repositoryMocks.getAccounts.mockClear();
    repositoryMocks.getMonthlyFinancialSummary.mockClear();
    repositoryMocks.getRecentTransactions.mockClear();
    focusCallbacks.length = 0;
  });

  it('loads only account data for the Accounts screen snapshot', async () => {
    const view = await render(<SnapshotProbe />);

    await waitFor(() => expect(view.getByText('Ready')).toBeTruthy());
    expect(repositoryMocks.getAccounts).toHaveBeenCalledTimes(1);
    expect(repositoryMocks.getAccounts).toHaveBeenCalledWith(database, true);
    expect(repositoryMocks.getRecentTransactions).not.toHaveBeenCalled();
    expect(repositoryMocks.getMonthlyFinancialSummary).not.toHaveBeenCalled();
  });

  it('refreshes account data again when the screen regains focus', async () => {
    const view = await render(<SnapshotProbe />);
    await waitFor(() => expect(view.getByText('Ready')).toBeTruthy());

    await act(async () => {
      focusCallbacks[0]?.();
    });

    await waitFor(() => expect(repositoryMocks.getAccounts).toHaveBeenCalledTimes(2));
  });
});
