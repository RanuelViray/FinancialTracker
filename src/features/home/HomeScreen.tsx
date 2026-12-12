import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { AccountListItem } from '@/components/AccountListItem';
import { ActionButton } from '@/components/ActionButton';
import { AppIcon } from '@/components/AppIcon';
import { AppPage } from '@/components/AppPage';
import { EmptyState } from '@/components/EmptyState';
import { ViraveBrandHeader } from '@/components/ViraveBrandHeader';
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
  const physicalCashShare =
    summary.overallCentavos > 0
      ? (summary.physicalCashCentavos / summary.overallCentavos) * 100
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
    <AppPage>
      <ViraveBrandHeader />
      <View style={[styles.balancePanel, { backgroundColor: colors.primary }]}>
        <View style={styles.balanceHeading}>
          <Text style={[styles.balanceLabel, { color: colors.onPrimary }]}>TOTAL BALANCE</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={balancesHidden ? 'Show financial balances' : 'Hide financial balances'}
            accessibilityState={{ selected: balancesHidden }}
            onPress={() => void toggleBalanceVisibility()}
            hitSlop={8}
            style={styles.visibilityButton}>
            <AppIcon
              name={balancesHidden ? 'eye' : 'eyeOff'}
              color={colors.onPrimary}
              size={20}
            />
          </Pressable>
        </View>
        {error ? (
          <Text style={styles.balanceNote}>Unavailable</Text>
        ) : loading ? (
          <ActivityIndicator color={colors.onPrimary} />
        ) : (
          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.72}
            style={[styles.balanceAmount, { color: colors.onPrimary }]}
            accessibilityLabel={
              balancesHidden
                ? 'Total balance hidden'
                : `Total balance ${formatVisibleCentavos(summary.overallCentavos, false)}`
            }>
            {formatVisibleCentavos(summary.overallCentavos, balancesHidden)}
          </Text>
        )}
        <Text style={[styles.balanceNote, { color: colors.onPrimary }]}>Across all active accounts</Text>
      </View>
      {preferenceError ? (
        <Text accessibilityRole="alert" style={[styles.error, { color: colors.negative }]}>
          Balance visibility could not be updated: {preferenceError}
        </Text>
      ) : null}

      <View style={styles.actions}>
        <ActionButton
          label="Add"
          accessibilityLabel="Add money"
          icon="add"
          emphasis
          stacked
          equalStacked
          tone="positive"
          comingSoon={false}
          onPress={() => router.push('/transaction/add')}
        />
        <ActionButton
          label="Subtract"
          accessibilityLabel="Subtract money"
          icon="remove"
          stacked
          equalStacked
          tone="negative"
          comingSoon={false}
          onPress={() => router.push('/transaction/subtract')}
        />
        <ActionButton
          label="Transfer"
          accessibilityLabel="Transfer money between accounts"
          icon="transfer"
          stacked
          equalStacked
          tone="neutral"
          comingSoon={false}
          onPress={() => router.push('/transaction/transfer')}
        />
      </View>

      {error ? <InlineError message={error} /> : null}

      <View style={styles.section}>
        <SectionHeading title="Balance breakdown" detail="PHP" />
        <View style={[styles.breakdown, { borderColor: colors.divider }]}>
          <BalanceLine
            label="Current funds"
            markerColor={colors.primaryAccent}
            centavos={summary.currentCentavos}
            unavailable={Boolean(error)}
            hidden={balancesHidden}
          />
          <View style={[styles.divider, { backgroundColor: colors.divider }]} />
          <BalanceLine
            label="Savings"
            markerColor={colors.transfer}
            centavos={summary.savingsCentavos}
            unavailable={Boolean(error)}
            hidden={balancesHidden}
          />
          <View style={[styles.divider, { backgroundColor: colors.divider }]} />
          <BalanceLine
            label="Physical cash"
            markerColor={colors.physicalCash}
            centavos={summary.physicalCashCentavos}
            unavailable={Boolean(error)}
            hidden={balancesHidden}
          />
        </View>
        {!balancesHidden && summary.overallCentavos > 0 ? (
          <View
            accessibilityLabel={`Current funds ${Math.round(currentShare)} percent, savings ${Math.round(savingsShare)} percent, Physical Cash ${Math.round(physicalCashShare)} percent`}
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
            <View
              style={[
                styles.compositionPhysicalCash,
                { width: `${physicalCashShare}%`, backgroundColor: colors.physicalCash },
              ]}
            />
          </View>
        ) : null}
      </View>

      <View style={styles.section}>
        <SectionHeading
          title="Accounts"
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
            {accounts.slice(0, 3).map((account) => (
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

      <View style={styles.section}>
        <SectionHeading title="This month" detail={monthLabel} />
        <View style={[styles.monthlySummary, { borderColor: colors.divider }]}>
          <BalanceLine
            label="Money added"
            amountColor={colors.positive}
            centavos={monthlySummary.moneyAddedCentavos}
            hidden={balancesHidden}
            unavailable={Boolean(error)}
          />
          <View style={[styles.divider, { backgroundColor: colors.divider }]} />
          <BalanceLine
            label="Money spent"
            amountColor={colors.negative}
            centavos={monthlySummary.moneyDeductedCentavos}
            hidden={balancesHidden}
            unavailable={Boolean(error)}
          />
        </View>
      </View>

      <View style={styles.section}>
        <SectionHeading title="Recent transactions" detail="Last 5" />
        {loading ? (
          <ActivityIndicator color={colors.accentText} />
        ) : error ? (
          <Text style={[styles.error, { color: colors.negative }]}>
            Recent activity could not be loaded.
          </Text>
        ) : (
          <RecentTransactionList transactions={recentTransactions} />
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
  markerColor,
  amountColor,
}: {
  label: string;
  centavos: number;
  unavailable?: boolean;
  hidden?: boolean;
  markerColor?: string;
  amountColor?: string;
}) {
  const { colors } = useAppTheme();

  return (
    <View style={styles.balanceLine}>
      <View style={styles.lineLabelWrap}>
        {markerColor ? <View style={[styles.balanceMarker, { backgroundColor: markerColor }]} /> : null}
        <Text style={[styles.lineLabel, { color: colors.textSecondary }]} numberOfLines={1}>
          {label}
        </Text>
      </View>
      <Text
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.8}
        style={[styles.lineAmount, { color: amountColor ?? colors.text }]}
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
    letterSpacing: 0.8,
  },
  balanceHeading: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  visibilityButton: {
    minWidth: Dimensions.touchTarget,
    minHeight: Dimensions.touchTarget,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: Spacing.xs,
  },
  balanceAmount: {
    ...Typography.amount,
    flexShrink: 1,
  },
  balanceNote: {
    ...Typography.body,
  },
  actions: {
    flexDirection: 'row',
    gap: Spacing.xs,
  },
  section: {
    gap: Spacing.md,
  },
  breakdown: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  monthlySummary: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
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
  compositionPhysicalCash: {
    height: '100%',
  },
  balanceLine: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.md,
  },
  lineLabelWrap: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
  },
  balanceMarker: {
    width: 8,
    height: 8,
    borderRadius: BorderRadius.pill,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
  },
  lineLabel: {
    ...Typography.body,
    flexShrink: 1,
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
