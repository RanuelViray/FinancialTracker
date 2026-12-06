import { router, useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { ActionButton } from '@/components/ActionButton';
import { AppPage } from '@/components/AppPage';
import { SectionHeading } from '@/components/SectionHeading';
import { TransactionHistoryRow } from '@/components/TransactionHistoryRow';
import { BorderRadius, Spacing, Typography } from '@/constants/theme';
import { useAppTheme } from '@/hooks/use-app-theme';
import { useAppPreferences } from '@/providers/app-preferences-provider';
import { getAccount } from '@/repositories/account-repository';
import { getAccountTransactionHistoryPage } from '@/repositories/transaction-repository';
import { archiveAccount, restoreAccount } from '@/services/account-service';
import {
  ACCOUNT_TYPE_LABELS,
  type Account,
  type TransactionHistoryRecord,
} from '@/types/finance';
import { formatVisibleCentavos } from '@/utils/privacy';

type AccountDetailsScreenProps = {
  accountId: string;
};

export function AccountDetailsScreen({ accountId }: AccountDetailsScreenProps) {
  const db = useSQLiteContext();
  const { colors } = useAppTheme();
  const { preferences } = useAppPreferences();
  const [account, setAccount] = useState<Account | null>(null);
  const [loading, setLoading] = useState(true);
  const [history, setHistory] = useState<TransactionHistoryRecord[]>([]);
  const [historyHasMore, setHistoryHasMore] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
    <AppPage
      title={account?.name ?? 'Account'}
      subtitle={account?.isArchived ? 'Archived account' : 'Account details'}>
      {loading ? (
        <ActivityIndicator color={colors.primary} />
      ) : error && !account ? (
        <Text accessibilityRole="alert" style={[styles.error, { color: colors.negative }]}>
          {error}
        </Text>
      ) : account ? (
        <>
          <View style={[styles.balancePanel, { backgroundColor: colors.primary }]}>
            <Text style={styles.balanceLabel}>AVAILABLE BALANCE</Text>
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              style={styles.balance}
              accessibilityLabel={
                preferences.hideBalances
                  ? 'Available balance hidden'
                  : `Available balance ${formatVisibleCentavos(account.balanceCentavos, false)}`
              }>
              {formatVisibleCentavos(account.balanceCentavos, preferences.hideBalances)}
            </Text>
            <Text style={styles.balanceNote}>Calculated from account history</Text>
          </View>

          <View style={styles.section}>
            <SectionHeading title="Account information" />
            <View
              style={[
                styles.details,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}>
              <DetailRow label="Type" value={ACCOUNT_TYPE_LABELS[account.accountType]} />
              <View style={[styles.divider, { backgroundColor: colors.border }]} />
              <DetailRow
                label="Classification"
                value={account.classification === 'CURRENT' ? 'Current' : 'Savings'}
              />
              <View style={[styles.divider, { backgroundColor: colors.border }]} />
              <DetailRow label="Status" value={account.isArchived ? 'Archived' : 'Active'} />
              <View style={[styles.divider, { backgroundColor: colors.border }]} />
              <DetailRow
                label="Created"
                value={new Date(account.createdAt).toLocaleDateString('en-PH')}
              />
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
              <View style={[styles.historyList, { borderTopColor: colors.border }]}>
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

          {!account.isArchived ? (
            <View style={styles.actions}>
              <ActionButton
                label="Edit account"
                icon="info"
                emphasis
                onPress={() =>
                  router.push({ pathname: '/account/[id]/edit', params: { id: account.id } })
                }
              />
              <SectionHeading title="Financial actions" />
              <ActionButton
                label="Add money to this account"
                icon="add"
                tone="positive"
                comingSoon={false}
                onPress={() =>
                  router.push({
                    pathname: '/transaction/add',
                    params: { accountId: account.id },
                  })
                }
              />
              <ActionButton
                label="Subtract money from this account"
                icon="remove"
                tone="negative"
                comingSoon={false}
                onPress={() =>
                  router.push({
                    pathname: '/transaction/subtract',
                    params: { accountId: account.id },
                  })
                }
              />
              <ActionButton
                label="Transfer from this account"
                icon="transfer"
                tone="neutral"
                comingSoon={false}
                onPress={() =>
                  router.push({
                    pathname: '/transaction/transfer',
                    params: { accountId: account.id },
                  })
                }
              />
              {account.balanceCentavos === 0 ? (
                <ActionButton
                  label={busy ? 'Archiving…' : 'Archive account'}
                  icon="remove"
                  onPress={confirmArchive}
                />
              ) : (
                <Text style={[styles.archiveHint, { color: colors.textSecondary }]}>
                  An account must have a zero balance before it can be archived.
                </Text>
              )}
            </View>
          ) : (
            <ActionButton
              label={busy ? 'Restoring…' : 'Restore account'}
              icon="add"
              emphasis
              onPress={() => void handleRestore()}
            />
          )}
        </>
      ) : null}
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
    borderRadius: BorderRadius.large,
    padding: Spacing.lg,
    gap: Spacing.xs,
  },
  balanceLabel: {
    ...Typography.caption,
    color: '#D1FAE5',
    letterSpacing: 0.8,
  },
  balance: {
    ...Typography.amount,
    color: '#FFFFFF',
  },
  balanceNote: {
    ...Typography.body,
    color: '#E5F5EA',
  },
  section: {
    gap: Spacing.md,
  },
  details: {
    borderWidth: 1,
    borderRadius: BorderRadius.medium,
    paddingHorizontal: Spacing.md,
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
  actions: {
    gap: Spacing.sm,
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
