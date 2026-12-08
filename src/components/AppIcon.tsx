import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import type { ColorValue } from 'react-native';

export type AppIconName =
  | 'home'
  | 'accounts'
  | 'history'
  | 'settings'
  | 'add'
  | 'remove'
  | 'transfer'
  | 'wallet'
  | 'bank'
  | 'cash'
  | 'card'
  | 'info'
  | 'search'
  | 'check'
  | 'edit'
  | 'lock'
  | 'eye'
  | 'eyeOff'
  | 'calendar'
  | 'clock'
  | 'chevronLeft'
  | 'chevronRight'
  | 'chevronDown'
  | 'close'
  | 'backspace'
  | 'shield'
  | 'download'
  | 'upload'
  | 'trash'
  | 'archive'
  | 'restore';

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
  bank: {
    ios: 'building.columns',
    android: 'account_balance',
    web: 'account_balance',
  },
  cash: {
    ios: 'banknote',
    android: 'payments',
    web: 'payments',
  },
  card: {
    ios: 'creditcard',
    android: 'credit_card',
    web: 'credit_card',
  },
  info: { ios: 'info.circle', android: 'info', web: 'info' },
  search: { ios: 'magnifyingglass', android: 'search', web: 'search' },
  check: { ios: 'checkmark', android: 'check', web: 'check' },
  edit: { ios: 'pencil', android: 'edit', web: 'edit' },
  lock: { ios: 'lock.fill', android: 'lock', web: 'lock' },
  eye: { ios: 'eye', android: 'visibility', web: 'visibility' },
  eyeOff: { ios: 'eye.slash', android: 'visibility_off', web: 'visibility_off' },
  calendar: { ios: 'calendar', android: 'calendar_today', web: 'calendar_today' },
  clock: { ios: 'clock', android: 'schedule', web: 'schedule' },
  chevronLeft: { ios: 'chevron.left', android: 'chevron_left', web: 'chevron_left' },
  chevronRight: { ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' },
  chevronDown: { ios: 'chevron.down', android: 'expand_more', web: 'expand_more' },
  close: { ios: 'xmark', android: 'close', web: 'close' },
  backspace: { ios: 'delete.left', android: 'backspace', web: 'backspace' },
  shield: { ios: 'checkmark.shield', android: 'verified_user', web: 'verified_user' },
  download: { ios: 'arrow.down.doc', android: 'download', web: 'download' },
  upload: { ios: 'arrow.up.doc', android: 'upload', web: 'upload' },
  trash: { ios: 'trash', android: 'delete_outline', web: 'delete_outline' },
  archive: { ios: 'archivebox', android: 'archive', web: 'archive' },
  restore: { ios: 'arrow.uturn.backward', android: 'restore', web: 'restore' },
};

type AppIconProps = {
  name: AppIconName;
  color: ColorValue;
  size?: number;
};

export function AppIcon({ name, color, size = 22 }: AppIconProps) {
  return <SymbolView accessible={false} name={iconNames[name]} tintColor={color} size={size} />;
}
