import { router, useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { ActionButton } from '@/components/ActionButton';
import { AppPage } from '@/components/AppPage';
import { ModalHeader } from '@/components/ModalHeader';
import { SectionHeading } from '@/components/SectionHeading';
import { BorderRadius, Spacing, Typography } from '@/constants/theme';
import { useAppTheme } from '@/hooks/use-app-theme';
import { useAppFeedback } from '@/providers/app-feedback-provider';
import { useAppPreferences } from '@/providers/app-preferences-provider';
import {
  getTransactionById,
  getTransactionRevisions,
} from '@/repositories/transaction-repository';
import { deleteFinancialTransaction } from '@/services/transaction-service';
import type {
  TransactionHistoryRecord,
  TransactionRevision,
} from '@/types/finance';
import { formatVisibleCentavos } from '@/utils/privacy';
import { formatTransactionDateTime } from '@/utils/transaction-date';
import { runSubmissionOnce, type SubmissionLock } from '@/utils/submission';

type TransactionDetailsScreenProps = {
  transactionId: string;
};

function transactionLabel(transaction: TransactionHistoryRecord): string {
  if (transaction.type === 'OPENING_BALANCE') {
    return 'Opening balance';
  }
  if (transaction.type === 'TRANSFER') {
    return 'Internal transfer';
  }
  return transaction.type === 'ADD' ? 'Money added' : 'Money deducted';
}

function revisionSummary(
  snapshot: TransactionRevision['previousValues'],
  hideAmount: boolean,
): string {
  const type = transactionLabel(snapshot);
  const account = snapshot.accountName ?? 'Account unavailable';
  const amount = formatVisibleCentavos(snapshot.amountCentavos, hideAmount);
  if (snapshot.type === 'TRANSFER') {
    return `${type}: ${account} to ${snapshot.relatedAccountName ?? 'Account unavailable'} · ${amount}`;
  }
  return `${type}: ${account} · ${amount}`;
}

export function TransactionDetailsScreen({
  transactionId,
}: TransactionDetailsScreenProps) {
  const db = useSQLiteContext();
  const { colors } = useAppTheme();
  const { showSuccess } = useAppFeedback();
  const { preferences } = useAppPreferences();
  const [transaction, setTransaction] = useState<TransactionHistoryRecord | null>(null);
  const [revisions, setRevisions] = useState<TransactionRevision[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submissionLock = useRef<SubmissionLock>({ current: false });

  const loadDetails = useCallback(
    async (isCurrent: () => boolean = () => true) => {
      if (isCurrent()) {
        setLoading(true);
        setError(null);
      }
      try {
        const record = await getTransactionById(db, transactionId);
        if (!isCurrent()) {
          return;
        }
        if (!record) {
          setTransaction(null);
          setRevisions([]);
          setError('This transaction could not be found.');
          return;
        }
        const history = await getTransactionRevisions(db, transactionId);
        if (isCurrent()) {
          setTransaction(record);
          setRevisions(history);
        }
      } catch (loadError) {
        if (isCurrent()) {
          setError(
            loadError instanceof Error
              ? loadError.message
              : 'Transaction details could not be loaded.',
          );
        }
      } finally {
        if (isCurrent()) {
          setLoading(false);
        }
      }
    },
    [db, transactionId],
  );

  useFocusEffect(
    useCallback(() => {
      let isFocused = true;
      void loadDetails(() => isFocused);
      return () => {
        isFocused = false;
      };
    }, [loadDetails]),
  );

  async function deleteTransaction() {
    await runSubmissionOnce(submissionLock.current, async () => {
      setBusy(true);
      try {
        await deleteFinancialTransaction(db, transactionId);
        const message = 'Transaction deleted. Balances and reports were recalculated.';
        router.back();
        showSuccess(message);
      } catch (deleteError) {
        Alert.alert(
          'Unable to delete transaction',
          deleteError instanceof Error
            ? deleteError.message
            : 'The transaction was not changed.',
        );
        setBusy(false);
      }
    });
  }

  function confirmDelete() {
    if (!transaction || transaction.type === 'OPENING_BALANCE' || transaction.voidedAt) {
      return;
    }
    const accountLabel =
      transaction.type === 'TRANSFER'
        ? `${transaction.accountName ?? 'Account unavailable'} → ${transaction.relatedAccountName ?? 'Account unavailable'}`
        : transaction.accountName ?? 'Account unavailable';
    Alert.alert(
      'Delete transaction?',
      `${transactionLabel(transaction)} · ${formatVisibleCentavos(transaction.amountCentavos, preferences.hideBalances)}\n${accountLabel}\n\nBalances and historical summaries will be recalculated. This record will be retained in local revision history.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => void deleteTransaction(),
        },
      ],
    );
  }

  const isProtected = transaction?.type === 'OPENING_BALANCE';
  const isDeleted = Boolean(transaction?.voidedAt);
  const amountColor =
    transaction?.type === 'ADD'
      ? colors.positive
      : transaction?.type === 'SUBTRACT'
        ? colors.negative
        : transaction?.type === 'TRANSFER'
          ? colors.transfer
          : colors.textSecondary;

  return (
    <AppPage
      topBar={
        <ModalHeader
          title="Transaction details"
          subtitle={transaction ? transactionLabel(transaction) : 'Local financial record'}
          closeLabel="Back"
          closeDisabled={busy}
        />
      }>
      {loading ? (
        <ActivityIndicator color={colors.primary} />
      ) : error && !transaction ? (
        <View style={styles.section}>
          <Text accessibilityRole="alert" style={[styles.error, { color: colors.negative }]}>
            {error}
          </Text>
        </View>
      ) : transaction ? (
        <>
          <View
            style={[
              styles.amountPanel,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}>
            <Text style={[styles.typeLabel, { color: colors.textSecondary }]}>
              {transactionLabel(transaction)}
              {isDeleted ? ' · Deleted' : ''}
            </Text>
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              accessibilityRole="text"
              style={[styles.amount, { color: isDeleted ? colors.textSecondary : amountColor }]}
              accessibilityLabel={
                preferences.hideBalances
                  ? 'Transaction amount hidden'
                  : `Transaction amount ${formatVisibleCentavos(transaction.amountCentavos, false)}`
              }>
              {formatVisibleCentavos(transaction.amountCentavos, preferences.hideBalances)}
            </Text>
            {transaction.type === 'TRANSFER' ? (
              <Text style={[styles.accountText, { color: colors.textSecondary }]}>
                {transaction.accountName ?? 'Account unavailable'} →{' '}
                {transaction.relatedAccountName ?? 'Account unavailable'}
              </Text>
            ) : (
              <Text style={[styles.accountText, { color: colors.textSecondary }]}>
                {transaction.accountName ?? 'Account unavailable'}
              </Text>
            )}
          </View>

          {isProtected ? (
            <Text style={[styles.protectedNote, { color: colors.textSecondary }]}>
              Opening balance entries are protected and cannot be edited or deleted. They record
              the initial funds introduced when the account was created.
            </Text>
          ) : isDeleted ? (
            <Text style={[styles.protectedNote, { color: colors.textSecondary }]}>
              This record has been removed from financial calculations. Its original values remain
              available below for local audit history.
            </Text>
          ) : null}

          <View style={styles.section}>
            <SectionHeading title="Transaction information" />
            <View
              style={[
                styles.details,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}>
              <DetailRow label="Transaction ID" value={transaction.id} selectable />
              <Divider />
              {transaction.type === 'TRANSFER' ? (
                <>
                  <DetailRow
                    label="Source account"
                    value={transaction.accountName ?? 'Account unavailable'}
                  />
                  <Divider />
                  <DetailRow
                    label="Destination account"
                    value={transaction.relatedAccountName ?? 'Account unavailable'}
                  />
                  <Divider />
                </>
              ) : (
                <>
                  <DetailRow
                    label="Account"
                    value={transaction.accountName ?? 'Account unavailable'}
                  />
                  <Divider />
                </>
              )}
              <DetailRow
                label="Category"
                value={transaction.category ?? 'Not categorized'}
              />
              <Divider />
              <DetailRow
                label="Effective date and time"
                value={formatTransactionDateTime(transaction.occurredAt)}
              />
              <Divider />
              <DetailRow
                label="Notes"
                value={transaction.note?.trim() || 'No notes'}
              />
              <Divider />
              <DetailRow
                label="Record created"
                value={formatTransactionDateTime(transaction.createdAt)}
              />
              <Divider />
              <DetailRow
                label="Last modified"
                value={
                  transaction.updatedAt
                    ? formatTransactionDateTime(transaction.updatedAt)
                    : 'Never modified'
                }
              />
              {transaction.voidedAt ? (
                <>
                  <Divider />
                  <DetailRow
                    label="Deleted"
                    value={formatTransactionDateTime(transaction.voidedAt)}
                  />
                </>
              ) : null}
            </View>
          </View>

          {revisions.length > 0 ? (
            <View style={styles.section}>
              <SectionHeading title="Change history" detail="Local revision log" />
              <View
                style={[
                  styles.details,
                  { backgroundColor: colors.surface, borderColor: colors.border },
                ]}>
                {revisions.map((revision, index) => (
                  <View key={revision.id}>
                    {index > 0 ? <Divider /> : null}
                    <View style={styles.revision}>
                      <Text style={[styles.revisionTitle, { color: colors.text }]}>
                        {revision.modificationType === 'EDIT' ? 'Edited' : 'Deleted'}
                      </Text>
                      <Text style={[styles.revisionValue, { color: colors.textSecondary }]}>
                        Before: {revisionSummary(
                          revision.previousValues,
                          preferences.hideBalances,
                        )}
                      </Text>
                      <Text style={[styles.revisionValue, { color: colors.textSecondary }]}>
                        After: {revisionSummary(
                          revision.newValues,
                          preferences.hideBalances,
                        )}
                      </Text>
                      <Text style={[styles.revisionDate, { color: colors.textSecondary }]}>
                        {formatTransactionDateTime(revision.changedAt)}
                      </Text>
                    </View>
                  </View>
                ))}
              </View>
            </View>
          ) : null}

          {error ? (
            <Text accessibilityRole="alert" style={[styles.error, { color: colors.negative }]}>
              {error}
            </Text>
          ) : null}

          {!isProtected && !isDeleted ? (
            <View style={styles.actions}>
              <ActionButton
                label="Edit transaction"
                icon="info"
                emphasis
                comingSoon={false}
                onPress={() =>
                  router.push({
                    pathname: '/transaction/[id]/edit',
                    params: { id: transaction.id },
                  })
                }
              />
              <ActionButton
                label={busy ? 'Deleting…' : 'Delete transaction'}
                icon="remove"
                tone="negative"
                comingSoon={false}
                disabled={busy}
                onPress={confirmDelete}
              />
            </View>
          ) : null}
        </>
      ) : null}
    </AppPage>
  );
}

function DetailRow({
  label,
  value,
  selectable = false,
}: {
  label: string;
  value: string;
  selectable?: boolean;
}) {
  const { colors } = useAppTheme();
  return (
    <View style={styles.detailRow}>
      <Text style={[styles.detailLabel, { color: colors.textSecondary }]}>{label}</Text>
      <Text
        selectable={selectable}
        style={[styles.detailValue, { color: colors.text }]}>
        {value}
      </Text>
    </View>
  );
}

function Divider() {
  const { colors } = useAppTheme();
  return <View style={[styles.divider, { backgroundColor: colors.border }]} />;
}

const styles = StyleSheet.create({
  section: {
    gap: Spacing.md,
  },
  amountPanel: {
    borderWidth: 1,
    borderRadius: BorderRadius.medium,
    padding: Spacing.lg,
    gap: Spacing.xs,
  },
  typeLabel: {
    ...Typography.caption,
  },
  amount: {
    ...Typography.amount,
    maxWidth: '100%',
  },
  accountText: {
    ...Typography.body,
  },
  protectedNote: {
    ...Typography.body,
  },
  details: {
    borderWidth: 1,
    borderRadius: BorderRadius.medium,
    paddingHorizontal: Spacing.md,
  },
  detailRow: {
    minHeight: 50,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.md,
    paddingVertical: Spacing.xs,
  },
  detailLabel: {
    ...Typography.caption,
    flex: 1,
  },
  detailValue: {
    ...Typography.body,
    flex: 1.6,
    flexShrink: 1,
    textAlign: 'right',
  },
  divider: {
    height: StyleSheet.hairlineWidth,
  },
  revision: {
    paddingVertical: Spacing.md,
    gap: Spacing.xs,
  },
  revisionTitle: {
    ...Typography.bodyEmphasis,
  },
  revisionValue: {
    ...Typography.caption,
    lineHeight: 18,
  },
  revisionDate: {
    ...Typography.caption,
    marginTop: Spacing.xxs,
  },
  error: {
    ...Typography.body,
  },
  actions: {
    gap: Spacing.sm,
  },
});
