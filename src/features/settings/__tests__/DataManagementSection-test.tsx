/* eslint-disable @typescript-eslint/no-require-imports -- Register native and service doubles before importing the component. */
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import type { PropsWithChildren } from 'react';

jest.doMock('react-native/Libraries/Modal/Modal', () => {
  const React = require('react');
  return {
    __esModule: true,
    default: ({ children }: PropsWithChildren) =>
      React.createElement(React.Fragment, null, children),
  };
});

jest.doMock('expo-document-picker', () => ({
  getDocumentAsync: jest.fn(async () => ({
    canceled: false,
    assets: [{ uri: 'cache://backup.ftbackup' }],
  })),
}));

jest.doMock('expo-file-system', () => ({
  File: class MockFile {
    exists = true;
    size = 10;

    constructor(readonly uri: string) {}

    async text() {
      return 'encrypted-backup';
    }

    delete() {
      this.exists = false;
    }
  },
  Paths: { cache: 'cache://' },
}));

jest.doMock('expo-sqlite', () => {
  const database = {};
  return {
    useSQLiteContext: () => database,
  };
});

jest.doMock('@/hooks/use-app-theme', () => ({
  useAppTheme: () => ({
    scheme: 'light',
    colors: {
      border: '#E5E7EB',
      background: '#F7F8FA',
      elevatedSurface: '#FFFFFF',
      mutedSurface: '#EEF2EE',
      negative: '#DC2626',
      overlay: 'rgba(0,0,0,0.4)',
      positive: '#15803D',
      primary: '#14532D',
      primaryAccent: '#16A34A',
      surface: '#FFFFFF',
      text: '#111827',
      textSecondary: '#6B7280',
    },
    typography: {},
  }),
}));

jest.doMock('@/providers/app-preferences-provider', () => ({
  useAppPreferences: () => ({
    pinEnabled: true,
    pinRetryAt: null,
    verifyPin: jest.fn(async (pin: string) => ({
      success: pin === '123456',
      retryAt: null,
    })),
    refreshPreferences: jest.fn(async () => undefined),
  }),
}));

jest.doMock('@/repositories/account-repository', () => ({
  getAccounts: jest.fn(async () => []),
}));

jest.doMock('@/services/financial-backup', () => ({
  createEncryptedFinancialBackup: jest.fn(),
  inspectEncryptedFinancialBackup: jest.fn(async () => ({
    snapshot: { accounts: [], transactions: [], revisions: [], preferences: [] },
    createdAt: '2024-02-01T12:00:00.000Z',
    preview: { accounts: 0, transactions: 0, voidedTransactions: 0, revisions: 0 },
  })),
  restoreFinancialData: jest.fn(async () => undefined),
}));

jest.doMock('@/services/financial-csv', () => ({
  createFinancialCsv: jest.fn(),
}));

jest.doMock('@/services/financial-data-maintenance', () => ({
  getFinancialDataCountSummary: jest.fn(),
  resetFinancialData: jest.fn(),
  verifyFinancialDataIntegrity: jest.fn(),
}));

const { DataManagementSection } =
  require('@/features/settings/DataManagementSection') as typeof import('@/features/settings/DataManagementSection');
const backupMocks = require('@/services/financial-backup') as {
  inspectEncryptedFinancialBackup: jest.Mock;
  restoreFinancialData: jest.Mock;
};

async function enterPin(
  screen: Awaited<ReturnType<typeof render>>,
  pin: string,
): Promise<void> {
  for (const digit of pin) {
    await fireEvent.press(screen.getByLabelText(`Digit ${digit}`));
  }
}

describe('financial data restore authorization', () => {
  beforeEach(() => {
    backupMocks.inspectEncryptedFinancialBackup.mockClear();
    backupMocks.restoreFinancialData.mockClear();
  });

  it('restores only after PIN authorization and dismisses the modal on success', async () => {
    const screen = await render(<DataManagementSection />);
    await fireEvent.press(screen.getByRole('button', { name: 'Restore backup' }));

    await waitFor(() => {
      expect(screen.getByLabelText('Restore backup passphrase')).toBeTruthy();
    });
    await fireEvent.changeText(
      screen.getByLabelText('Restore backup passphrase'),
      'backup passphrase',
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Verify and preview' }));
    await waitFor(() => expect(screen.getByText('Review replacement')).toBeTruthy());
    await fireEvent.press(screen.getByRole('button', { name: 'Replace financial data' }));
    await waitFor(() => {
      expect(screen.getByText('Authorize backup restore')).toBeTruthy();
    });

    await act(async () => {
      await enterPin(screen, '123456');
    });

    await waitFor(() => {
      expect(backupMocks.restoreFinancialData).toHaveBeenCalledTimes(1);
      expect(screen.getByText(
        'Financial data restored. Your existing app PIN and lock settings were preserved.',
      )).toBeTruthy();
      expect(screen.queryByText('Authorize backup restore')).toBeNull();
    });
    expect(backupMocks.inspectEncryptedFinancialBackup).toHaveBeenCalledWith(
      'encrypted-backup',
      'backup passphrase',
    );
  });
});
