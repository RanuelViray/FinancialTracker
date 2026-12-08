import { Pressable, StyleSheet, Text, View } from 'react-native';

import { AppIcon } from '@/components/AppIcon';
import { BorderRadius, Spacing, Typography } from '@/constants/theme';
import { useAppTheme } from '@/hooks/use-app-theme';
import { useAppPreferences } from '@/providers/app-preferences-provider';
import type { TransactionHistoryRecord } from '@/types/finance';
import { formatVisibleCentavos } from '@/utils/privacy';
import {
  formatTransactionDateTime,
  formatTransactionTime,
} from '@/utils/transaction-date';

type TransactionHistoryRowProps = {
  transaction: TransactionHistoryRecord;
  onPress?: () => void;
  accountContextId?: string;
  showDate?: boolean;
};

export function TransactionHistoryRow({
  transaction,
  onPress,
  accountContextId,
  showDate = false,
}: TransactionHistoryRowProps) {
  const { colors } = useAppTheme();
  const { preferences } = useAppPreferences();
  const amountValue = formatVisibleCentavos(
    transaction.amountCentavos,
    preferences.hideBalances,
  );
  const isIncomingTransfer =
    transaction.type === 'TRANSFER' && transaction.relatedAccountId === accountContextId;
  const isAccountTransfer = transaction.type === 'TRANSFER' && accountContextId !== undefined;
  const title =
    transaction.type === 'OPENING_BALANCE'
      ? 'Opening balance'
      : transaction.type === 'TRANSFER'
        ? isIncomingTransfer
          ? 'Transfer received'
          : isAccountTransfer
            ? 'Transfer sent'
            : 'Internal transfer'
        : transaction.category ??
          (transaction.type === 'ADD' ? 'Money added' : 'Money deducted');
  const accountName = transaction.accountName ?? 'Account unavailable';
  const destinationName = transaction.relatedAccountName ?? 'Account unavailable';
  const detail =
    transaction.type === 'TRANSFER'
      ? `From ${accountName} to ${destinationName}`
      : transaction.type === 'OPENING_BALANCE'
        ? `Initial funds for ${accountName}`
        : `${transaction.type === 'ADD' ? 'To' : 'From'} ${accountName}`;
  const amountPrefix =
    transaction.type === 'ADD'
      ? '+'
      : transaction.type === 'SUBTRACT'
        ? '−'
        : isAccountTransfer
          ? isIncomingTransfer
            ? '+'
            : '−'
          : '';
  const amountColor =
    transaction.type === 'ADD'
      ? colors.positive
      : transaction.type === 'SUBTRACT'
        ? colors.negative
        : transaction.type === 'TRANSFER'
          ? colors.transfer
          : colors.text;
  const icon =
    transaction.type === 'OPENING_BALANCE'
      ? 'wallet'
      : transaction.type === 'ADD'
        ? 'add'
        : transaction.type === 'SUBTRACT'
          ? 'remove'
          : 'transfer';
  const rowContent = (
    <>
      <View
        style={[
          styles.iconWrap,
          { backgroundColor: colors.mutedSurface },
        ]}>
        <AppIcon name={icon} color={amountColor} size={19} />
      </View>
      <View style={styles.description}>
        <Text style={[styles.title, { color: colors.text }]} numberOfLines={1}>
          {transaction.voidedAt ? `Deleted · ${title}` : title}
        </Text>
        <Text style={[styles.detail, { color: colors.textSecondary }]} numberOfLines={1}>
          {detail}
        </Text>
        <Text style={[styles.metadata, { color: colors.textSecondary }]} numberOfLines={1}>
          {showDate
            ? formatTransactionDateTime(transaction.occurredAt)
            : formatTransactionTime(transaction.occurredAt)}
          {transaction.note ? ` · ${transaction.note}` : ''}
          {` · ID …${transaction.id.slice(-8)}`}
        </Text>
      </View>
      <Text
        adjustsFontSizeToFit
        numberOfLines={1}
        accessibilityLabel={preferences.hideBalances ? 'Amount hidden' : `Amount ${amountValue}`}
        style={[styles.amount, { color: transaction.voidedAt ? colors.textSecondary : amountColor }]}>
        {amountPrefix}
        {amountValue}
      </Text>
    </>
  );

  if (!onPress) {
    return (
      <View
        accessible
        accessibilityLabel={`${title}, ${preferences.hideBalances ? 'amount hidden' : amountValue}, ${detail}, ${formatTransactionDateTime(transaction.occurredAt)}`}
        style={[styles.row, { borderBottomColor: colors.divider }]}>
        {rowContent}
      </View>
    );
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${title}, ${
        preferences.hideBalances ? 'amount hidden' : amountValue
      }, ${detail}, transaction ${transaction.id}`}
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        { borderBottomColor: colors.divider, opacity: pressed ? 0.72 : 1 },
      ]}>
      {rowContent}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: 78,
    borderBottomWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingVertical: Spacing.sm,
  },
  iconWrap: {
    width: 36,
    height: 36,
    borderRadius: BorderRadius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  description: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  title: {
    ...Typography.bodyEmphasis,
  },
  detail: {
    ...Typography.caption,
  },
  metadata: {
    ...Typography.caption,
  },
  amount: {
    ...Typography.bodyEmphasis,
    maxWidth: '42%',
    flexShrink: 0,
    fontVariant: ['tabular-nums'],
  },
});
