import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { AccountListItem } from '@/components/AccountListItem';
import { AppIcon } from '@/components/AppIcon';
import { AppPage } from '@/components/AppPage';
import { EmptyState } from '@/components/EmptyState';
import { ViraveBrandHeader } from '@/components/ViraveBrandHeader';
import { SectionHeading } from '@/components/SectionHeading';
import { BorderRadius, Dimensions, Spacing, Typography } from '@/constants/theme';
import { useAppTheme } from '@/hooks/use-app-theme';
import { useFinanceSnapshot } from '@/hooks/use-finance-snapshot';
import { useAppPreferences } from '@/providers/app-preferences-provider';
import { restoreAccount } from '@/services/account-service';
import type { Account, AccountClassification } from '@/types/finance';
import { formatVisibleCentavos } from '@/utils/privacy';

type AccountFilter = 'ALL' | AccountClassification;
const FILTERS: { value: AccountFilter; label: string }[] = [
  { value: 'ALL', label: 'All' },
  { value: 'CURRENT', label: 'Current' },
  { value: 'SAVINGS', label: 'Savings' },
  { value: 'PHYSICAL_CASH', label: 'Physical Cash' },
];

export function AccountsScreen() {
  const db = useSQLiteContext();
  const { colors } = useAppTheme();
  const { accounts, summary, loading, error, refresh } = useFinanceSnapshot({
    includeArchived: true,
    includeRecentTransactions: false,
    includeMonthlySummary: false,
  });
  const { preferences } = useAppPreferences();
  const [actionError, setActionError] = useState<string | null>(null);
  const [filter, setFilter] = useState<AccountFilter>('ALL');
  const [showArchived, setShowArchived] = useState(false);
  const activeAccounts = accounts.filter((account) => !account.isArchived);
  const archivedAccounts = accounts.filter((account) => account.isArchived);
  const filteredAccounts =
    filter === 'ALL'
      ? activeAccounts
      : activeAccounts.filter((account) => account.classification === filter);
  const currentAccounts = filteredAccounts.filter((account) => account.classification === 'CURRENT');
  const savingsAccounts = filteredAccounts.filter((account) => account.classification === 'SAVINGS');
  const physicalCashAccounts = filteredAccounts.filter((account) => account.accountType === 'PHYSICAL_CASH');

  async function handleRestore(accountId: string) {
    setActionError(null);
    try {
      await restoreAccount(db, accountId);
      refresh();
    } catch (restoreError) {
      setActionError(
        restoreError instanceof Error ? restoreError.message : 'Unable to restore this account.',
      );
    }
  }

  return (
    <AppPage>
      <ViraveBrandHeader />
      <View style={styles.screenHeading}>
        <Text style={[styles.screenTitle, { color: colors.text }]}>Accounts</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Add account"
          onPress={() => router.push('/account/new')}
          style={({ pressed }) => [styles.addAccount, { backgroundColor: colors.primary, opacity: pressed ? 0.82 : 1 }]}>
          <AppIcon name="add" color={colors.onPrimary} size={18} />
          <Text style={[styles.addAccountLabel, { color: colors.onPrimary }]}>Add</Text>
        </Pressable>
      </View>
      {!loading && !error ? (
        <View style={[styles.totalSummary, { borderColor: colors.divider }]}>
          <View style={styles.totalCopy}>
            <Text style={[styles.totalLabel, { color: colors.textSecondary }]}>Active balance</Text>
            <Text
              adjustsFontSizeToFit
              minimumFontScale={0.8}
              numberOfLines={1}
              style={[styles.totalBalance, { color: colors.text }]}
              accessibilityLabel={preferences.hideBalances ? 'Active balance hidden' : undefined}>
              {formatVisibleCentavos(summary.overallCentavos, preferences.hideBalances)}
            </Text>
          </View>
          <Text style={[styles.totalCount, { color: colors.textSecondary }]}>
            {summary.accountCount} {summary.accountCount === 1 ? 'account' : 'accounts'}
          </Text>
        </View>
      ) : null}

      {loading ? (
        <ActivityIndicator color={colors.primary} />
      ) : error ? (
        <InlineError message={error} />
      ) : (
        <>
          <View style={styles.section}>
            <SectionHeading title="Active accounts" detail={`${activeAccounts.length}`} />
            <View accessibilityRole="radiogroup" style={styles.filters}>
              {FILTERS.map((item) => (
                <Pressable
                  key={item.value}
                  accessibilityRole="radio"
                  accessibilityLabel={`${item.label} accounts`}
                  accessibilityState={{ selected: filter === item.value }}
                  onPress={() => setFilter(item.value)}
                  style={[
                    styles.filter,
                    {
                      backgroundColor: filter === item.value ? colors.primarySoft : 'transparent',
                      borderColor: filter === item.value ? colors.primaryAccent : colors.divider,
                    },
                  ]}>
                  <Text
                    style={[
                      styles.filterLabel,
                      { color: filter === item.value ? colors.accentText : colors.textSecondary },
                    ]}>
                    {item.label}
                  </Text>
                </Pressable>
              ))}
            </View>
            {activeAccounts.length === 0 ? (
              <EmptyState
                icon="accounts"
                title="No active accounts"
                description="Create an account to see its current balance here."
                actionLabel="Add account"
                onActionPress={() => router.push('/account/new')}
              />
            ) : (
              <>
                {filter === 'CURRENT' || currentAccounts.length > 0 ? (
                  <AccountGroup
                    title="Current funds"
                    accounts={currentAccounts}
                    totalCentavos={summary.currentCentavos}
                    hidden={preferences.hideBalances}
                    emptyLabel={filter === 'CURRENT' ? 'No current accounts yet.' : undefined}
                  />
                ) : null}
                {filter === 'SAVINGS' || savingsAccounts.length > 0 ? (
                  <AccountGroup
                    title="Savings"
                    accounts={savingsAccounts}
                    totalCentavos={summary.savingsCentavos}
                    hidden={preferences.hideBalances}
                    emptyLabel={filter === 'SAVINGS' ? 'No savings accounts yet.' : undefined}
                  />
                ) : null}
                {filter === 'PHYSICAL_CASH' || physicalCashAccounts.length > 0 ? (
                  <AccountGroup
                    title="Physical Cash"
                    accounts={physicalCashAccounts}
                    totalCentavos={summary.physicalCashCentavos}
                    hidden={preferences.hideBalances}
                    emptyLabel={filter === 'PHYSICAL_CASH' ? 'No Physical Cash accounts yet.' : undefined}
                  />
                ) : null}
              </>
            )}
          </View>

          {archivedAccounts.length > 0 ? (
            <View style={styles.section}>
              <SectionHeading
                title="Archived accounts"
                detail={`${archivedAccounts.length}`}
                actionLabel={showArchived ? 'Hide' : 'Show'}
                onActionPress={() => setShowArchived((visible) => !visible)}
              />
              {showArchived ? (
                <View style={styles.list}>
                  {archivedAccounts.map((account) => (
                    <AccountListItem
                      key={account.id}
                      account={account}
                      onPress={() =>
                        router.push({ pathname: '/account/[id]', params: { id: account.id } })
                      }>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Restore ${account.name}`}
                        onPress={() => void handleRestore(account.id)}
                        style={({ pressed }) => [
                          styles.restoreButton,
                          { borderTopColor: colors.divider, opacity: pressed ? 0.72 : 1 },
                        ]}>
                        <AppIcon name="restore" color={colors.accentText} size={17} />
                        <Text style={[styles.restoreLabel, { color: colors.accentText }]}>Restore</Text>
                      </Pressable>
                    </AccountListItem>
                  ))}
                </View>
              ) : null}
            </View>
          ) : null}
        </>
      )}

      {actionError ? <InlineError message={actionError} /> : null}
    </AppPage>
  );
}

function AccountGroup({
  title,
  accounts,
  totalCentavos,
  hidden,
  emptyLabel,
}: {
  title: string;
  accounts: Account[];
  totalCentavos: number;
  hidden: boolean;
  emptyLabel?: string;
}) {
  const { colors } = useAppTheme();

  return (
    <View style={styles.group}>
      <View style={styles.groupHeading}>
        <Text style={[styles.groupTitle, { color: colors.text }]}>{title}</Text>
        <View style={styles.groupTotals}>
          <Text style={[styles.groupCount, { color: colors.textSecondary }]}>{accounts.length}</Text>
          <Text
            adjustsFontSizeToFit
            minimumFontScale={0.8}
            numberOfLines={1}
            style={[styles.groupBalance, { color: colors.text }]}
            accessibilityLabel={hidden ? `${title} balance hidden` : undefined}>
            {formatVisibleCentavos(totalCentavos, hidden)}
          </Text>
        </View>
      </View>
      {accounts.length > 0 ? (
        <View style={styles.list}>
          {accounts.map((account) => (
            <AccountListItem
              key={account.id}
              account={account}
              onPress={() =>
                router.push({ pathname: '/account/[id]', params: { id: account.id } })
              }
            />
          ))}
        </View>
      ) : emptyLabel ? (
        <Text style={[styles.emptyLabel, { color: colors.textSecondary }]}>{emptyLabel}</Text>
      ) : null}
    </View>
  );
}

function InlineError({ message }: { message: string }) {
  const { colors } = useAppTheme();

  return (
    <Text accessibilityRole="alert" style={[styles.error, { color: colors.negative }]}>
      {message}
    </Text>
  );
}

const styles = StyleSheet.create({
  screenHeading: {
    minHeight: Dimensions.touchTarget,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.md,
  },
  screenTitle: {
    ...Typography.sectionTitle,
  },
  totalSummary: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
    minHeight: 82,
    paddingVertical: Spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.md,
  },
  totalLabel: {
    ...Typography.caption,
  },
  totalCopy: {
    flex: 1,
    minWidth: 0,
  },
  totalBalance: {
    ...Typography.amountCompact,
    flexShrink: 1,
  },
  totalCount: {
    ...Typography.captionEmphasis,
  },
  addAccount: {
    minWidth: Dimensions.touchTarget,
    minHeight: Dimensions.touchTarget,
    paddingHorizontal: Spacing.sm,
    borderRadius: BorderRadius.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.xxs,
  },
  addAccountLabel: {
    ...Typography.captionEmphasis,
  },
  section: {
    gap: Spacing.md,
  },
  filters: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.xs,
  },
  filter: {
    flexGrow: 1,
    flexShrink: 0,
    minHeight: Dimensions.touchTarget,
    borderWidth: 1,
    borderRadius: BorderRadius.pill,
    paddingHorizontal: Spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterLabel: {
    ...Typography.captionEmphasis,
  },
  group: {
    gap: Spacing.xxs,
  },
  groupHeading: {
    minHeight: 36,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.md,
  },
  groupTitle: {
    ...Typography.bodyEmphasis,
  },
  groupCount: {
    ...Typography.caption,
  },
  groupTotals: {
    alignItems: 'flex-end',
    gap: Spacing.xxs,
  },
  groupBalance: {
    ...Typography.numeric,
  },
  emptyLabel: {
    ...Typography.caption,
    paddingVertical: Spacing.sm,
  },
  list: {
    gap: 0,
  },
  restoreButton: {
    minHeight: Dimensions.touchTarget,
    borderTopWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    gap: Spacing.xxs,
    paddingHorizontal: Spacing.md,
  },
  restoreLabel: {
    ...Typography.bodyEmphasis,
  },
  error: {
    ...Typography.body,
  },
});
