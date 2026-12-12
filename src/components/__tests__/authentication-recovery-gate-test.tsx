import { fireEvent, render, waitFor } from '@testing-library/react-native';

import { AuthenticationRecoveryGate } from '@/components/AuthenticationRecoveryGate';
import * as DocumentPicker from 'expo-document-picker';
import * as SQLite from 'expo-sqlite';
import { initializeDatabase } from '@/database/migrations';
import * as FinancialBackup from '@/services/financial-backup';
import * as LocalPin from '@/services/local-pin';
import * as ApplicationRecovery from '@/services/application-recovery';

jest.mock('@/hooks/use-app-theme', () => ({
  useAppTheme: () => ({
    colors: {
      background: '#ffffff',
      border: '#cccccc',
      negative: '#b91c1c',
      onNegative: '#ffffff',
      onPrimary: '#ffffff',
      primary: '#14532D',
      surface: '#ffffff',
      text: '#111111',
      textSecondary: '#555555',
      textTertiary: '#777777',
    },
  }),
}));

jest.mock('expo-document-picker', () => ({ getDocumentAsync: jest.fn() }));
jest.mock('expo-file-system', () => ({
  File: jest.fn().mockImplementation((uri: string) => ({
    uri,
    size: 128,
    exists: true,
    text: jest.fn(async () => 'synthetic encrypted backup'),
    delete: jest.fn(),
  })),
}));
jest.mock('expo-sqlite', () => ({
  openDatabaseAsync: jest.fn(),
  deleteDatabaseAsync: jest.fn(),
}));
jest.mock('@/database/migrations', () => ({
  DATABASE_NAME: 'financialtracker.db',
  initializeDatabase: jest.fn(),
}));
jest.mock('@/services/financial-backup', () => ({
  inspectEncryptedFinancialBackup: jest.fn(),
  restoreFinancialData: jest.fn(),
}));
jest.mock('@/services/local-pin', () => ({
  createLocalPin: jest.fn(),
  preparePinReconfigurationAfterBackupRestore: jest.fn(),
}));
jest.mock('@/services/application-recovery', () => ({
  resetLocalApplicationAfterExplicitConfirmation: jest.fn(),
}));

describe('authentication recovery gate', () => {
  const mockDb = { closeAsync: jest.fn(async () => undefined) };
  const recoveryPlan = {
    snapshot: { accounts: [], transactions: [], revisions: [], preferences: [] },
    createdAt: '2024-01-01T00:00:00.000Z',
    preview: { accounts: 2, transactions: 3, revisions: 1, voidedTransactions: 0, balanceCentavos: 9_999 },
  };

  beforeEach(() => {
    jest.mocked(ApplicationRecovery.resetLocalApplicationAfterExplicitConfirmation).mockReset().mockResolvedValue(undefined);
    jest.mocked(DocumentPicker.getDocumentAsync).mockReset().mockResolvedValue({
      canceled: false,
      assets: [{ uri: 'file:///synthetic.ftbackup', name: 'synthetic.ftbackup', lastModified: 0 }],
    } as never);
    jest.mocked(SQLite.openDatabaseAsync).mockReset().mockResolvedValue(mockDb as never);
    jest.mocked(initializeDatabase).mockClear();
    jest.mocked(FinancialBackup.inspectEncryptedFinancialBackup).mockReset().mockResolvedValue(recoveryPlan);
    jest.mocked(FinancialBackup.restoreFinancialData).mockClear();
    jest.mocked(LocalPin.preparePinReconfigurationAfterBackupRestore).mockClear();
    jest.mocked(LocalPin.createLocalPin).mockClear();
    mockDb.closeAsync.mockClear();
  });

  it('never renders prior balances or transaction data and provides a retry action', async () => {
    const onRetry = jest.fn();
    const view = await render(
      <AuthenticationRecoveryGate
        reason="PIN state is inconsistent."
        onRetry={onRetry}
        onComplete={jest.fn()}
      />,
    );

    expect(view.getByText(/No balances or transaction records are available/)).toBeTruthy();
    expect(view.queryByText(/\$|₱|account balance|transaction date/i)).toBeNull();
    await fireEvent.press(view.getByRole('button', { name: 'Retry secure storage' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('requires typed DELETE before performing a full local reset', async () => {
    const onComplete = jest.fn();
    const view = await render(
      <AuthenticationRecoveryGate reason="PIN state is inconsistent." onRetry={jest.fn()} onComplete={onComplete} />,
    );
    const erase = view.getByRole('button', { name: 'Erase local data' });
    expect(erase.props.accessibilityState.disabled).toBe(true);
    expect(ApplicationRecovery.resetLocalApplicationAfterExplicitConfirmation).not.toHaveBeenCalled();

    await fireEvent.changeText(view.getByLabelText('Type DELETE to confirm full local reset'), 'DELETE');
    await waitFor(() => {
      expect(view.getByRole('button', { name: 'Erase local data' }).props.accessibilityState.disabled).toBe(false);
    });
    await fireEvent.press(view.getByRole('button', { name: 'Erase local data' }));
    await waitFor(() => expect(ApplicationRecovery.resetLocalApplicationAfterExplicitConfirmation).toHaveBeenCalledTimes(1));
    expect(onComplete).toHaveBeenCalledTimes(1);
  });

  it('restores only a passphrase-validated backup after REPLACE and new-PIN confirmation', async () => {
    const onComplete = jest.fn();
    const view = await render(
      <AuthenticationRecoveryGate reason="PIN state is inconsistent." onRetry={jest.fn()} onComplete={onComplete} />,
    );
    await fireEvent.press(view.getByRole('button', { name: 'Restore encrypted backup' }));
    await fireEvent.press(view.getByRole('button', { name: 'Choose backup file' }));
    await waitFor(() => expect(view.getByLabelText('Encrypted backup passphrase')).toBeTruthy());
    await fireEvent.changeText(view.getByLabelText('Encrypted backup passphrase'), 'secure backup passphrase');
    await fireEvent.press(view.getByRole('button', { name: 'Verify backup' }));

    await waitFor(() => expect(view.getByText(/Verified backup: 2 accounts, 3 transactions/)).toBeTruthy());
    expect(view.queryByText(/9,999|99\.99/)).toBeNull();
    expect(SQLite.openDatabaseAsync).not.toHaveBeenCalled();

    await fireEvent.changeText(view.getByLabelText('Type REPLACE to overwrite protected local data'), 'REPLACE');
    await fireEvent.changeText(view.getByLabelText('New six-digit app PIN'), '123456');
    await fireEvent.changeText(view.getByLabelText('Confirm new six-digit app PIN'), '123456');
    await fireEvent.press(view.getByRole('button', { name: 'Replace data and set PIN' }));

    await waitFor(() => expect(LocalPin.createLocalPin).toHaveBeenCalledWith('123456'));
    expect(FinancialBackup.inspectEncryptedFinancialBackup).toHaveBeenCalledWith('synthetic encrypted backup', 'secure backup passphrase');
    expect(FinancialBackup.restoreFinancialData).toHaveBeenCalledWith(mockDb, recoveryPlan);
    expect(LocalPin.preparePinReconfigurationAfterBackupRestore).toHaveBeenCalledTimes(1);
    expect(mockDb.closeAsync).toHaveBeenCalledTimes(1);
    expect(onComplete).toHaveBeenCalledTimes(1);
  });
});
