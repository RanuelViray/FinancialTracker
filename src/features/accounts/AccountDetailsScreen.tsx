import { router, useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { ActionButton } from '@/components/ActionButton';
import { AppIcon, type AppIconName } from '@/components/AppIcon';
import { AppPage } from '@/components/AppPage';
import { ModalHeader } from '@/components/ModalHeader';
import { PinPad } from '@/components/PinPad';
import { SectionHeading } from '@/components/SectionHeading';
import { TransactionHistoryRow } from '@/components/TransactionHistoryRow';
import { BorderRadius, Dimensions, Spacing, Typography } from '@/constants/theme';
import { useAppTheme } from '@/hooks/use-app-theme';
import { useAppFeedback } from '@/providers/app-feedback-provider';
import { useAppPreferences } from '@/providers/app-preferences-provider';
import { SafeAreaView } from 'react-native-safe-area-context';
import { getAccount, type AccountDeletionAssessment } from '@/repositories/account-repository';
import { getAccountTransactionHistoryPage } from '@/repositories/transaction-repository';
import {
  ACCOUNT_DELETE_CONFIRMATION,
  archiveAccount,
  deleteAccount,
  getAccountDeletionReview,
  restoreAccount,
} from '@/services/account-service';
import {
  ACCOUNT_TYPE_LABELS,
  type Account,
  type AccountIcon,
  type TransactionHistoryRecord,
} from '@/types/finance';
import { formatVisibleCentavos } from '@/utils/privacy';

type AccountDetailsScreenProps = {
  accountId: string;
};

const accountIcons: Record<AccountIcon, AppIconName> = {
  wallet: 'wallet',
  bank: 'bank',
  cash: 'cash',
  card: 'card',
};

export function AccountDetailsScreen({ accountId }: AccountDetailsScreenProps) {
  const db = useSQLiteContext();
  const { colors } = useAppTheme();
  const { preferences, pinEnabled, pinRetryAt, verifyPin, locked } = useAppPreferences();
  const { showSuccess } = useAppFeedback();
  const [account, setAccount] = useState<Account | null>(null);
  const [loading, setLoading] = useState(true);
  const [history, setHistory] = useState<TransactionHistoryRecord[]>([]);
  const [historyHasMore, setHistoryHasMore] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deleteStage, setDeleteStage] = useState<'confirm' | 'pin' | null>(null);
  const [deletionAssessment, setDeletionAssessment] = useState<AccountDeletionAssessment | null>(null);
  const [deletionAssessmentLoading, setDeletionAssessmentLoading] = useState(false);
  const [typedConfirmation, setTypedConfirmation] = useState('');
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleteCommitting, setDeleteCommitting] = useState(false);
  const deletionGeneration = useRef(0);
  const deletionInFlight = useRef(false);
  const lockedRef = useRef(locked);

  function clearDeleteDialog() {
    deletionGeneration.current += 1;
    setDeleteStage(null);
    setDeletionAssessment(null);
    setDeletionAssessmentLoading(false);
    setTypedConfirmation('');
    setDeleteError(null);
  }

  useEffect(() => {
    lockedRef.current = locked;
    if (locked && deleteStage !== null) {
      const timeout = setTimeout(() => {
        deletionGeneration.current += 1;
        setDeleteStage(null);
        setDeletionAssessment(null);
        setDeletionAssessmentLoading(false);
        setTypedConfirmation('');
        setDeleteError(null);
      }, 0);
      return () => clearTimeout(timeout);
    }
    return undefined;
  }, [locked, deleteStage]);

  useEffect(() => () => {
    deletionGeneration.current += 1;
  }, []);

  async function openDeleteDialog() {
    deletionGeneration.current += 1;
    const generation = deletionGeneration.current;
    setTypedConfirmation('');
    setDeleteError(null);
    setDeletionAssessment(null);
    setDeletionAssessmentLoading(true);
    setDeleteStage('confirm');
    try {
      const assessment = await getAccountDeletionReview(db, accountId);
      if (generation === deletionGeneration.current) {
        setDeletionAssessment(assessment);
      }
    } catch (assessmentError) {
      if (generation === deletionGeneration.current) {
        setDeleteError(
          assessmentError instanceof Error
            ? assessmentError.message
            : 'Account details could not be loaded.',
        );
      }
    } finally {
      if (generation === deletionGeneration.current) {
        setDeletionAssessmentLoading(false);
      }
    }
  }

  async function executeAccountDeletion(
    generation: number,
    confirmation: string,
    pin?: string,
  ): Promise<boolean> {
    if (generation !== deletionGeneration.current || locked || deletionInFlight.current) {
      return false;
    }
    deletionInFlight.current = true;
    setDeleteCommitting(true);
    setDeleteError(null);
    try {
      await deleteAccount(
        db,
        accountId,
        confirmation,
        {
          pinEnabled,
          pin,
          verifyPin,
          authorizationIsCurrent: () => generation === deletionGeneration.current && !lockedRef.current,
        },
      );
      showSuccess('Account deleted successfully.');
      clearDeleteDialog();
      router.replace('/accounts');
      return true;
    } catch (deleteFailure) {
      if (generation === deletionGeneration.current) {
        setDeleteError(
          deleteFailure instanceof Error
            ? deleteFailure.message
            : 'Unable to delete account. No records were changed.',
        );
        try {
          setDeletionAssessment(await getAccountDeletionReview(db, accountId));
        } catch {
          // Keep the deletion failure visible when the account can no longer be reviewed.
        }
      }
      return false;
    } finally {
      deletionInFlight.current = false;
      setDeleteCommitting(false);
    }
  }

  async function continueAccountDeletion() {
    if (typedConfirmation !== ACCOUNT_DELETE_CONFIRMATION) {
      setDeleteError(`Type ${ACCOUNT_DELETE_CONFIRMATION} exactly to confirm.`);
      return;
    }
    if (!deletionAssessment) {
      setDeleteError('Account details could not be loaded.');
      return;
    }
    setDeleteError(null);
    if (pinEnabled) {
      setDeleteStage('pin');
      return;
    }
    await executeAccountDeletion(deletionGeneration.current, typedConfirmation);
  }

  async function authorizeAndDelete(pin: string): Promise<boolean> {
    const generation = deletionGeneration.current;
    if (deleteStage !== 'pin' || generation !== deletionGeneration.current || lockedRef.current) {
      return false;
    }
    return executeAccountDeletion(generation, typedConfirmation, pin);
  }

  const loadAccount = useCallback(
    async (isCurrent: () => boolean = () => true) => {
      if (isCurrent()) {
        setLoading(true);
        setError(null);
        setHistory([]);
        setHistoryHasMore(false);
        setHistoryError(null);
      }
      try {
        const current = await getAccount(db, accountId);
        if (!isCurrent()) {
          return;
        }
        if (!current) {
          setAccount(null);
          setError('This account could not be found.');
        } else {
          setAccount(current);
          try {
            const page = await getAccountTransactionHistoryPage(db, accountId, 10);
            if (isCurrent()) {
              setHistory(page.items);
              setHistoryHasMore(page.hasMore);
            }
          } catch (historyLoadError) {
            if (isCurrent()) {
              setHistoryError(
                historyLoadError instanceof Error
                  ? historyLoadError.message
                  : 'Account transaction history could not be loaded.',
              );
            }
          }
        }
      } catch (loadError) {
        if (isCurrent()) {
          setError(
            loadError instanceof Error ? loadError.message : 'Unable to load this account.',
          );
        }
      } finally {
        if (isCurrent()) {
          setLoading(false);
        }
      }
    },
    [accountId, db],
  );

  const refreshAccount = useCallback(() => loadAccount(), [loadAccount]);

  useFocusEffect(
    useCallback(() => {
      let isFocused = true;
      void loadAccount(() => isFocused);
      return () => {
        isFocused = false;
      };
    }, [loadAccount]),
  );

  async function handleArchive() {
    setBusy(true);
    try {
      await archiveAccount(db, accountId);
      await refreshAccount();
    } catch (archiveError) {
      setError(
        archiveError instanceof Error ? archiveError.message : 'Unable to archive this account.',
      );
    } finally {
      setBusy(false);
    }
  }

  function confirmArchive() {
    Alert.alert(
      'Archive account?',
      'This account will be hidden from active totals. It can be restored later.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Archive', style: 'destructive', onPress: () => void handleArchive() },
      ],
    );
  }

  async function handleRestore() {
    setBusy(true);
    try {
      await restoreAccount(db, accountId);
      await refreshAccount();
    } catch (restoreError) {
      setError(
        restoreError instanceof Error ? restoreError.message : 'Unable to restore this account.',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <AppPage topBar={<ModalHeader title="Account details" closeLabel="Back" />}>
      {loading ? (
        <ActivityIndicator color={colors.primary} />
      ) : error && !account ? (
        <Text accessibilityRole="alert" style={[styles.error, { color: colors.negative }]}>
          {error}
        </Text>
      ) : account ? (
        <>
          <View style={styles.balancePanel}>
            <View style={styles.accountIdentity}>
              <View style={[styles.accountIcon, { backgroundColor: `${account.color}20` }]}>
                {account.icon ? (
                  <AppIcon name={accountIcons[account.icon]} color={account.color} size={22} />
                ) : (
                  <Text style={[styles.accountInitial, { color: account.color }]}>
                    {account.name.slice(0, 1).toUpperCase()}
                  </Text>
                )}
              </View>
              <View style={styles.accountIdentityCopy}>
                <Text style={[styles.accountName, { color: colors.text }]} numberOfLines={2}>
                  {account.name}
                </Text>
                <Text style={[styles.accountMeta, { color: colors.textSecondary }]}>
                  {ACCOUNT_TYPE_LABELS[account.accountType]} ·{' '}
                  {account.accountType === 'PHYSICAL_CASH'
                    ? 'Physical Cash'
                    : account.classification === 'CURRENT' ? 'Current funds' : 'Savings'}
                  {account.isDeleted ? ' · Deleted' : account.isArchived ? ' · Archived' : ''}
                </Text>
              </View>
            </View>
            <Text style={[styles.balanceLabel, { color: colors.textSecondary }]}>AVAILABLE BALANCE</Text>
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.72}
              style={[styles.balance, { color: colors.text }]}
              accessibilityLabel={
                preferences.hideBalances
                  ? 'Available balance hidden'
                  : `Available balance ${formatVisibleCentavos(account.balanceCentavos, false)}`
              }>
              {formatVisibleCentavos(account.balanceCentavos, preferences.hideBalances)}
            </Text>
            <Text style={[styles.balanceNote, { color: colors.textSecondary }]}>Calculated from account history</Text>
          </View>

          {!account.isArchived && !account.isDeleted ? (
            <View style={styles.section}>
              <SectionHeading title="Move money" />
              <View style={styles.moneyActions}>
                <ActionButton
                  label="Add money"
                  icon="add"
                  tone="positive"
                  stacked
                  comingSoon={false}
                  onPress={() =>
                    router.push({ pathname: '/transaction/add', params: { accountId: account.id } })
                  }
                />
                <ActionButton
                  label="Spend"
                  icon="remove"
                  tone="negative"
                  stacked
                  comingSoon={false}
                  onPress={() =>
                    router.push({ pathname: '/transaction/subtract', params: { accountId: account.id } })
                  }
                />
                <ActionButton
                  label="Transfer"
                  icon="transfer"
                  tone="neutral"
                  stacked
                  comingSoon={false}
                  onPress={() =>
                    router.push({ pathname: '/transaction/transfer', params: { accountId: account.id } })
                  }
                />
              </View>
            </View>
          ) : null}

          <View style={styles.section}>
            <SectionHeading title="Account information" />
            <View
              style={[
                styles.details,
                { borderColor: colors.divider },
              ]}>
              <DetailRow label="Status" value={account.isDeleted ? 'Deleted' : account.isArchived ? 'Archived' : 'Active'} />
              <View style={[styles.divider, { backgroundColor: colors.divider }]} />
              <DetailRow label="Created" value={new Date(account.createdAt).toLocaleDateString('en-PH')} />
            </View>
          </View>

          <View style={styles.section}>
            <SectionHeading
              title="Transaction history"
              detail={`${history.length}${historyHasMore ? '+' : ''} records`}
            />
            {historyError ? (
              <Text accessibilityRole="alert" style={[styles.error, { color: colors.negative }]}>
                {historyError}
              </Text>
            ) : history.length === 0 ? (
              <Text style={[styles.historyEmpty, { color: colors.textSecondary }]}>
                No transaction history is available for this account.
              </Text>
            ) : (
              <View style={[styles.historyList, { borderTopColor: colors.divider }]}>
                {history.map((transaction) => (
                  <TransactionHistoryRow
                    key={transaction.id}
                    accountContextId={account.id}
                    showDate
                    transaction={transaction}
                    onPress={() =>
                      router.push({
                        pathname: '/transaction/[id]',
                        params: { id: transaction.id },
                      })
                    }
                  />
                ))}
              </View>
            )}
            <ActionButton
              label="View full account history"
              icon="history"
              comingSoon={false}
              onPress={() =>
                router.push({
                  pathname: '/history',
                  params: { accountId: account.id },
                })
              }
            />
          </View>

          {error ? (
            <Text accessibilityRole="alert" style={[styles.error, { color: colors.negative }]}>
              {error}
            </Text>
          ) : null}

          <View style={styles.section}>
            <SectionHeading title="Account settings" />
            {!account.isArchived && !account.isDeleted ? (
              <ActionButton
                label="Edit account"
                icon="edit"
                onPress={() =>
                  router.push({ pathname: '/account/[id]/edit', params: { id: account.id } })
                }
              />
            ) : null}
            {account.isDeleted ? null : account.isArchived ? (
              <ActionButton
                label={busy ? 'Restoring…' : 'Restore account'}
                icon="restore"
                emphasis
                disabled={busy}
                onPress={() => void handleRestore()}
              />
            ) : account.balanceCentavos === 0 ? (
              <ActionButton
                label={busy ? 'Archiving…' : 'Archive account'}
                icon="archive"
                tone="negative"
                emphasis
                disabled={busy}
                onPress={confirmArchive}
              />
            ) : (
              <Text style={[styles.archiveHint, { color: colors.textSecondary }]}>
                An account must have a zero balance before it can be archived.
              </Text>
            )}
          </View>

          {!account.isDeleted ? <View style={[styles.dangerZone, { backgroundColor: colors.negativeSoft, borderColor: colors.negative }]}>
            <SectionHeading title="Danger Zone" />
            <Text style={[styles.archiveHint, { color: colors.textSecondary }]}>
              Delete this account from your active financial overview while preserving its historical records.
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Delete account"
              disabled={busy || deleteCommitting}
              onPress={() => void openDeleteDialog()}
              style={({ pressed }) => [
                styles.deleteAction,
                { borderColor: colors.negative, opacity: busy || deleteCommitting ? 0.5 : pressed ? 0.75 : 1 },
              ]}>
              <AppIcon name="trash" color={colors.negative} size={18} />
              <Text style={[styles.deleteActionLabel, { color: colors.negative }]}>Delete account</Text>
            </Pressable>
          </View> : null}
        </>
      ) : null}
      <Modal
        animationType="slide"
        transparent
        visible={deleteStage !== null}
        onRequestClose={() => {
          if (!deleteCommitting) clearDeleteDialog();
        }}>
        <View style={[styles.deleteOverlay, { backgroundColor: colors.overlay }]}>
          <KeyboardAvoidingView
            behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
            style={styles.deleteKeyboardAvoider}>
            <SafeAreaView style={[styles.deleteModal, { backgroundColor: colors.surface }]}>
              <ModalHeader
                title={deleteStage === 'pin' ? 'Confirm your app PIN' : 'Delete account'}
                closeLabel="Cancel"
                closeDisabled={deleteCommitting}
                onClose={() => {
                  if (!deleteCommitting) clearDeleteDialog();
                }}
              />
              <ScrollView
                contentContainerStyle={styles.deleteModalContent}
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}>
                {deleteStage === 'pin' ? (
                  <PinPad
                    title="Authorize account deletion"
                    description="Enter your current six-digit app PIN to delete this account."
                    error={deleteError}
                    busy={deleteCommitting}
                    busyMessage="Deleting account securely…"
                    retryAt={pinRetryAt}
                    cancelLabel="Cancel deletion"
                    onCancel={() => {
                      if (!deleteCommitting) clearDeleteDialog();
                    }}
                    onComplete={authorizeAndDelete}
                  />
                ) : (
                  <>
                    <Text style={[styles.deleteIntro, { color: colors.textSecondary }]}>Review the account details before deleting.</Text>
                    {deletionAssessmentLoading ? (
                      <ActivityIndicator color={colors.primary} />
                    ) : deletionAssessment ? (
                      <View style={[styles.deleteReview, { borderColor: colors.divider }]}>
                        <DetailRow label="Account" value={deletionAssessment.account.name} />
                        <View style={[styles.divider, { backgroundColor: colors.divider }]} />
                        <DetailRow label="Account type" value={ACCOUNT_TYPE_LABELS[deletionAssessment.account.accountType]} />
                        <View style={[styles.divider, { backgroundColor: colors.divider }]} />
                        <DetailRow
                          label="Current balance"
                          value={formatVisibleCentavos(
                            deletionAssessment.account.balanceCentavos,
                            preferences.hideBalances,
                          )}
                        />
                        <View style={[styles.divider, { backgroundColor: colors.divider }]} />
                        <DetailRow label="Associated transaction count" value={`${deletionAssessment.transactionCount}`} />
                      </View>
                    ) : (
                      <Text accessibilityRole="alert" style={[styles.deleteError, { color: colors.negative }]}>
                        {deleteError ?? 'Account details could not be loaded.'}
                      </Text>
                    )}
                    <Text style={[styles.deleteIntro, { color: colors.textSecondary }]}>
                      Deleting this account will remove it and its remaining balance from your active financial overview. Historical transaction records will be preserved.
                    </Text>
                    <View style={styles.deleteField}>
                      <Text style={[styles.deleteFieldLabel, { color: colors.text }]}>Type DELETE to confirm</Text>
                      <TextInput
                        accessibilityLabel="Type DELETE to confirm account deletion"
                        autoCapitalize="characters"
                        autoCorrect={false}
                        autoComplete="off"
                        editable={!deletionAssessmentLoading && !deleteCommitting}
                        maxLength={ACCOUNT_DELETE_CONFIRMATION.length + 1}
                        onChangeText={(value) => {
                          setTypedConfirmation(value);
                          setDeleteError(value === ACCOUNT_DELETE_CONFIRMATION || value.length === 0
                            ? null
                            : `Enter ${ACCOUNT_DELETE_CONFIRMATION} exactly. Do not add spaces or other characters.`);
                        }}
                        onSubmitEditing={() => void continueAccountDeletion()}
                        returnKeyType="done"
                        style={[styles.deleteInput, { backgroundColor: colors.background, borderColor: colors.border, color: colors.text }]}
                        value={typedConfirmation}
                      />
                      <Text style={[styles.deleteHint, { color: typedConfirmation === ACCOUNT_DELETE_CONFIRMATION ? colors.positive : colors.textSecondary }]}>
                        {typedConfirmation === ACCOUNT_DELETE_CONFIRMATION
                          ? 'Confirmation matches.'
                          : 'Confirmation must match exactly, including uppercase letters.'}
                      </Text>
                    </View>
                    {deleteError ? (
                      <Text accessibilityRole="alert" style={[styles.deleteError, { color: colors.negative }]}>
                        {deleteError}
                      </Text>
                    ) : null}
                    <View style={styles.deleteActions}>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="Cancel account deletion"
                        disabled={deleteCommitting}
                        onPress={() => clearDeleteDialog()}
                        style={[styles.deleteButton, { borderColor: colors.border, opacity: deleteCommitting ? 0.5 : 1 }]}>
                        <Text style={[styles.deleteButtonLabel, { color: colors.text }]}>Cancel</Text>
                      </Pressable>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="Confirm delete account"
                        accessibilityState={{ disabled: deletionAssessmentLoading || !deletionAssessment || typedConfirmation !== ACCOUNT_DELETE_CONFIRMATION || deleteCommitting }}
                        disabled={deletionAssessmentLoading || !deletionAssessment || typedConfirmation !== ACCOUNT_DELETE_CONFIRMATION || deleteCommitting}
                        onPress={() => void continueAccountDeletion()}
                        style={({ pressed }) => [
                          styles.deleteButton,
                          styles.deleteConfirmButton,
                          { backgroundColor: colors.negative, borderColor: colors.negative, opacity: deletionAssessmentLoading || !deletionAssessment || typedConfirmation !== ACCOUNT_DELETE_CONFIRMATION || deleteCommitting ? 0.45 : pressed ? 0.8 : 1 },
                        ]}>
                        <Text style={[styles.deleteButtonLabel, { color: colors.onNegative }]}>
                          Delete Account
                        </Text>
                      </Pressable>
                    </View>
                  </>
                )}
              </ScrollView>
            </SafeAreaView>
          </KeyboardAvoidingView>
        </View>
      </Modal>
    </AppPage>
  );
}

function DetailRow({ label, value }: { label: string; value: string }) {
  const { colors } = useAppTheme();

  return (
    <View style={styles.detailRow}>
      <Text style={[styles.detailLabel, { color: colors.textSecondary }]}>{label}</Text>
      <Text style={[styles.detailValue, { color: colors.text }]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  balancePanel: {
    paddingVertical: Spacing.sm,
    gap: Spacing.xs,
  },
  accountIdentity: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    marginBottom: Spacing.sm,
  },
  accountIcon: {
    width: Dimensions.accountAvatar,
    height: Dimensions.accountAvatar,
    borderRadius: BorderRadius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  accountInitial: {
    ...Typography.sectionTitle,
  },
  accountIdentityCopy: {
    flex: 1,
    minWidth: 0,
    gap: Spacing.xxs,
  },
  accountName: {
    ...Typography.sectionTitle,
  },
  accountMeta: {
    ...Typography.caption,
  },
  balanceLabel: {
    ...Typography.caption,
    letterSpacing: 0.8,
  },
  balance: {
    ...Typography.amount,
    flexShrink: 1,
  },
  balanceNote: {
    ...Typography.body,
  },
  section: {
    gap: Spacing.md,
  },
  dangerZone: {
    borderWidth: 1,
    borderRadius: BorderRadius.medium,
    padding: Spacing.md,
    gap: Spacing.md,
  },
  deleteAction: {
    minHeight: Dimensions.touchTarget,
    borderWidth: 1,
    borderRadius: BorderRadius.small,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.xs,
  },
  deleteActionLabel: {
    ...Typography.bodyEmphasis,
  },
  deleteOverlay: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  deleteKeyboardAvoider: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  deleteModal: {
    width: '100%',
    maxWidth: 560,
    maxHeight: '94%',
    alignSelf: 'center',
    borderTopLeftRadius: BorderRadius.large,
    borderTopRightRadius: BorderRadius.large,
    overflow: 'hidden',
  },
  deleteModalContent: {
    gap: Spacing.md,
    paddingHorizontal: Spacing.md,
    paddingBottom: Spacing.xl,
  },
  deleteIntro: {
    ...Typography.body,
  },
  deleteReview: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  deleteField: {
    gap: Spacing.xs,
  },
  deleteFieldLabel: {
    ...Typography.bodyEmphasis,
  },
  deleteInput: {
    minHeight: Dimensions.inputHeight,
    borderWidth: 1,
    borderRadius: BorderRadius.small,
    paddingHorizontal: Spacing.md,
    ...Typography.bodyEmphasis,
    letterSpacing: 1,
  },
  deleteHint: {
    ...Typography.caption,
  },
  deleteError: {
    ...Typography.body,
  },
  deleteActions: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  deleteButton: {
    minHeight: Dimensions.touchTarget,
    flex: 1,
    borderWidth: 1,
    borderRadius: BorderRadius.small,
    paddingHorizontal: Spacing.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  deleteConfirmButton: {
    borderWidth: 1,
  },
  deleteButtonLabel: {
    ...Typography.bodyEmphasis,
    textAlign: 'center',
  },
  details: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  detailRow: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.md,
  },
  detailLabel: {
    ...Typography.body,
  },
  detailValue: {
    ...Typography.bodyEmphasis,
    flexShrink: 1,
    textAlign: 'right',
  },
  divider: {
    height: StyleSheet.hairlineWidth,
  },
  moneyActions: {
    flexDirection: 'row',
    gap: Spacing.xs,
  },
  archiveHint: {
    ...Typography.caption,
    textAlign: 'center',
  },
  historyList: {
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  historyEmpty: {
    ...Typography.body,
  },
  error: {
    ...Typography.body,
  },
});
