import appJson from '../../../app.json';
import resolveAppConfig from '../../../app.config';

describe('app variant configuration', () => {
  const originalAppVariant = process.env.APP_VARIANT;
  const originalPublicAppVariant = process.env.EXPO_PUBLIC_APP_VARIANT;

  afterEach(() => {
    if (originalAppVariant === undefined) {
      delete process.env.APP_VARIANT;
    } else {
      process.env.APP_VARIANT = originalAppVariant;
    }
    if (originalPublicAppVariant === undefined) {
      delete process.env.EXPO_PUBLIC_APP_VARIANT;
    } else {
      process.env.EXPO_PUBLIC_APP_VARIANT = originalPublicAppVariant;
    }
    jest.resetModules();
    jest.dontMock('expo-constants');
  });

  it('preserves production identity, scheme, icons, and database name by default', () => {
    delete process.env.APP_VARIANT;
    delete process.env.EXPO_PUBLIC_APP_VARIANT;

    const resolved = resolveAppConfig({ config: appJson.expo as never } as never);
    expect(resolved.name).toBe('Ranpon');
    expect(resolved.scheme).toBe('financialtracker');
    expect(resolved.android?.package).toBe('com.ranuelglennviray.FinancialTracker');
    expect(resolved.icon).toBe('./assets/branding/ranpon-android-icon.png');
    expect(resolved.android?.adaptiveIcon?.backgroundImage).toBe(
      './assets/branding/ranpon-android-background.png',
    );
    expect(resolved.android?.adaptiveIcon?.foregroundImage).toBe(
      './assets/branding/ranpon-android-foreground.png',
    );
    expect(resolved.extra?.appVariant).toBe('production');

    jest.resetModules();
    jest.doMock('expo-constants', () => ({
      __esModule: true,
      default: { expoConfig: { extra: { appVariant: 'production' } } },
    }));
    const { DATABASE_NAME } =
      jest.requireActual<typeof import('@/database/migrations')>('@/database/migrations');
    expect(DATABASE_NAME).toBe('financialtracker.db');
  });

  it('configures isolated development identity, scheme, icons, and database name', () => {
    process.env.APP_VARIANT = 'development';

    const resolved = resolveAppConfig({ config: appJson.expo as never } as never);
    expect(resolved.name).toBe('Ranpon DEV');
    expect(resolved.scheme).toBe('financialtracker-dev');
    expect(resolved.android?.package).toBe('com.ranuelglennviray.FinancialTracker.dev');
    expect(resolved.icon).toBe('./assets/branding/ranpon-android-icon-dev.png');
    expect(resolved.android?.adaptiveIcon?.backgroundColor).toBe('#1E3A8A');
    expect(resolved.android?.adaptiveIcon?.backgroundImage).toBe(
      './assets/branding/ranpon-android-background-dev.png',
    );
    expect(resolved.android?.adaptiveIcon?.foregroundImage).toBe(
      './assets/branding/ranpon-android-foreground-dev.png',
    );
    expect(resolved.android?.adaptiveIcon?.monochromeImage).toBe(
      './assets/branding/ranpon-android-monochrome-dev.png',
    );
    expect(resolved.extra?.appVariant).toBe('development');

    jest.resetModules();
    jest.doMock('expo-constants', () => ({
      __esModule: true,
      default: { expoConfig: { extra: { appVariant: 'development' } } },
    }));
    const { DATABASE_NAME } =
      jest.requireActual<typeof import('@/database/migrations')>('@/database/migrations');
    expect(DATABASE_NAME).toBe('financialtracker-dev.db');
  });
});
