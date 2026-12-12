import appJson from '../../../app.json';
import resolveAppConfig from '../../../app.config';

function getSplashOptions(config: ReturnType<typeof resolveAppConfig>) {
  const plugin = config.plugins?.find(
    (candidate) => Array.isArray(candidate) && candidate[0] === 'expo-splash-screen',
  );
  if (!Array.isArray(plugin)) {
    throw new Error('Expo splash configuration is missing.');
  }
  return plugin[1] as Record<string, unknown>;
}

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
    expect(resolved.name).toBe('Virave');
    expect(resolved.backgroundColor).toBe('#061B13');
    expect(resolved.scheme).toBe('financialtracker');
    expect(resolved.android?.package).toBe('com.ranuelglennviray.FinancialTracker');
    expect(resolved.icon).toBe('./assets/branding/virave-android-icon.png');
    expect(resolved.android?.adaptiveIcon?.backgroundImage).toBe(
      './assets/branding/virave-android-background.png',
    );
    expect(resolved.android?.adaptiveIcon?.foregroundImage).toBe(
      './assets/branding/virave-android-foreground.png',
    );
    expect(getSplashOptions(resolved)).toMatchObject({
      backgroundColor: '#061B13',
      image: './assets/branding/virave-splash-symbol.png',
      imageWidth: 144,
    });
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
    expect(resolved.name).toBe('Virave DEV');
    expect(resolved.backgroundColor).toBe('#061B13');
    expect(resolved.scheme).toBe('financialtracker-dev');
    expect(resolved.android?.package).toBe('com.ranuelglennviray.FinancialTracker.dev');
    expect(resolved.icon).toBe('./assets/branding/virave-android-icon-dev.png');
    expect(resolved.android?.adaptiveIcon?.backgroundColor).toBe('#14532D');
    expect(resolved.android?.adaptiveIcon?.backgroundImage).toBe(
      './assets/branding/virave-android-background-dev.png',
    );
    expect(resolved.android?.adaptiveIcon?.foregroundImage).toBe(
      './assets/branding/virave-android-foreground-dev.png',
    );
    expect(resolved.android?.adaptiveIcon?.monochromeImage).toBe(
      './assets/branding/virave-android-monochrome-dev.png',
    );
    expect(getSplashOptions(resolved)).toMatchObject({
      backgroundColor: '#061B13',
      image: './assets/branding/virave-splash-symbol.png',
      imageWidth: 144,
    });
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
