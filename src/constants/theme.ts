const lightPalette = {
  primary: '#14532D',
  primaryAccent: '#15803D',
  positive: '#15803D',
  negative: '#B91C1C',
  transfer: '#2563EB',
  background: '#F7F8F5',
  surface: '#FFFFFF',
  elevatedSurface: '#FFFFFF',
  overlay: 'rgba(0, 0, 0, 0.4)',
  text: '#17211A',
  textSecondary: '#647067',
  border: '#E2E8E2',
  mutedSurface: '#EEF2EE',
} as const;

const darkPalette = {
  primary: '#14532D',
  primaryAccent: '#86D9A5',
  positive: '#86D9A5',
  negative: '#FCA5A5',
  transfer: '#93C5FD',
  background: '#101612',
  surface: '#19211B',
  elevatedSurface: '#222C24',
  overlay: 'rgba(0, 0, 0, 0.62)',
  text: '#F2F6F2',
  textSecondary: '#A6B3A8',
  border: '#344137',
  mutedSurface: '#222C24',
} as const;

export const Colors = {
  light: lightPalette,
  dark: darkPalette,
} as const;

export type ColorScheme = keyof typeof Colors;
export type AppColors = (typeof Colors)[ColorScheme];

export const Typography = {
  pageTitle: { fontSize: 28, lineHeight: 34, fontWeight: '700' as const },
  sectionTitle: { fontSize: 18, lineHeight: 24, fontWeight: '600' as const },
  body: { fontSize: 15, lineHeight: 22, fontWeight: '400' as const },
  bodyEmphasis: { fontSize: 15, lineHeight: 22, fontWeight: '600' as const },
  caption: { fontSize: 12, lineHeight: 17, fontWeight: '400' as const },
  amount: {
    fontSize: 34,
    lineHeight: 42,
    fontWeight: '700' as const,
    fontVariant: ['tabular-nums'] as const,
  },
} as const;

export const Spacing = {
  xxs: 4,
  xs: 8,
  sm: 12,
  md: 16,
  lg: 24,
  xl: 32,
  xxl: 40,
} as const;

export const BorderRadius = {
  small: 4,
  medium: 8,
  large: 12,
  pill: 999,
} as const;

export const Dimensions = {
  buttonHeight: 48,
  tabBarIcon: 22,
  contentMaxWidth: 560,
  iconSmall: 16,
  iconMedium: 20,
  iconLarge: 24,
  inputHeight: 48,
  touchTarget: 48,
} as const;

export const AnimationDuration = {
  immediate: 0,
  quick: 120,
  standard: 200,
} as const;
