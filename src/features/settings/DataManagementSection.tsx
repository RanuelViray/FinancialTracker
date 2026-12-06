import { getDocumentAsync } from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import { useSQLiteContext } from 'expo-sqlite';
import * as Sharing from 'expo-sharing';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ActionButton } from '@/components/ActionButton';
import { PinPad } from '@/components/PinPad';
import { BorderRadius, Dimensions, Spacing, Typography } from '@/constants/theme';
import { useAppTheme } from '@/hooks/use-app-theme';
import { useAppPreferences } from '@/providers/app-preferences-provider';
import { getAccounts } from '@/repositories/account-repository';
import {
  createEncryptedFinancialBackup,
  inspectEncryptedFinancialBackup,
  restoreFinancialData,
  type ValidatedFinancialBackup,
} from '@/services/financial-backup';
import { createFinancialCsv } from '@/services/financial-csv';
import {
  getFinancialDataCountSummary,
  resetFinancialData,
  verifyFinancialDataIntegrity,
} from '@/services/financial-data-maintenance';
import type { Account } from '@/types/finance';
import {
  formatManilaMonth,
  getCurrentManilaMonth,
  shiftManilaMonth,
  type ManilaCalendarMonth,
} from '@/utils/transaction-date';

type ModalStage =
  | 'backup'
  | 'restore-password'
  | 'restore-preview'
  | 'restore-pin'
  | 'reset-confirm'
  | 'reset-pin'
  | null;

const MAX_BACKUP_SIZE_BYTES = 50 * 1024 * 1024;
const RESET_CONFIRMATION = 'DELETE';

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

function shortDate(value: string): string {
  return new Date(value).toLocaleString('en-PH', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

export function DataManagementSection() {
  const db = useSQLiteContext();
  const { colors } = useAppTheme();
  const {
    pinEnabled,
    pinRetryAt,
    verifyPin,
    refreshPreferences,
  } = useAppPreferences();
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [selectedAccountId, setSelectedAccountId] = useState<string | null>(null);
  const [selectedMonth, setSelectedMonth] = useState<ManilaCalendarMonth | null>(null);
  const [displayMonth, setDisplayMonth] = useState(getCurrentManilaMonth());
  const [stage, setStage] = useState<ModalStage>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [backupPassword, setBackupPassword] = useState('');
  const [backupConfirmation, setBackupConfirmation] = useState('');
  const [restorePassword, setRestorePassword] = useState('');
  const [restoreText, setRestoreText] = useState<string | null>(null);
  const [restorePlan, setRestorePlan] = useState<ValidatedFinancialBackup | null>(null);
  const [resetPhrase, setResetPhrase] = useState('');
  const [resetCounts, setResetCounts] = useState<{
    accounts: number;
    transactions: number;
    voidedTransactions: number;
    revisions: number;
  } | null>(null);

  useEffect(() => {
    let active = true;
    void getAccounts(db, true)
      .then((loadedAccounts) => {
        if (active) {
          setAccounts(loadedAccounts);
        }
      })
      .catch((loadError: unknown) => {
        if (active) {
          setError(errorMessage(loadError, 'Account filters could not be loaded.'));
        }
      });
    return () => {
      active = false;
    };
  }, [db]);

  function clearModalState() {
    setStage(null);
    setModalError(null);
    setBackupPassword('');
    setBackupConfirmation('');
    setRestorePassword('');
    setRestoreText(null);
    setRestorePlan(null);
    setResetPhrase('');
    setResetCounts(null);
  }

  async function shareFile(
    file: File,
    mimeType: string,
    title: string,
  ): Promise<void> {
    if (!(await Sharing.isAvailableAsync())) {
      throw new Error('File sharing is not available on this device.');
    }
    await Sharing.shareAsync(file.uri, { mimeType, dialogTitle: title });
  }

  async function createBackup() {
    setModalError(null);
    setError(null);
    setNotice(null);
    if (backupPassword.length < 12 || backupPassword.length > 128) {
      setModalError('Use a backup passphrase between 12 and 128 characters.');
      return;
    }
    if (backupPassword !== backupConfirmation) {
      setModalError('The passphrases do not match.');
      return;
    }

    setBusy('Encrypting the backup…');
    let file: File | null = null;
    try {
      const encrypted = await createEncryptedFinancialBackup(db, backupPassword);
      const date = new Date().toISOString().slice(0, 10);
      file = new File(Paths.cache, `FinancialTracker-${date}.ftbackup`);
      file.create({ overwrite: true });
      await file.write(encrypted);
      await shareFile(file, 'application/json', 'Save encrypted FinancialTracker backup');
      if (file.exists) {
        file.delete();
      }
      setNotice('Encrypted backup prepared. Keep its passphrase separate; it cannot be recovered.');
      clearModalState();
    } catch (backupError) {
      setModalError(errorMessage(backupError, 'The encrypted backup could not be created.'));
    } finally {
      if (file?.exists) {
        try {
          file.delete();
        } catch {
          setError('The temporary encrypted backup could not be removed from app cache.');
        }
      }
      setBusy(null);
      setBackupPassword('');
      setBackupConfirmation('');
    }
  }

  async function selectBackup() {
    setError(null);
    setNotice(null);
    setModalError(null);
    try {
      const result = await getDocumentAsync({
        type: '*/*',
        copyToCacheDirectory: true,
      });
      if (result.canceled) {
        return;
      }
      const selectedFile = new File(result.assets[0].uri);
      let content: string;
      try {
        if (selectedFile.size !== null && selectedFile.size > MAX_BACKUP_SIZE_BYTES) {
          throw new Error('This backup exceeds the 50 MB size limit.');
        }
        content = await selectedFile.text();
      } finally {
        if (selectedFile.exists) {
          selectedFile.delete();
        }
      }
      if (content.length > MAX_BACKUP_SIZE_BYTES) {
        throw new Error('This backup exceeds the 50 MB size limit.');
      }
      setRestoreText(content);
      setStage('restore-password');
    } catch (pickerError) {
      setError(errorMessage(pickerError, 'The selected backup could not be read.'));
    }
  }

  async function inspectBackup() {
    if (!restoreText) {
      setModalError('Select a backup file before continuing.');
      return;
    }
    setModalError(null);
    setBusy('Checking the encrypted backup…');
    try {
      const plan = await inspectEncryptedFinancialBackup(restoreText, restorePassword);
      setRestorePlan(plan);
      setRestoreText(null);
      setRestorePassword('');
      setStage('restore-preview');
    } catch (backupError) {
      setModalError(errorMessage(backupError, 'The selected backup could not be verified.'));
    } finally {
      setBusy(null);
      setRestorePassword('');
    }
  }

  async function commitRestore(): Promise<boolean> {
    if (!restorePlan) {
      setModalError('The validated backup is no longer available. Select it again.');
      return false;
    }
    setModalError(null);
    setBusy('Replacing local financial data…');
    try {
      await restoreFinancialData(db, restorePlan);
      setNotice('Financial data restored. Your existing app PIN and lock settings were preserved.');
      clearModalState();
      try {
        await refreshPreferences();
      } catch {
        setError('Data was restored, but the displayed preferences could not refresh. Restart the app to reload them.');
      }
      return true;
    } catch (restoreError) {
      setModalError(errorMessage(restoreError, 'Restore failed. Existing data was not replaced.'));
      return false;
    } finally {
      setBusy(null);
    }
  }

  async function continueRestore() {
    setModalError(null);
    if (pinEnabled) {
      setStage('restore-pin');
      return;
    }
    await commitRestore();
  }

  async function authorizeRestore(pin: string): Promise<boolean> {
    setModalError(null);
    try {
      const verification = await verifyPin(pin);
      if (!verification.success) {
        setModalError(
          verification.retryAt
            ? 'Too many attempts. Wait for the retry timer before trying again.'
            : 'The current app PIN is incorrect.',
        );
        return false;
      }
      return await commitRestore();
    } catch (verificationError) {
      setModalError(errorMessage(verificationError, 'PIN authorization could not be completed.'));
      return false;
    }
  }

  async function openResetConfirmation() {
    setError(null);
    setNotice(null);
    if (!pinEnabled) {
      setError('Set up app PIN protection before resetting financial data.');
      return;
    }
    setBusy('Checking local record counts…');
    try {
      setResetCounts(await getFinancialDataCountSummary(db));
      setResetPhrase('');
      setStage('reset-confirm');
    } catch (countError) {
      setError(errorMessage(countError, 'Financial data could not be checked before reset.'));
    } finally {
      setBusy(null);
    }
  }

  async function continueReset() {
    if (resetPhrase !== RESET_CONFIRMATION) {
      setModalError(`Type ${RESET_CONFIRMATION} exactly to continue.`);
      return;
    }
    setModalError(null);
    setStage('reset-pin');
  }

  async function authorizeReset(pin: string): Promise<boolean> {
    setModalError(null);
    try {
      const verification = await verifyPin(pin);
      if (!verification.success) {
        setModalError(
          verification.retryAt
            ? 'Too many attempts. Wait for the retry timer before trying again.'
            : 'The current app PIN is incorrect.',
        );
        return false;
      }
      setBusy('Erasing financial records…');
      await resetFinancialData(db);
      setNotice('Financial accounts, transactions, and revision history were permanently erased.');
      clearModalState();
      return true;
    } catch (resetError) {
      setModalError(errorMessage(resetError, 'Financial data could not be reset.'));
      return false;
    } finally {
      setBusy(null);
    }
  }

  async function exportCsv() {
    setError(null);
    setNotice(null);
    setBusy('Preparing the CSV export…');
    let file: File | null = null;
    try {
      const csv = await createFinancialCsv(db, {
        accountId: selectedAccountId,
        month: selectedMonth,
      });
      const date = new Date().toISOString().slice(0, 10);
      file = new File(Paths.cache, `FinancialTracker-transactions-${date}.csv`);
      file.create({ overwrite: true });
      await file.write(csv);
      await shareFile(file, 'text/csv', 'Export FinancialTracker transactions');
      if (file.exists) {
        file.delete();
      }
      setNotice('CSV export prepared. It contains readable financial data; store it securely.');
    } catch (exportError) {
      setError(errorMessage(exportError, 'The CSV export could not be created.'));
    } finally {
      if (file?.exists) {
        try {
          file.delete();
        } catch {
          setError('The temporary CSV could not be removed from app cache.');
        }
      }
      setBusy(null);
    }
  }

  async function runIntegrityCheck() {
    setError(null);
    setNotice(null);
    setBusy('Checking SQLite and ledger consistency…');
    try {
      const report = await verifyFinancialDataIntegrity(db);
      if (report.ok) {
        setNotice(
          `Integrity check passed: ${report.accounts} accounts, ${report.transactions} transactions, and ${report.revisions} revisions checked.`,
        );
      } else {
        setError(
          `Integrity check found ${report.issues.length} issue(s): ${report.issues.slice(0, 3).join(' ')}`,
        );
      }
    } catch (integrityError) {
      setError(errorMessage(integrityError, 'The integrity check could not be completed.'));
    } finally {
      setBusy(null);
    }
  }

  const isBusy = busy !== null;

  return (
    <View style={styles.section}>
      <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>DATA MANAGEMENT</Text>
      <View style={[styles.sectionContent, { borderColor: colors.border }]}>
        <Text style={[styles.helper, { color: colors.textSecondary }]}>
          Backups are protected by a separate passphrase. The app PIN is not used to encrypt backup files.
        </Text>
        <View style={styles.actionRow}>
          <ActionButton
            label="Create encrypted backup"
            icon="wallet"
            onPress={() => {
              setError(null);
              setNotice(null);
              setModalError(null);
              setStage('backup');
            }}
            disabled={isBusy}
          />
          <ActionButton
            label="Restore backup"
            icon="history"
            onPress={() => void selectBackup()}
            disabled={isBusy}
          />
        </View>

        <Text style={[styles.rowTitle, { color: colors.text }]}>CSV export filters</Text>
        <Text style={[styles.helper, { color: colors.textSecondary }]}>
          Voided records are included and labeled. Spreadsheet formula-like text is escaped.
        </Text>
        <View style={styles.filterRow}>
          <Pressable
            accessibilityRole="radio"
            accessibilityState={{ selected: selectedMonth === null }}
            onPress={() => setSelectedMonth(null)}
            style={[
              styles.filterOption,
              {
                backgroundColor: selectedMonth === null ? colors.mutedSurface : colors.surface,
                borderColor: selectedMonth === null ? colors.primaryAccent : colors.border,
              },
            ]}>
            <Text style={[styles.filterText, { color: colors.text }]}>All months</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Previous month"
            onPress={() => {
              const next = shiftManilaMonth(selectedMonth ?? displayMonth, -1);
              setDisplayMonth(next);
              setSelectedMonth(next);
            }}
            style={[styles.monthArrow, { borderColor: colors.border }]}>
            <Text style={[styles.filterText, { color: colors.text }]}>‹</Text>
          </Pressable>
          <Text style={[styles.monthLabel, { color: colors.text }]}>
            {selectedMonth ? formatManilaMonth(selectedMonth) : 'All months'}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Next month"
            onPress={() => {
              const next = shiftManilaMonth(selectedMonth ?? displayMonth, 1);
              setDisplayMonth(next);
              setSelectedMonth(next);
            }}
            style={[styles.monthArrow, { borderColor: colors.border }]}>
            <Text style={[styles.filterText, { color: colors.text }]}>›</Text>
          </Pressable>
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <View style={styles.filterRow}>
            <AccountFilter
              label="All accounts"
              selected={selectedAccountId === null}
              onPress={() => setSelectedAccountId(null)}
            />
            {accounts.map((account) => (
              <AccountFilter
                key={account.id}
                label={account.isArchived ? `${account.name} (archived)` : account.name}
                selected={selectedAccountId === account.id}
                onPress={() => setSelectedAccountId(account.id)}
              />
            ))}
          </View>
        </ScrollView>

        <View style={styles.actionRow}>
          <ActionButton
            label="Export CSV"
            icon="history"
            onPress={() => void exportCsv()}
            disabled={isBusy}
          />
          <ActionButton
            label="Check data integrity"
            icon="info"
            onPress={() => void runIntegrityCheck()}
            disabled={isBusy}
          />
        </View>
        <ActionButton
          label="Reset financial data"
          icon="remove"
          tone="negative"
          onPress={() => void openResetConfirmation()}
          disabled={isBusy}
        />
        <Text style={[styles.securityNote, { color: colors.textSecondary }]}>
          Reset requires the current app PIN and a typed confirmation. It does not remove your PIN
          or app preferences. Restoring replaces ledger data but preserves local PIN credentials.
        </Text>
        {isBusy ? (
          <View style={styles.progress}>
            <ActivityIndicator color={colors.primary} />
            <Text accessibilityLiveRegion="polite" style={[styles.helper, { color: colors.textSecondary }]}>
              {busy}
            </Text>
          </View>
        ) : null}
        {error ? (
          <Text accessibilityRole="alert" style={[styles.message, { color: colors.negative }]}>
            {error}
          </Text>
        ) : null}
        {notice ? (
          <Text accessibilityRole="summary" style={[styles.message, { color: colors.positive }]}>
            {notice}
          </Text>
        ) : null}
      </View>

      <Modal
        animationType="fade"
        transparent
        visible={stage !== null}
        onRequestClose={() => {
          if (!isBusy) {
            clearModalState();
          }
        }}>
        <View style={[styles.modalOverlay, { backgroundColor: colors.overlay }]}>
          <SafeAreaView style={[styles.modalPanel, { backgroundColor: colors.surface }]}>
            <ScrollView
              contentContainerStyle={styles.modalContent}
              keyboardShouldPersistTaps="handled">
              {stage === 'backup' ? (
                <>
                  <Text style={[styles.modalTitle, { color: colors.text }]}>Create encrypted backup</Text>
                  <Text style={[styles.helper, { color: colors.textSecondary }]}>
                    Use a unique passphrase with at least 12 characters. You will need it to restore
                    this file. It is never saved by FinancialTracker.
                  </Text>
                  <TextInput
                    accessibilityLabel="Backup passphrase"
                    autoCapitalize="none"
                    autoCorrect={false}
                    editable={!isBusy}
                    maxLength={128}
                    onChangeText={setBackupPassword}
                    placeholder="Backup passphrase"
                    placeholderTextColor={colors.textSecondary}
                    secureTextEntry
                    style={[styles.input, { borderColor: colors.border, color: colors.text }]}
                    value={backupPassword}
                  />
                  <TextInput
                    accessibilityLabel="Confirm backup passphrase"
                    autoCapitalize="none"
                    autoCorrect={false}
                    editable={!isBusy}
                    maxLength={128}
                    onChangeText={setBackupConfirmation}
                    placeholder="Confirm passphrase"
                    placeholderTextColor={colors.textSecondary}
                    secureTextEntry
                    style={[styles.input, { borderColor: colors.border, color: colors.text }]}
                    value={backupConfirmation}
                  />
                  <ModalActions
                    primaryLabel="Encrypt and share"
                    primaryDisabled={isBusy}
                    cancelDisabled={isBusy}
                    onPrimary={() => void createBackup()}
                    onCancel={clearModalState}
                  />
                </>
              ) : null}

              {stage === 'restore-password' ? (
                <>
                  <Text style={[styles.modalTitle, { color: colors.text }]}>Unlock backup</Text>
                  <Text style={[styles.helper, { color: colors.textSecondary }]}>
                    Enter the passphrase used when this backup was created.
                  </Text>
                  <TextInput
                    accessibilityLabel="Restore backup passphrase"
                    autoCapitalize="none"
                    autoCorrect={false}
                    editable={!isBusy}
                    maxLength={128}
                    onChangeText={setRestorePassword}
                    onSubmitEditing={() => void inspectBackup()}
                    placeholder="Backup passphrase"
                    placeholderTextColor={colors.textSecondary}
                    secureTextEntry
                    style={[styles.input, { borderColor: colors.border, color: colors.text }]}
                    value={restorePassword}
                  />
                  <ModalActions
                    primaryLabel="Verify and preview"
                    primaryDisabled={isBusy}
                    cancelDisabled={isBusy}
                    onPrimary={() => void inspectBackup()}
                    onCancel={clearModalState}
                  />
                </>
              ) : null}

              {stage === 'restore-preview' && restorePlan ? (
                <>
                  <Text style={[styles.modalTitle, { color: colors.text }]}>Review replacement</Text>
                  <Text style={[styles.helper, { color: colors.textSecondary }]}>
                    Backup created {shortDate(restorePlan.createdAt)}.
                  </Text>
                  <Text style={[styles.rowTitle, { color: colors.text }]}>
                    {restorePlan.preview.accounts} accounts · {restorePlan.preview.transactions} transactions
                  </Text>
                  <Text style={[styles.helper, { color: colors.textSecondary }]}>
                    {restorePlan.preview.voidedTransactions} voided records and {restorePlan.preview.revisions} revisions.
                  </Text>
                  <Text style={[styles.warning, { color: colors.negative }]}>
                    Continuing permanently replaces all current accounts, transactions, and revision
                    history. This cannot be undone. Your current app PIN, lock settings, and device
                    credentials are not part of the backup and will remain unchanged.
                  </Text>
                  <ModalActions
                    primaryLabel="Replace financial data"
                    destructive
                    primaryDisabled={isBusy}
                    cancelDisabled={isBusy}
                    onPrimary={() => void continueRestore()}
                    onCancel={clearModalState}
                  />
                </>
              ) : null}

              {stage === 'reset-confirm' ? (
                <>
                  <Text style={[styles.modalTitle, { color: colors.text }]}>Permanently erase financial data?</Text>
                  {resetCounts ? (
                    <Text style={[styles.rowTitle, { color: colors.text }]}>
                      {resetCounts.accounts} accounts · {resetCounts.transactions} transactions · {resetCounts.revisions} revisions
                    </Text>
                  ) : null}
                  <Text style={[styles.warning, { color: colors.negative }]}>
                    This irreversible action erases all financial accounts, balances, transactions,
                    and revision history from this device. Your app PIN and preferences will remain.
                    Create an encrypted backup first if you may need these records.
                  </Text>
                  <TextInput
                    accessibilityLabel={`Type ${RESET_CONFIRMATION} to confirm`}
                    autoCapitalize="characters"
                    autoCorrect={false}
                    editable={!isBusy}
                    onChangeText={setResetPhrase}
                    placeholder={RESET_CONFIRMATION}
                    placeholderTextColor={colors.textSecondary}
                    style={[styles.input, { borderColor: colors.border, color: colors.text }]}
                    value={resetPhrase}
                  />
                  <ModalActions
                    primaryLabel="Continue to PIN confirmation"
                    destructive
                    primaryDisabled={isBusy || resetPhrase !== RESET_CONFIRMATION}
                    cancelDisabled={isBusy}
                    onPrimary={() => void continueReset()}
                    onCancel={clearModalState}
                  />
                </>
              ) : null}

              {stage === 'restore-pin' || stage === 'reset-pin' ? (
                <PinPad
                  title={stage === 'reset-pin' ? 'Authorize financial data reset' : 'Authorize backup restore'}
                  description="Enter your current six-digit app PIN to continue."
                  error={modalError}
                  busy={isBusy}
                  busyMessage={busy ?? 'Verifying PIN…'}
                  retryAt={pinRetryAt}
                  cancelLabel="Cancel"
                  onCancel={isBusy ? undefined : clearModalState}
                  onComplete={stage === 'reset-pin' ? authorizeReset : authorizeRestore}
                />
              ) : null}

              {modalError && stage !== 'restore-pin' && stage !== 'reset-pin' ? (
                <Text accessibilityRole="alert" style={[styles.message, { color: colors.negative }]}>
                  {modalError}
                </Text>
              ) : null}
              {isBusy && stage !== 'restore-pin' && stage !== 'reset-pin' ? (
                <View style={styles.progress}>
                  <ActivityIndicator color={colors.primary} />
                  <Text style={[styles.helper, { color: colors.textSecondary }]}>{busy}</Text>
                </View>
              ) : null}
            </ScrollView>
          </SafeAreaView>
        </View>
      </Modal>
    </View>
  );
}

function AccountFilter({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  const { colors } = useAppTheme();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[
        styles.filterOption,
        {
          backgroundColor: selected ? colors.mutedSurface : colors.surface,
          borderColor: selected ? colors.primaryAccent : colors.border,
        },
      ]}>
      <Text style={[styles.filterText, { color: colors.text }]}>{label}</Text>
    </Pressable>
  );
}

function ModalActions({
  primaryLabel,
  destructive = false,
  primaryDisabled = false,
  cancelDisabled = false,
  onPrimary,
  onCancel,
}: {
  primaryLabel: string;
  destructive?: boolean;
  primaryDisabled?: boolean;
  cancelDisabled?: boolean;
  onPrimary: () => void;
  onCancel: () => void;
}) {
  const { colors } = useAppTheme();
  return (
    <View style={styles.modalActions}>
      <Pressable
        accessibilityRole="button"
        disabled={primaryDisabled}
        onPress={onPrimary}
        style={[
          styles.modalButton,
          {
            backgroundColor: destructive ? colors.negative : colors.primary,
            opacity: primaryDisabled ? 0.55 : 1,
          },
        ]}>
        <Text style={styles.primaryButtonText}>{primaryLabel}</Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        disabled={cancelDisabled}
        onPress={onCancel}
        style={[styles.cancelButton, { opacity: cancelDisabled ? 0.5 : 1 }]}>
        <Text style={[styles.cancelText, { color: colors.primary }]}>Cancel</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    gap: Spacing.xs,
  },
  sectionTitle: {
    ...Typography.caption,
    fontWeight: '700',
    letterSpacing: 0.8,
  },
  sectionContent: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingVertical: Spacing.sm,
    gap: Spacing.sm,
  },
  helper: {
    ...Typography.caption,
  },
  rowTitle: {
    ...Typography.bodyEmphasis,
  },
  securityNote: {
    ...Typography.caption,
    lineHeight: 18,
  },
  actionRow: {
    flexDirection: 'row',
    gap: Spacing.xs,
  },
  filterRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: Spacing.xs,
  },
  filterOption: {
    minHeight: 40,
    justifyContent: 'center',
    borderRadius: BorderRadius.small,
    borderWidth: 1,
    paddingHorizontal: Spacing.sm,
  },
  filterText: {
    ...Typography.caption,
  },
  monthArrow: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: BorderRadius.small,
    borderWidth: 1,
  },
  monthLabel: {
    ...Typography.bodyEmphasis,
    minWidth: 110,
    textAlign: 'center',
  },
  message: {
    ...Typography.caption,
  },
  progress: {
    minHeight: 36,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.xs,
  },
  modalOverlay: {
    flex: 1,
    justifyContent: 'center',
    padding: Spacing.md,
  },
  modalPanel: {
    width: '100%',
    maxWidth: 480,
    maxHeight: '92%',
    alignSelf: 'center',
    borderRadius: BorderRadius.medium,
    overflow: 'hidden',
  },
  modalContent: {
    padding: Spacing.md,
    gap: Spacing.md,
  },
  modalTitle: {
    ...Typography.sectionTitle,
    textAlign: 'center',
  },
  warning: {
    ...Typography.body,
    lineHeight: 22,
  },
  input: {
    minHeight: Dimensions.inputHeight,
    borderWidth: 1,
    borderRadius: BorderRadius.small,
    paddingHorizontal: Spacing.md,
    ...Typography.body,
  },
  modalActions: {
    gap: Spacing.xs,
    width: '100%',
  },
  modalButton: {
    minHeight: Dimensions.touchTarget,
    borderRadius: BorderRadius.small,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: Spacing.md,
  },
  primaryButtonText: {
    ...Typography.bodyEmphasis,
    color: '#FFFFFF',
    textAlign: 'center',
  },
  cancelButton: {
    minHeight: Dimensions.touchTarget,
    justifyContent: 'center',
    alignItems: 'center',
  },
  cancelText: {
    ...Typography.bodyEmphasis,
  },
});
