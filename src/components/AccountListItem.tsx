import type { PropsWithChildren } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { AppIcon, type AppIconName } from '@/components/AppIcon';
import { BorderRadius, Dimensions, Spacing, Typography } from '@/constants/theme';
import { useAppTheme } from '@/hooks/use-app-theme';
import { useAppPreferences } from '@/providers/app-preferences-provider';
import { ACCOUNT_TYPE_LABELS, type Account, type AccountIcon } from '@/types/finance';
import { formatVisibleCentavos } from '@/utils/privacy';

const iconNames: Record<AccountIcon, AppIconName> = {
  wallet: 'wallet',
  bank: 'bank',
  cash: 'cash',
  card: 'card',
};

type AccountListItemProps = PropsWithChildren<{
  account: Account;
  onPress?: () => void;
}>;

export function AccountListItem({ account, onPress, children }: AccountListItemProps) {
  const { colors } = useAppTheme();
  const { preferences } = useAppPreferences();
  const iconColor = account.color;
  const balance = formatVisibleCentavos(account.balanceCentavos, preferences.hideBalances);
  const classification = account.accountType === 'PHYSICAL_CASH'
    ? 'Physical Cash'
    : account.classification === 'CURRENT' ? 'Current' : 'Savings';
  const accountType = ACCOUNT_TYPE_LABELS[account.accountType];

  return (
    <View style={[styles.container, { borderBottomColor: colors.divider }]}>
      <Pressable
        accessibilityRole={onPress ? 'button' : undefined}
        accessibilityLabel={`${account.name}, ${
          preferences.hideBalances ? 'balance hidden' : `balance ${balance}`
        }, ${accountType}, ${classification}${account.isArchived ? ', archived' : ''}`}
        accessibilityState={onPress ? { disabled: false } : undefined}
        disabled={!onPress}
        onPress={onPress}
        style={({ pressed }) => [styles.account, pressed && styles.pressed]}>
        <View style={[styles.iconWrap, { backgroundColor: `${account.color}20` }]}>
          {account.icon ? (
            <AppIcon name={iconNames[account.icon]} color={iconColor} size={20} />
          ) : (
            <Text style={[styles.initials, { color: iconColor }]}>
              {account.name.slice(0, 1).toUpperCase()}
            </Text>
          )}
        </View>
        <View style={styles.copy}>
          <Text style={[styles.name, { color: colors.text }]} numberOfLines={1}>
            {account.name}
          </Text>
          <Text style={[styles.detail, { color: colors.textSecondary }]} numberOfLines={1}>
            {accountType} · {classification}{account.isArchived ? ' · Archived' : ''}
          </Text>
        </View>
        <Text
          adjustsFontSizeToFit
          minimumFontScale={0.75}
          style={[styles.balance, { color: colors.text }]}
          numberOfLines={1}>
          {balance}
        </Text>
      </Pressable>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  account: {
    minHeight: Dimensions.touchTarget + Spacing.md,
    paddingHorizontal: Spacing.xxs,
    paddingVertical: Spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  iconWrap: {
    width: Dimensions.accountAvatar,
    height: Dimensions.accountAvatar,
    borderRadius: BorderRadius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  initials: {
    ...Typography.bodyEmphasis,
  },
  copy: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  name: {
    ...Typography.bodyEmphasis,
  },
  detail: {
    ...Typography.caption,
  },
  balance: {
    ...Typography.bodyEmphasis,
    maxWidth: '48%',
    textAlign: 'right',
    fontVariant: ['tabular-nums'],
  },
  pressed: {
    opacity: 0.75,
  },
});
