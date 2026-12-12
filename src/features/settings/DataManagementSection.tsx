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
import { AppIcon } from '@/components/AppIcon';
import { ModalHeader } from '@/components/ModalHeader';
import { PinPad } from '@/components/PinPad';
import { BorderRadius, Dimensions, Spacing, Typography } from '@/constants/theme';
import { useAppTheme } from '@/hooks/use-app-theme';
import { useAppFeedback } from '@/providers/app-feedback-provider';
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
import { formatVisibleCentavos } from '@/utils/privacy';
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
  const { showSuccess } = useAppFeedback();
  const {
    preferences,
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
  const [backupPassword, setBackupPassword] = useState('');
  const [backupConfirmation, setBackupConfirmation] = useState('');
  const [backupPasswordVisible, setBackupPasswordVisible] = useState(false);
  const [backupConfirmationVisible, setBackupConfirmationVisible] = useState(false);
  const [restorePassword, setRestorePassword] = useState('');
  const [restorePasswordVisible, setRestorePasswordVisible] = useState(false);
  const [restoreFileName, setRestoreFileName] = useState<string | null>(null);
  const [lastBackupAt, setLastBackupAt] = useState<string | null>(null);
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
    setBackupPasswordVisible(false);
    setBackupConfirmationVisible(false);
    setRestorePassword('');
    setRestorePasswordVisible(false);
    setRestoreText(null);
    setRestoreFileName(null);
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
      file = new File(Paths.cache, `Virave-${date}.ftbackup`);
      file.create({ overwrite: true });
      await file.write(encrypted);
      await shareFile(file, 'application/json', 'Save encrypted Virave backup');
      if (file.exists) {
        file.delete();
      }
      showSuccess('Encrypted backup prepared. Keep its passphrase separate; it cannot be recovered.');
      setLastBackupAt(new Date().toISOString());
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
      setBackupPasswordVisible(false);
      setBackupConfirmationVisible(false);
    }
  }

  async function selectBackup() {
    setError(null);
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
      setRestoreFileName(result.assets[0]?.name ?? 'Selected backup file');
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
      showSuccess('Financial data restored. Your existing app PIN and lock settings were preserved.');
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
      showSuccess('Financial accounts, transactions, and revision history were permanently erased.');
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
    setBusy('Preparing the CSV export…');
    let file: File | null = null;
    try {
      const csv = await createFinancialCsv(db, {
        accountId: selectedAccountId,
        month: selectedMonth,
      });
      const date = new Date().toISOString().slice(0, 10);
      file = new File(Paths.cache, `Virave-transactions-${date}.csv`);
      file.create({ overwrite: true });
      await file.write(csv);
      await shareFile(file, 'text/csv', 'Export Virave transactions');
      if (file.exists) {
        file.delete();
      }
      showSuccess('CSV export prepared. It contains readable financial data; store it securely.');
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
    setBusy('Checking SQLite and ledger consistency…');
    try {
      const report = await verifyFinancialDataIntegrity(db);
      if (report.ok) {
        showSuccess(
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
  const modalHeaderTitle =
    stage === 'backup'
      ? 'Create backup'
      : stage === 'restore-password'
        ? 'Unlock backup'
        : stage === 'restore-preview'
          ? 'Review restore'
          : stage === 'reset-confirm'
            ? 'Reset financial data'
            : null;

  return (
    <View style={styles.sections}>
      <View style={styles.section}>
        <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>DATA MANAGEMENT</Text>
        <View style={[styles.sectionContent, { borderColor: colors.border }]}>
          <Text style={[styles.helper, { color: colors.textSecondary }]}>
            Encrypted backups use a separate passphrase, never your app PIN.
          </Text>
          {lastBackupAt ? (
            <Text style={[styles.helper, { color: colors.textSecondary }]}>
              Last backup prepared this session: {shortDate(lastBackupAt)}
            </Text>
          ) : null}
          <DataAction
            icon="download"
            label="Create encrypted backup"
            detail="Protect a copy with a separate passphrase."
            disabled={isBusy}
            onPress={() => {
              setError(null);
              setModalError(null);
              setStage('backup');
            }}
          />
          <DataAction
            icon="restore"
            label="Restore backup"
            detail="Review its contents before replacing local data."
            disabled={isBusy}
            onPress={() => void selectBackup()}
          />
          <View style={[styles.sectionDivider, { backgroundColor: colors.divider }]} />
          <Text style={[styles.rowTitle, { color: colors.text }]}>CSV export scope</Text>
          <Text style={[styles.helper, { color: colors.textSecondary }]}>
            Choose all transactions or combine a month and account filter.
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
          <Text style={[styles.securityNote, { color: colors.textSecondary }]}>
            CSV files are not encrypted. Voided records are labeled and formula-like values are escaped.
          </Text>
          <ActionButton
            label="Export CSV"
            icon="download"
            emphasis
            onPress={() => void exportCsv()}
            disabled={isBusy}
            comingSoon={false}
          />
        </View>
      </View>

      <View style={styles.section}>
        <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>ADVANCED</Text>
        <View style={[styles.sectionContent, { borderColor: colors.border }]}>
          <DataAction
            icon="check"
            label="Verify local data"
            detail="Check SQLite integrity and ledger consistency."
            disabled={isBusy}
            onPress={() => void runIntegrityCheck()}
          />
          <View style={[styles.destructiveGroup, { backgroundColor: colors.negativeSoft }]}>
            <Text style={[styles.rowTitle, { color: colors.negative }]}>Reset financial data</Text>
            <Text style={[styles.helper, { color: colors.textSecondary }]}>
              Permanently erases accounts, transactions, and revision history. Your PIN and preferences remain.
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Reset financial data"
              disabled={isBusy}
              onPress={() => void openResetConfirmation()}
              style={({ pressed }) => [
                styles.resetButton,
                { borderColor: colors.negative, opacity: isBusy ? 0.5 : pressed ? 0.75 : 1 },
              ]}>
              <AppIcon name="trash" color={colors.negative} size={18} />
              <Text style={[styles.resetButtonText, { color: colors.negative }]}>Review reset</Text>
            </Pressable>
          </View>
        </View>
      </View>

      {isBusy ? (
        <View style={styles.progress}>
          <ActivityIndicator color={colors.primaryAccent} />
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
            {modalHeaderTitle ? (
              <ModalHeader
                title={modalHeaderTitle}
                closeLabel="Close"
                closeDisabled={isBusy}
                onClose={() => {
                  if (!isBusy) clearModalState();
                }}
              />
            ) : null}
            <ScrollView
              contentContainerStyle={styles.modalContent}
              keyboardShouldPersistTaps="handled">
              {stage === 'backup' ? (
                <>
                  <Text style={[styles.helper, { color: colors.textSecondary }]}>
                    Use a unique 12–128 character passphrase. It is separate from your app PIN and is never saved by Virave.
                  </Text>
                  <PasswordInput
                    label="Backup passphrase"
                    placeholder="Backup passphrase"
                    value={backupPassword}
                    visible={backupPasswordVisible}
                    disabled={isBusy}
                    onChangeText={setBackupPassword}
                    onToggleVisibility={() => setBackupPasswordVisible((value) => !value)}
                  />
                  <PasswordInput
                    label="Confirm backup passphrase"
                    placeholder="Confirm passphrase"
                    value={backupConfirmation}
                    visible={backupConfirmationVisible}
                    disabled={isBusy}
                    onChangeText={setBackupConfirmation}
                    onToggleVisibility={() => setBackupConfirmationVisible((value) => !value)}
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
                  {restoreFileName ? (
                    <Text style={[styles.selectedFile, { color: colors.text }]} numberOfLines={2}>
                      Backup file: {restoreFileName}
                    </Text>
                  ) : null}
                  <Text style={[styles.helper, { color: colors.textSecondary }]}>
                    Enter the separate passphrase used when the backup was created.
                  </Text>
                  <PasswordInput
                    label="Restore backup passphrase"
                    placeholder="Backup passphrase"
                    value={restorePassword}
                    visible={restorePasswordVisible}
                    disabled={isBusy}
                    onChangeText={setRestorePassword}
                    onSubmitEditing={() => void inspectBackup()}
                    onToggleVisibility={() => setRestorePasswordVisible((value) => !value)}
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
                  <Text style={[styles.helper, { color: colors.textSecondary }]}>
                    Backup created {shortDate(restorePlan.createdAt)}.
                  </Text>
                  <Text style={[styles.rowTitle, { color: colors.text }]}>
                    {restorePlan.preview.accounts} accounts · {restorePlan.preview.transactions} transactions
                  </Text>
                  <Text style={[styles.helper, { color: colors.textSecondary }]}>
                    {restorePlan.preview.voidedTransactions} voided records and {restorePlan.preview.revisions} revisions.
                  </Text>
                  <Text style={[styles.rowTitle, { color: colors.text }]}>
                    Total balance after restore: {formatVisibleCentavos(
                      restorePlan.preview.balanceCentavos,
                      preferences.hideBalances,
                    )}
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

function DataAction({
  icon,
  label,
  detail,
  disabled,
  onPress,
}: {
  icon: 'download' | 'restore' | 'check';
  label: string;
  detail: string;
  disabled: boolean;
  onPress: () => void;
}) {
  const { colors } = useAppTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={detail}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.dataAction, { opacity: disabled ? 0.48 : pressed ? 0.72 : 1 }]}>
      <View style={[styles.dataActionIcon, { backgroundColor: colors.mutedSurface }]}>
        <AppIcon name={icon} color={colors.accentText} size={20} />
      </View>
      <View style={styles.dataActionCopy}>
        <Text style={[styles.rowTitle, { color: colors.text }]}>{label}</Text>
        <Text style={[styles.helper, { color: colors.textSecondary }]}>{detail}</Text>
      </View>
      <AppIcon name="chevronRight" color={colors.textSecondary} size={18} />
    </Pressable>
  );
}

function PasswordInput({
  label,
  placeholder,
  value,
  visible,
  disabled,
  onChangeText,
  onSubmitEditing,
  onToggleVisibility,
}: {
  label: string;
  placeholder: string;
  value: string;
  visible: boolean;
  disabled: boolean;
  onChangeText: (value: string) => void;
  onSubmitEditing?: () => void;
  onToggleVisibility: () => void;
}) {
  const { colors } = useAppTheme();
  return (
    <View style={[styles.passwordRow, { borderColor: colors.border, backgroundColor: colors.surface }]}>
      <TextInput
        accessibilityLabel={label}
        autoCapitalize="none"
        autoCorrect={false}
        editable={!disabled}
        maxLength={128}
        onChangeText={onChangeText}
        onSubmitEditing={onSubmitEditing}
        placeholder={placeholder}
        placeholderTextColor={colors.textSecondary}
        secureTextEntry={!visible}
        style={[styles.passwordField, { color: colors.text }]}
        value={value}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={visible ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}
        accessibilityState={{ disabled }}
        disabled={disabled}
        hitSlop={6}
        onPress={onToggleVisibility}
        style={styles.passwordVisibility}>
        <AppIcon name={visible ? 'eyeOff' : 'eye'} color={colors.accentText} size={20} />
      </Pressable>
    </View>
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
        <Text style={[styles.primaryButtonText, { color: destructive ? colors.onNegative : colors.onPrimary }]}>
          {primaryLabel}
        </Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        disabled={cancelDisabled}
        onPress={onCancel}
        style={[styles.cancelButton, { opacity: cancelDisabled ? 0.5 : 1 }]}>
        <Text style={[styles.cancelText, { color: colors.accentText }]}>Cancel</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  sections: {
    gap: Spacing.lg,
  },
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
  sectionDivider: {
    height: StyleSheet.hairlineWidth,
    marginVertical: Spacing.xs,
  },
  dataAction: {
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  dataActionIcon: {
    width: 40,
    height: 40,
    borderRadius: BorderRadius.small,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  dataActionCopy: {
    flex: 1,
    gap: Spacing.xxs,
  },
  destructiveGroup: {
    borderRadius: BorderRadius.medium,
    padding: Spacing.md,
    gap: Spacing.xs,
  },
  resetButton: {
    minHeight: Dimensions.touchTarget,
    borderWidth: 1,
    borderRadius: BorderRadius.small,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.xs,
  },
  resetButtonText: {
    ...Typography.bodyEmphasis,
  },
  filterRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: Spacing.xs,
  },
  filterOption: {
    minHeight: Dimensions.touchTarget,
    justifyContent: 'center',
    borderRadius: BorderRadius.small,
    borderWidth: 1,
    paddingHorizontal: Spacing.sm,
  },
  filterText: {
    ...Typography.caption,
  },
  monthArrow: {
    width: Dimensions.touchTarget,
    height: Dimensions.touchTarget,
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
  selectedFile: {
    ...Typography.bodyEmphasis,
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
  passwordRow: {
    minHeight: Dimensions.inputHeight,
    borderWidth: 1,
    borderRadius: BorderRadius.small,
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: Spacing.md,
  },
  passwordField: {
    flex: 1,
    minWidth: 0,
    minHeight: Dimensions.inputHeight - 2,
    paddingVertical: Spacing.xs,
    ...Typography.body,
  },
  passwordVisibility: {
    width: Dimensions.touchTarget,
    height: Dimensions.touchTarget,
    alignItems: 'center',
    justifyContent: 'center',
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
