export const Brand = {
  name: 'Virave',
  tagline: 'Make every peso count.',
  nameOrigin: 'Viray + Save',
  developer: 'Ranuel Glenn Viray',
  openingBackground: '#061B13',
  deepForest: '#10271D',
  forestGreen: '#14532D',
  limeGreen: '#A3F34C',
  offWhite: '#F7F8F5',
} as const;

const lightPalette = {
  primary: Brand.forestGreen,
  onPrimary: '#FFFFFF',
  primaryAccent: '#15803D',
  accentText: '#14532D',
  primarySoft: '#E8F3EC',
  positive: '#15803D',
  onPositive: '#FFFFFF',
  positiveSoft: '#E8F5EE',
  negative: '#B91C1C',
  onNegative: '#FFFFFF',
  negativeSoft: '#FEECEE',
  transfer: '#1D4ED8',
  physicalCash: '#B45309',
  onTransfer: '#FFFFFF',
  transferSoft: '#EBF2FE',
  background: Brand.offWhite,
  surface: '#FFFFFF',
  elevatedSurface: '#FFFFFF',
  surfaceSubtle: '#F0F3EE',
  overlay: 'rgba(10, 18, 12, 0.44)',
  text: '#131D16',
  textSecondary: '#5A665D',
  textTertiary: '#78847B',
  border: '#DCE3DC',
  divider: '#E7ECE7',
  mutedSurface: '#EAEFE9',
} as const;

const darkPalette = {
  primary: Brand.forestGreen,
  onPrimary: '#F4FBF6',
  primaryAccent: '#6EE7A0',
  accentText: '#6EE7A0',
  primarySoft: 'rgba(110, 231, 160, 0.14)',
  positive: '#6EE7A0',
  onPositive: '#062814',
  positiveSoft: 'rgba(110, 231, 160, 0.14)',
  negative: '#DC2626',
  onNegative: '#FFFFFF',
  negativeSoft: 'rgba(252, 165, 165, 0.14)',
  transfer: '#93C5FD',
  physicalCash: '#FBBF24',
  onTransfer: '#0F2547',
  transferSoft: 'rgba(147, 197, 253, 0.14)',
  background: '#0E1410',
  surface: '#17201A',
  elevatedSurface: '#1F2A23',
  surfaceSubtle: '#1C261F',
  overlay: 'rgba(0, 0, 0, 0.68)',
  text: '#F1F5F2',
  textSecondary: '#9DA9A0',
  textTertiary: '#738076',
  border: '#2D3930',
  divider: '#253028',
  mutedSurface: '#222D25',
} as const;

export const Colors = {
  light: lightPalette,
  dark: darkPalette,
} as const;

export type ColorScheme = keyof typeof Colors;
export type AppColors = (typeof Colors)[ColorScheme];

export const AccountColorPalette = [
  { name: 'Forest green', value: Brand.forestGreen },
  { name: 'Leaf green', value: '#15803D' },
  { name: 'Blue', value: '#2563EB' },
  { name: 'Violet', value: '#7C3AED' },
  { name: 'Clay', value: '#C2410C' },
  { name: 'Slate', value: '#475569' },
] as const;

export function themeColor(
  colors: Partial<AppColors>,
  key: keyof AppColors,
  fallback: string,
): string {
  return colors[key] ?? fallback;
}

export const Typography = {
  pageTitle: {
    fontSize: 28,
    lineHeight: 34,
    fontWeight: '700' as const,
    letterSpacing: -0.5,
  },
  sectionTitle: {
    fontSize: 17,
    lineHeight: 22,
    fontWeight: '600' as const,
    letterSpacing: -0.2,
  },
  eyebrow: {
    fontSize: 11,
    lineHeight: 15,
    fontWeight: '700' as const,
    letterSpacing: 0.9,
  },
  body: { fontSize: 15, lineHeight: 22, fontWeight: '400' as const },
  bodyEmphasis: { fontSize: 15, lineHeight: 22, fontWeight: '600' as const },
  numeric: {
    fontSize: 15,
    lineHeight: 22,
    fontWeight: '600' as const,
    fontVariant: ['tabular-nums'] as const,
  },
  caption: { fontSize: 12, lineHeight: 17, fontWeight: '400' as const },
  captionEmphasis: { fontSize: 12, lineHeight: 17, fontWeight: '600' as const },
  amount: {
    fontSize: 36,
    lineHeight: 44,
    fontWeight: '700' as const,
    letterSpacing: -0.8,
    fontVariant: ['tabular-nums'] as const,
  },
  amountCompact: {
    fontSize: 24,
    lineHeight: 30,
    fontWeight: '700' as const,
    letterSpacing: -0.35,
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
  small: 6,
  medium: 10,
  large: 14,
  xl: 18,
  pill: 999,
} as const;

export const Dimensions = {
  buttonHeight: 48,
  headerHeight: 56,
  tabBarIcon: 22,
  contentMaxWidth: 560,
  iconSmall: 16,
  iconMedium: 20,
  iconLarge: 24,
  accountAvatar: 44,
  inputHeight: 48,
  touchTarget: 48,
} as const;

export const AnimationDuration = {
  immediate: 0,
  quick: 120,
  standard: 200,
} as const;
