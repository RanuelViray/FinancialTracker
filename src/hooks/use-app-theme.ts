import { useColorScheme } from 'react-native';

import {
  Colors,
  Typography,
  type AppColors,
  type ColorScheme,
} from '@/constants/theme';
import { useAppPreferences } from '@/providers/app-preferences-provider';

export function useAppTheme(): {
  scheme: ColorScheme;
  colors: AppColors;
  typography: typeof Typography;
} {
  const systemScheme = useColorScheme();
  const { preferences } = useAppPreferences();
  const scheme: ColorScheme =
    preferences.appearance === 'LIGHT'
      ? 'light'
      : preferences.appearance === 'DARK'
        ? 'dark'
        : systemScheme === 'dark'
          ? 'dark'
          : 'light';

  return {
    scheme,
    colors: Colors[scheme],
    typography: Typography,
  };
}
