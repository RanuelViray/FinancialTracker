import type { PropsWithChildren } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { AppIcon, type AppIconName } from '@/components/AppIcon';
import { ACCOUNT_TYPE_LABELS, type Account, type AccountIcon } from '@/types/finance';
import { BorderRadius, Spacing, Typography } from '@/constants/theme';
import { useAppTheme } from '@/hooks/use-app-theme';
import { useAppPreferences } from '@/providers/app-preferences-provider';
import { formatVisibleCentavos } from '@/utils/privacy';

const iconNames: Record<AccountIcon, AppIconName> = {
  wallet: 'wallet',
  bank: 'accounts',
  cash: 'wallet',
  card: 'accounts',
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

  return (
    <View
      style={[
        styles.container,
        { backgroundColor: colors.surface, borderColor: colors.border },
      ]}>
      <Pressable
        accessibilityRole={onPress ? 'button' : undefined}
        accessibilityLabel={`${account.name}, ${
          preferences.hideBalances ? 'balance hidden' : `balance ${balance}`
        }`}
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
            {ACCOUNT_TYPE_LABELS[account.accountType]} ·{' '}
            {account.classification === 'CURRENT' ? 'Current' : 'Savings'}
            {account.isArchived ? ' · Archived' : ''}
          </Text>
        </View>
        <Text style={[styles.balance, { color: colors.text }]} numberOfLines={1}>
          {balance}
        </Text>
      </Pressable>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    borderWidth: 1,
    borderRadius: BorderRadius.medium,
    overflow: 'hidden',
  },
  account: {
    minHeight: 76,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  iconWrap: {
    width: 40,
    height: 40,
    borderRadius: BorderRadius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  initials: {
    ...Typography.bodyEmphasis,
  },
  copy: {
    flex: 1,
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
    flexShrink: 1,
  },
  pressed: {
    opacity: 0.75,
  },
});
