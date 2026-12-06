import { StyleSheet, Text, View } from 'react-native';

import { EmptyState } from '@/components/EmptyState';
import { Spacing, Typography } from '@/constants/theme';
import { useAppTheme } from '@/hooks/use-app-theme';
import { useAppPreferences } from '@/providers/app-preferences-provider';
import type { FinancialTransaction } from '@/types/finance';
import { formatTransactionDateTime } from '@/utils/transaction-date';
import { formatVisibleCentavos } from '@/utils/privacy';

type RecentTransactionListProps = {
  transactions: FinancialTransaction[];
};

export function RecentTransactionList({ transactions }: RecentTransactionListProps) {
  if (transactions.length === 0) {
    return (
      <EmptyState
        icon="history"
        title="No transactions yet"
        description="Add, subtract, and transfer activity will appear here."
      />
    );
  }

  return (
    <View style={styles.list}>
      {transactions.map((transaction) => (
        <RecentTransactionRow key={transaction.id} transaction={transaction} />
      ))}
    </View>
  );
}

function RecentTransactionRow({ transaction }: { transaction: FinancialTransaction }) {
  const { colors } = useAppTheme();
  const { preferences } = useAppPreferences();
  const amountValue = formatVisibleCentavos(
    transaction.amountCentavos,
    preferences.hideBalances,
  );
  const title =
    transaction.type === 'TRANSFER'
      ? 'Internal transfer'
      : transaction.category ??
        (transaction.type === 'ADD' ? 'Money added' : 'Money spent');
  const detail =
    transaction.type === 'TRANSFER'
      ? `From ${transaction.accountName} to ${transaction.relatedAccountName ?? 'account'}`
      : `${transaction.type === 'ADD' ? 'To' : 'From'} ${transaction.accountName}`;
  const amount =
    transaction.type === 'ADD'
      ? `+${amountValue}`
      : transaction.type === 'SUBTRACT'
        ? `−${amountValue}`
        : amountValue;
  const amountColor =
    transaction.type === 'ADD'
      ? colors.positive
      : transaction.type === 'SUBTRACT'
        ? colors.negative
        : transaction.type === 'TRANSFER'
          ? colors.transfer
          : colors.textSecondary;

  return (
    <View style={[styles.row, { borderBottomColor: colors.border }]}>
      <View style={styles.description}>
        <Text style={[styles.title, { color: colors.text }]} numberOfLines={1}>
          {title}
        </Text>
        <Text style={[styles.detail, { color: colors.textSecondary }]} numberOfLines={1}>
          {detail}
        </Text>
        <Text style={[styles.date, { color: colors.textSecondary }]}>
          {formatTransactionDateTime(transaction.occurredAt)}
          {transaction.note ? ` · ${transaction.note}` : ''}
        </Text>
      </View>
      <Text
        numberOfLines={1}
        style={[styles.amount, { color: amountColor }]}
        accessibilityLabel={
          preferences.hideBalances ? `${title}, amount hidden` : undefined
        }>
        {amount}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  list: {
    gap: Spacing.xs,
  },
  row: {
    minHeight: 72,
    borderBottomWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.md,
    paddingVertical: Spacing.sm,
  },
  description: {
    flex: 1,
    gap: 2,
  },
  title: {
    ...Typography.bodyEmphasis,
  },
  detail: {
    ...Typography.caption,
  },
  date: {
    ...Typography.caption,
  },
  amount: {
    ...Typography.bodyEmphasis,
    flexShrink: 0,
  },
});
