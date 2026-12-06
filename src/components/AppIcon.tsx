import { SymbolView, type SymbolViewProps } from 'expo-symbols';

export type AppIconName =
  | 'home'
  | 'accounts'
  | 'history'
  | 'settings'
  | 'add'
  | 'remove'
  | 'transfer'
  | 'wallet'
  | 'info';

const iconNames: Record<AppIconName, SymbolViewProps['name']> = {
  home: { ios: 'house.fill', android: 'home', web: 'home' },
  accounts: {
    ios: 'building.columns',
    android: 'account_balance_wallet',
    web: 'account_balance_wallet',
  },
  history: {
    ios: 'clock.arrow.circlepath',
    android: 'receipt_long',
    web: 'receipt_long',
  },
  settings: { ios: 'gearshape', android: 'settings', web: 'settings' },
  add: { ios: 'plus', android: 'add', web: 'add' },
  remove: { ios: 'minus', android: 'remove', web: 'remove' },
  transfer: {
    ios: 'arrow.left.arrow.right',
    android: 'swap_horiz',
    web: 'swap_horiz',
  },
  wallet: {
    ios: 'wallet.bifold',
    android: 'account_balance_wallet',
    web: 'account_balance_wallet',
  },
  info: { ios: 'info.circle', android: 'info', web: 'info' },
};

type AppIconProps = {
  name: AppIconName;
  color: string;
  size?: number;
};

export function AppIcon({ name, color, size = 22 }: AppIconProps) {
  return <SymbolView name={iconNames[name]} tintColor={color} size={size} />;
}
