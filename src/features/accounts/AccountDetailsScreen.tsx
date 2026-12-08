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
import { AppIcon, type AppIconName } from '@/components/AppIcon';
import { AppPage } from '@/components/AppPage';
import { ModalHeader } from '@/components/ModalHeader';
import { SectionHeading } from '@/components/SectionHeading';
import { TransactionHistoryRow } from '@/components/TransactionHistoryRow';
import { BorderRadius, Dimensions, Spacing, Typography } from '@/constants/theme';
import { useAppTheme } from '@/hooks/use-app-theme';
import { useAppPreferences } from '@/providers/app-preferences-provider';
import { getAccount } from '@/repositories/account-repository';
import { getAccountTransactionHistoryPage } from '@/repositories/transaction-repository';
import { archiveAccount, restoreAccount } from '@/services/account-service';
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
                  {account.classification === 'CURRENT' ? 'Current funds' : 'Savings'}
                  {account.isArchived ? ' · Archived' : ''}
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

          {!account.isArchived ? (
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
              <DetailRow label="Status" value={account.isArchived ? 'Archived' : 'Active'} />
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
            {!account.isArchived ? (
              <ActionButton
                label="Edit account"
                icon="edit"
                onPress={() =>
                  router.push({ pathname: '/account/[id]/edit', params: { id: account.id } })
                }
              />
            ) : null}
            {account.isArchived ? (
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
