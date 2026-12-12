import * as SQLite from 'expo-sqlite';
import { hasFinancialDatabaseFiles } from '@/services/financial-database-files';
import { completeExplicitPinRecoveryReset } from '@/services/local-pin';
import { resetLocalApplicationAfterExplicitConfirmation } from '@/services/application-recovery';

jest.mock('expo-sqlite', () => ({ deleteDatabaseAsync: jest.fn() }));
jest.mock('@/services/financial-database-files', () => ({ hasFinancialDatabaseFiles: jest.fn() }));
jest.mock('@/services/local-pin', () => ({ completeExplicitPinRecoveryReset: jest.fn() }));

const mockDeleteDatabaseAsync = jest.mocked(SQLite.deleteDatabaseAsync);
const mockHasFinancialDatabaseFiles = jest.mocked(hasFinancialDatabaseFiles);
const mockCompleteExplicitPinRecoveryReset = jest.mocked(completeExplicitPinRecoveryReset);

describe('explicit local application recovery reset', () => {
  beforeEach(() => {
    mockHasFinancialDatabaseFiles.mockReset().mockReturnValueOnce(true).mockReturnValueOnce(false);
    mockDeleteDatabaseAsync.mockReset().mockResolvedValue(undefined);
    mockCompleteExplicitPinRecoveryReset.mockClear();
  });

  it('deletes and verifies all database artifacts before clearing PIN state', async () => {
    await resetLocalApplicationAfterExplicitConfirmation();
    expect(mockDeleteDatabaseAsync).toHaveBeenCalledWith('financialtracker.db');
    expect(mockCompleteExplicitPinRecoveryReset).toHaveBeenCalledTimes(1);
  });

  it('keeps PIN state when any database artifact remains after deletion', async () => {
    mockHasFinancialDatabaseFiles.mockReset().mockReturnValue(true);
    mockDeleteDatabaseAsync.mockRejectedValueOnce(new Error('database busy'));
    await expect(resetLocalApplicationAfterExplicitConfirmation()).rejects.toThrow('database busy');
    expect(mockCompleteExplicitPinRecoveryReset).not.toHaveBeenCalled();

    mockDeleteDatabaseAsync.mockResolvedValueOnce(undefined);
    mockHasFinancialDatabaseFiles.mockReset().mockReturnValue(true);
    await expect(resetLocalApplicationAfterExplicitConfirmation()).rejects.toThrow(
      'Local database files remain',
    );
    expect(mockCompleteExplicitPinRecoveryReset).not.toHaveBeenCalled();
  });

  it('clears only stale credentials when no database artifacts exist', async () => {
    mockHasFinancialDatabaseFiles.mockReset().mockReturnValue(false);
    await resetLocalApplicationAfterExplicitConfirmation();
    expect(mockDeleteDatabaseAsync).not.toHaveBeenCalled();
    expect(mockCompleteExplicitPinRecoveryReset).toHaveBeenCalledTimes(1);
  });
});
