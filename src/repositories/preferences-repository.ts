import type { SQLiteDatabase } from 'expo-sqlite';

import { withDatabaseAccess } from '@/database/access';
import { DEFAULT_APP_PREFERENCES, type AppPreferences } from '@/types/preferences';

type PreferenceRow = {
  preference_key: string;
  preference_value: string;
};

function isAppearance(value: string): value is AppPreferences['appearance'] {
  return value === 'SYSTEM' || value === 'LIGHT' || value === 'DARK';
}

function isLockTimeout(value: string): value is AppPreferences['lockTimeout'] {
  return (
    value === 'IMMEDIATELY' ||
    value === '30_SECONDS' ||
    value === '1_MINUTE' ||
    value === '5_MINUTES'
  );
}

function isBooleanString(value: string): boolean {
  return value === 'true' || value === 'false';
}

export async function getAppPreferences(db: SQLiteDatabase): Promise<AppPreferences> {
  return withDatabaseAccess(db, async (database) => {
    const rows = await database.getAllAsync<PreferenceRow>(
      'SELECT preference_key, preference_value FROM app_preferences',
    );
    const values = new Map(rows.map(({ preference_key, preference_value }) => [
      preference_key,
      preference_value,
    ]));
    const appearance = values.get('appearance');
    const hideBalances = values.get('hideBalances');
    const lockTimeout = values.get('lockTimeout');
    const backgroundPrivacy = values.get('backgroundPrivacy');
    const screenCaptureProtection = values.get('screenCaptureProtection');

    return {
      appearance: appearance && isAppearance(appearance)
        ? appearance
        : DEFAULT_APP_PREFERENCES.appearance,
      hideBalances: hideBalances && isBooleanString(hideBalances)
        ? hideBalances === 'true'
        : DEFAULT_APP_PREFERENCES.hideBalances,
      lockTimeout: lockTimeout && isLockTimeout(lockTimeout)
        ? lockTimeout
        : DEFAULT_APP_PREFERENCES.lockTimeout,
      backgroundPrivacy: backgroundPrivacy && isBooleanString(backgroundPrivacy)
        ? backgroundPrivacy === 'true'
        : DEFAULT_APP_PREFERENCES.backgroundPrivacy,
      screenCaptureProtection: screenCaptureProtection && isBooleanString(screenCaptureProtection)
        ? screenCaptureProtection === 'true'
        : DEFAULT_APP_PREFERENCES.screenCaptureProtection,
    };
  });
}

export async function setAppPreference<K extends keyof AppPreferences>(
  db: SQLiteDatabase,
  key: K,
  value: AppPreferences[K],
): Promise<void> {
  const serializedValue = String(value);
  if (
    (key === 'appearance' && !isAppearance(serializedValue)) ||
    (key === 'lockTimeout' && !isLockTimeout(serializedValue)) ||
    ((key === 'hideBalances' ||
      key === 'backgroundPrivacy' ||
      key === 'screenCaptureProtection') &&
      !isBooleanString(serializedValue))
  ) {
    throw new Error(`Unsupported value for ${key}.`);
  }

  await withDatabaseAccess(db, async (database) => {
    await database.runAsync(
      `INSERT INTO app_preferences (preference_key, preference_value)
       VALUES (?, ?)
       ON CONFLICT(preference_key) DO UPDATE SET preference_value = excluded.preference_value`,
      key,
      serializedValue,
    );
  });
}
