export type AppearancePreference = 'SYSTEM' | 'LIGHT' | 'DARK';
export type LockTimeout = 'IMMEDIATELY' | '30_SECONDS' | '1_MINUTE' | '5_MINUTES';

export type AppPreferences = {
  appearance: AppearancePreference;
  hideBalances: boolean;
  lockTimeout: LockTimeout;
  backgroundPrivacy: boolean;
  screenCaptureProtection: boolean;
};

export const DEFAULT_APP_PREFERENCES: AppPreferences = {
  appearance: 'SYSTEM',
  hideBalances: false,
  lockTimeout: 'IMMEDIATELY',
  backgroundPrivacy: true,
  screenCaptureProtection: false,
};
