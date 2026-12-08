/* eslint-disable @typescript-eslint/no-require-imports -- Register native and service doubles before importing the component. */
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import type { PropsWithChildren } from 'react';

const preferenceState = { hideBalances: false };
const feedbackMocks = { showSuccess: jest.fn() };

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
      negativeSoft: '#FEECEE',
      overlay: 'rgba(0,0,0,0.4)',
      positive: '#15803D',
      positiveSoft: '#E8F5EE',
      primary: '#14532D',
      primaryAccent: '#16A34A',
      accentText: '#14532D',
      onPrimary: '#FFFFFF',
      onNegative: '#FFFFFF',
      onPositive: '#FFFFFF',
      surface: '#FFFFFF',
      surfaceSubtle: '#F0F3EE',
      text: '#111827',
      textSecondary: '#6B7280',
      textTertiary: '#78847B',
      divider: '#E7ECE7',
    },
    typography: {},
  }),
}));

jest.doMock('@/providers/app-preferences-provider', () => ({
  useAppPreferences: () => ({
    preferences: preferenceState,
    pinEnabled: true,
    pinRetryAt: null,
    verifyPin: jest.fn(async (pin: string) => ({
      success: pin === '123456',
      retryAt: null,
    })),
    refreshPreferences: jest.fn(async () => undefined),
  }),
}));

jest.doMock('@/providers/app-feedback-provider', () => ({
  useAppFeedback: () => feedbackMocks,
}));

jest.doMock('@/repositories/account-repository', () => ({
  getAccounts: jest.fn(async () => []),
}));

jest.doMock('@/services/financial-backup', () => ({
  createEncryptedFinancialBackup: jest.fn(),
  inspectEncryptedFinancialBackup: jest.fn(async () => ({
    snapshot: { accounts: [], transactions: [], revisions: [], preferences: [] },
    createdAt: '2024-02-01T12:00:00.000Z',
    preview: { accounts: 0, transactions: 0, voidedTransactions: 0, revisions: 0, balanceCentavos: 0 },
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
  createEncryptedFinancialBackup: jest.Mock;
  inspectEncryptedFinancialBackup: jest.Mock;
  restoreFinancialData: jest.Mock;
};
const maintenanceMocks = require('@/services/financial-data-maintenance') as {
  getFinancialDataCountSummary: jest.Mock;
  resetFinancialData: jest.Mock;
};
const { HIDDEN_AMOUNT } = require('@/utils/privacy') as typeof import('@/utils/privacy');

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
    preferenceState.hideBalances = false;
    feedbackMocks.showSuccess.mockClear();
    backupMocks.createEncryptedFinancialBackup.mockReset();
    backupMocks.createEncryptedFinancialBackup.mockResolvedValue('encrypted-backup');
    backupMocks.inspectEncryptedFinancialBackup.mockClear();
    backupMocks.restoreFinancialData.mockClear();
    maintenanceMocks.getFinancialDataCountSummary.mockReset();
    maintenanceMocks.getFinancialDataCountSummary.mockResolvedValue({
      accounts: 2,
      transactions: 5,
      voidedTransactions: 0,
      revisions: 1,
    });
    maintenanceMocks.resetFinancialData.mockReset();
    maintenanceMocks.resetFinancialData.mockResolvedValue(undefined);
  });

  it('shows and hides the backup passphrase without changing the password field value', async () => {
    const screen = await render(<DataManagementSection />);
    await fireEvent.press(screen.getByRole('button', { name: 'Create encrypted backup' }));
    const passwordField = screen.getByLabelText('Backup passphrase');
    expect(passwordField.props.secureTextEntry).toBe(true);

    await fireEvent.press(screen.getByRole('button', { name: 'Show backup passphrase' }));
    expect(screen.getByLabelText('Backup passphrase').props.secureTextEntry).toBe(false);
    await fireEvent.changeText(screen.getByLabelText('Backup passphrase'), 'long safe phrase');
    expect(screen.getByLabelText('Backup passphrase').props.value).toBe('long safe phrase');
    expect(backupMocks.createEncryptedFinancialBackup).not.toHaveBeenCalled();
  });

  it('restores only after PIN authorization and dismisses the modal on success', async () => {
    preferenceState.hideBalances = true;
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
    await waitFor(() => expect(screen.getByText('Review restore')).toBeTruthy());
    expect(screen.getByText(`Total balance after restore: ${HIDDEN_AMOUNT}`)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Replace financial data' }));
    await waitFor(() => {
      expect(screen.getByText('Authorize backup restore')).toBeTruthy();
    });

    await act(async () => {
      await enterPin(screen, '123456');
    });

    await waitFor(() => {
      expect(backupMocks.restoreFinancialData).toHaveBeenCalledTimes(1);
      expect(feedbackMocks.showSuccess).toHaveBeenCalledWith(
        'Financial data restored. Your existing app PIN and lock settings were preserved.',
      );
      expect(screen.queryByText('Authorize backup restore')).toBeNull();
    });
    expect(backupMocks.inspectEncryptedFinancialBackup).toHaveBeenCalledWith(
      'encrypted-backup',
      'backup passphrase',
    );
  });

  it('requires a typed phrase and the current app PIN before reset', async () => {
    const screen = await render(<DataManagementSection />);
    expect(screen.getByText('ADVANCED')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Reset financial data' }));
    await waitFor(() => expect(screen.getByText('2 accounts · 5 transactions · 1 revisions')).toBeTruthy());

    const continueButton = screen.getByRole('button', { name: 'Continue to PIN confirmation' });
    expect(continueButton.props.accessibilityState?.disabled).toBe(true);
    await fireEvent.changeText(screen.getByLabelText('Type DELETE to confirm'), 'DELETE');
    await fireEvent.press(continueButton);
    await waitFor(() => expect(screen.getByText('Authorize financial data reset')).toBeTruthy());
    expect(maintenanceMocks.resetFinancialData).not.toHaveBeenCalled();

    await act(async () => {
      await enterPin(screen, '123456');
    });
    await waitFor(() => expect(maintenanceMocks.resetFinancialData).toHaveBeenCalledTimes(1));
    expect(feedbackMocks.showSuccess).toHaveBeenCalledWith(
      'Financial accounts, transactions, and revision history were permanently erased.',
    );
  });
});
