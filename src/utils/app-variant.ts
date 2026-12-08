import Constants from 'expo-constants';

export type AppVariant = 'development' | 'production';

export function getAppVariant(): AppVariant {
  const configuredVariant = Constants.expoConfig?.extra?.appVariant;
  if (configuredVariant === 'development') {
    return 'development';
  }
  if (configuredVariant === 'production') {
    return 'production';
  }

  return process.env.APP_VARIANT === 'development' ||
    process.env.EXPO_PUBLIC_APP_VARIANT === 'development'
    ? 'development'
    : 'production';
}

export function isDevelopmentVariant(): boolean {
  return getAppVariant() === 'development';
}
