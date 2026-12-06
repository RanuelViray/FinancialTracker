import { createSQLiteTestDatabase } from '@/test-utils/SQLiteTestDatabase';
import { initializeDatabase } from '@/database/migrations';
import { getAppPreferences, setAppPreference } from '@/repositories/preferences-repository';
import { DEFAULT_APP_PREFERENCES } from '@/types/preferences';

describe('application preferences repository', () => {
  it('uses safe defaults and persists supported preferences', async () => {
    const database = createSQLiteTestDatabase();
    try {
      await initializeDatabase(database.db);
      expect(await getAppPreferences(database.db)).toEqual(DEFAULT_APP_PREFERENCES);

      await setAppPreference(database.db, 'appearance', 'DARK');
      await setAppPreference(database.db, 'hideBalances', true);
      await setAppPreference(database.db, 'lockTimeout', '1_MINUTE');
      await setAppPreference(database.db, 'backgroundPrivacy', false);
      await setAppPreference(database.db, 'screenCaptureProtection', true);

      expect(await getAppPreferences(database.db)).toEqual({
        appearance: 'DARK',
        hideBalances: true,
        lockTimeout: '1_MINUTE',
        backgroundPrivacy: false,
        screenCaptureProtection: true,
      });
    } finally {
      database.close();
    }
  });

  it('falls back safely when persisted values are invalid', async () => {
    const database = createSQLiteTestDatabase();
    try {
      await initializeDatabase(database.db);
      await database.raw.runAsync(
        `INSERT INTO app_preferences (preference_key, preference_value) VALUES
          ('appearance', 'neon'),
          ('hideBalances', 'sometimes'),
          ('lockTimeout', '-1'),
          ('backgroundPrivacy', 'invalid'),
          ('screenCaptureProtection', 'true')`,
      );

      expect(await getAppPreferences(database.db)).toEqual({
        ...DEFAULT_APP_PREFERENCES,
        screenCaptureProtection: true,
      });
    } finally {
      database.close();
    }
  });
});
