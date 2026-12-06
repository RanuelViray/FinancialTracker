import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { AccountListItem } from '@/components/AccountListItem';
import { ActionButton } from '@/components/ActionButton';
import { AppPage } from '@/components/AppPage';
import { EmptyState } from '@/components/EmptyState';
import { RecentTransactionList } from '@/components/RecentTransactionList';
import { SectionHeading } from '@/components/SectionHeading';
import { BorderRadius, Dimensions, Spacing, Typography } from '@/constants/theme';
import { useAppTheme } from '@/hooks/use-app-theme';
import { useFinanceSnapshot } from '@/hooks/use-finance-snapshot';
import { useAppPreferences } from '@/providers/app-preferences-provider';
import { formatVisibleCentavos } from '@/utils/privacy';
import { formatManilaMonth, getCurrentManilaMonth } from '@/utils/transaction-date';

export function HomeScreen() {
  const { colors } = useAppTheme();
  const {
    accounts,
    recentTransactions,
    summary,
    monthlySummary,
    loading,
    error,
  } = useFinanceSnapshot();
  const { preferences, updatePreference } = useAppPreferences();
  const [preferenceError, setPreferenceError] = useState<string | null>(null);
  const balancesHidden = preferences.hideBalances;
  const monthLabel = formatManilaMonth(getCurrentManilaMonth());
  const currentShare =
    summary.overallCentavos > 0
      ? (summary.currentCentavos / summary.overallCentavos) * 100
      : 0;
  const savingsShare =
    summary.overallCentavos > 0
      ? (summary.savingsCentavos / summary.overallCentavos) * 100
      : 0;

  async function toggleBalanceVisibility() {
    setPreferenceError(null);
    try {
      await updatePreference('hideBalances', !balancesHidden);
    } catch (toggleError) {
      setPreferenceError(
        toggleError instanceof Error
          ? toggleError.message
          : 'Balance visibility preference could not be saved.',
      );
    }
  }

  return (
    <AppPage title="Home" subtitle="Your finances at a glance.">
      <View style={[styles.balancePanel, { backgroundColor: colors.primary }]}>
        <View style={styles.balanceHeading}>
          <Text style={styles.balanceLabel}>TOTAL BALANCE</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={balancesHidden ? 'Show balances' : 'Hide balances'}
            accessibilityState={{ selected: balancesHidden }}
            onPress={() => void toggleBalanceVisibility()}
            hitSlop={8}
            style={styles.visibilityButton}>
            <Text style={styles.visibilityLabel}>{balancesHidden ? 'Show' : 'Hide'}</Text>
          </Pressable>
        </View>
        {error ? (
          <Text style={styles.balanceNote}>Unavailable</Text>
        ) : loading ? (
          <ActivityIndicator color="#FFFFFF" />
        ) : (
          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            style={styles.balanceAmount}
            accessibilityLabel={
              balancesHidden
                ? 'Total balance hidden'
                : `Total balance ${formatVisibleCentavos(summary.overallCentavos, false)}`
            }>
            {formatVisibleCentavos(summary.overallCentavos, balancesHidden)}
          </Text>
        )}
        <Text style={styles.balanceNote}>Across all active accounts</Text>
      </View>
      {preferenceError ? (
        <Text accessibilityRole="alert" style={[styles.error, { color: colors.negative }]}>
          Balance visibility could not be updated: {preferenceError}
        </Text>
      ) : null}

      <View style={styles.actions}>
        <ActionButton
          label="Add money"
          icon="add"
          emphasis
          stacked
          tone="positive"
          comingSoon={false}
          onPress={() => router.push('/transaction/add')}
        />
        <ActionButton
          label="Subtract money"
          icon="remove"
          stacked
          tone="negative"
          comingSoon={false}
          onPress={() => router.push('/transaction/subtract')}
        />
        <ActionButton
          label="Transfer"
          icon="transfer"
          stacked
          tone="neutral"
          comingSoon={false}
          onPress={() => router.push('/transaction/transfer')}
        />
      </View>

      {error ? <InlineError message={error} /> : null}

      <View style={styles.section}>
        <SectionHeading title="Balance breakdown" detail="PHP" />
        <View
          style={[
            styles.breakdown,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}>
          <BalanceLine
            label="Current funds"
            centavos={summary.currentCentavos}
            unavailable={Boolean(error)}
            hidden={balancesHidden}
          />
          <View style={[styles.divider, { backgroundColor: colors.border }]} />
          <BalanceLine
            label="Savings"
            centavos={summary.savingsCentavos}
            unavailable={Boolean(error)}
            hidden={balancesHidden}
          />
          <View style={[styles.divider, { backgroundColor: colors.border }]} />
          <BalanceLine
            label="Physical cash"
            centavos={summary.physicalCashCentavos}
            unavailable={Boolean(error)}
            hidden={balancesHidden}
          />
        </View>
        {!balancesHidden && summary.overallCentavos > 0 ? (
          <View
            accessibilityLabel={`Current funds ${Math.round(currentShare)} percent, savings ${Math.round(savingsShare)} percent`}
            accessibilityRole="progressbar"
            style={[styles.compositionTrack, { backgroundColor: colors.mutedSurface }]}>
            <View
              style={[
                styles.compositionCurrent,
                { width: `${currentShare}%`, backgroundColor: colors.primaryAccent },
              ]}
            />
            <View
              style={[
                styles.compositionSavings,
                { width: `${savingsShare}%`, backgroundColor: colors.transfer },
              ]}
            />
          </View>
        ) : null}
      </View>

      <View style={styles.section}>
        <SectionHeading title="This month" detail={monthLabel} />
        <View
          style={[
            styles.monthlySummary,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}>
          <BalanceLine
            label="Money added"
            centavos={monthlySummary.moneyAddedCentavos}
            hidden={balancesHidden}
            unavailable={Boolean(error)}
          />
          <View style={[styles.divider, { backgroundColor: colors.border }]} />
          <BalanceLine
            label="Money spent"
            centavos={monthlySummary.moneyDeductedCentavos}
            hidden={balancesHidden}
            unavailable={Boolean(error)}
          />
        </View>
      </View>

      <View style={styles.section}>
        <SectionHeading title="Recent transactions" detail="Last 5" />
        {loading ? (
          <ActivityIndicator color={colors.primary} />
        ) : error ? (
          <Text style={[styles.error, { color: colors.negative }]}>
            Recent activity could not be loaded.
          </Text>
        ) : (
          <RecentTransactionList transactions={recentTransactions} />
        )}
      </View>

      <View style={styles.section}>
        <SectionHeading
          title="Your accounts"
          detail={
            error
              ? 'Unavailable'
              : `${summary.accountCount} ${summary.accountCount === 1 ? 'account' : 'accounts'}`
          }
        />
        {loading ? (
          <ActivityIndicator color={colors.primary} />
        ) : error ? (
          <Text style={[styles.error, { color: colors.negative }]}>
            Account information could not be loaded.
          </Text>
        ) : accounts.length === 0 ? (
          <EmptyState
            icon="wallet"
            title="No accounts yet"
            description="Add an account to see its balance here. Your financial information stays on this device."
          />
        ) : (
          <View style={styles.accountList}>
            {accounts.map((account) => (
              <AccountListItem
                key={account.id}
                account={account}
                onPress={() =>
                  router.push({ pathname: '/account/[id]', params: { id: account.id } })
                }
              />
            ))}
            <Pressable
              accessibilityRole="button"
              onPress={() => router.push('/accounts')}
              style={styles.allAccounts}>
              <Text style={[styles.allAccountsText, { color: colors.primary }]}>
                View all accounts
              </Text>
            </Pressable>
          </View>
        )}
      </View>
    </AppPage>
  );
}

function BalanceLine({
  label,
  centavos,
  unavailable = false,
  hidden = false,
}: {
  label: string;
  centavos: number;
  unavailable?: boolean;
  hidden?: boolean;
}) {
  const { colors } = useAppTheme();

  return (
    <View style={styles.balanceLine}>
      <Text style={[styles.lineLabel, { color: colors.textSecondary }]}>{label}</Text>
      <Text
        numberOfLines={1}
        style={[styles.lineAmount, { color: colors.text }]}
        accessibilityLabel={hidden ? `${label}, amount hidden` : undefined}>
        {unavailable ? 'Unavailable' : formatVisibleCentavos(centavos, hidden)}
      </Text>
    </View>
  );
}

function InlineError({ message }: { message: string }) {
  const { colors } = useAppTheme();

  return (
    <Text accessibilityRole="alert" style={[styles.error, { color: colors.negative }]}>
      Unable to load local account data: {message}
    </Text>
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
  balanceHeading: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  visibilityButton: {
    minHeight: Dimensions.touchTarget,
    justifyContent: 'center',
    paddingHorizontal: Spacing.xs,
  },
  visibilityLabel: {
    ...Typography.caption,
    color: '#FFFFFF',
    fontWeight: '600',
  },
  balanceAmount: {
    ...Typography.amount,
    color: '#FFFFFF',
    fontSize: 36,
    flexShrink: 1,
  },
  balanceNote: {
    ...Typography.body,
    color: '#E5F5EA',
  },
  actions: {
    flexDirection: 'row',
    gap: Spacing.xs,
  },
  section: {
    gap: Spacing.md,
  },
  breakdown: {
    borderWidth: 1,
    borderRadius: BorderRadius.medium,
    paddingHorizontal: Spacing.md,
  },
  monthlySummary: {
    borderWidth: 1,
    borderRadius: BorderRadius.medium,
    paddingHorizontal: Spacing.md,
  },
  compositionTrack: {
    height: 8,
    borderRadius: BorderRadius.pill,
    flexDirection: 'row',
    overflow: 'hidden',
  },
  compositionCurrent: {
    height: '100%',
  },
  compositionSavings: {
    height: '100%',
  },
  balanceLine: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.md,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
  },
  lineLabel: {
    ...Typography.body,
  },
  lineAmount: {
    ...Typography.bodyEmphasis,
    flexShrink: 1,
    textAlign: 'right',
  },
  accountList: {
    gap: Spacing.sm,
  },
  allAccounts: {
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'center',
  },
  allAccountsText: {
    ...Typography.bodyEmphasis,
  },
  error: {
    ...Typography.body,
  },
});
