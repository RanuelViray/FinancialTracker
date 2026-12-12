import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import appJson from '../../../app.json';
import resolveAppConfig from '../../../app.config';
import easConfig from '../../../eas.json';

const IOS_PRODUCTION_ICON = {
  light: './assets/branding/ios/virave-ios-icon.png',
  dark: './assets/branding/ios/virave-ios-icon-dark.png',
  tinted: './assets/branding/ios/virave-ios-icon-tinted.png',
};
const IOS_DEVELOPMENT_ICON = {
  light: './assets/branding/ios/virave-ios-icon-dev.png',
  dark: './assets/branding/ios/virave-ios-icon-dev-dark.png',
  tinted: './assets/branding/ios/virave-ios-icon-dev-tinted.png',
};

function expectSquare1024Png(relativePath: string) {
  const png = readFileSync(resolve(process.cwd(), relativePath));
  expect(png.subarray(1, 4).toString('ascii')).toBe('PNG');
  expect(png.readUInt32BE(16)).toBe(1024);
  expect(png.readUInt32BE(20)).toBe(1024);
}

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

  it('provides 1024-square source PNGs for every iOS icon appearance and app variant', () => {
    [
      ...Object.values(IOS_PRODUCTION_ICON),
      ...Object.values(IOS_DEVELOPMENT_ICON),
    ].forEach(expectSquare1024Png);
  });

  it('preserves production identity, scheme, icons, and database name by default', () => {
    delete process.env.APP_VARIANT;
    delete process.env.EXPO_PUBLIC_APP_VARIANT;

    const resolved = resolveAppConfig({ config: appJson.expo as never } as never);
    expect(resolved.name).toBe('Virave');
    expect(resolved.backgroundColor).toBe('#061B13');
    expect(resolved.scheme).toBe('financialtracker');
    expect(resolved.ios?.bundleIdentifier).toBe('com.ranuelglennviray.virave');
    expect(resolved.ios?.deploymentTarget).toBe('16.4');
    expect(resolved.ios?.supportsTablet).toBe(false);
    expect(resolved.ios?.icon).toEqual(IOS_PRODUCTION_ICON);
    expect(resolved.ios?.entitlements).toMatchObject({
      'com.apple.developer.default-data-protection':
        'NSFileProtectionCompleteUntilFirstUserAuthentication',
    });
    expect(resolved.ios?.infoPlist).toMatchObject({
      UIFileSharingEnabled: false,
      LSSupportsOpeningDocumentsInPlace: false,
    });
    expect(resolved.ios?.privacyManifests).toMatchObject({
      NSPrivacyTracking: false,
      NSPrivacyTrackingDomains: [],
      NSPrivacyCollectedDataTypes: [],
      NSPrivacyAccessedAPITypes: [],
    });
    expect(resolved.ios?.infoPlist?.ITSAppUsesNonExemptEncryption).toBeUndefined();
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
      ios: {
        backgroundColor: '#061B13',
        image: './assets/branding/virave-splash-symbol.png',
        imageWidth: 144,
        resizeMode: 'contain',
      },
    });
    expect(easConfig.build.development.ios?.image).toBe('sdk-58');
    expect(easConfig.build['ios-simulator'].ios).toMatchObject({
      image: 'sdk-58',
      simulator: true,
    });
    expect(easConfig.build['ios-internal'].distribution).toBe('internal');
    expect(easConfig.build['ios-production'].distribution).toBe('store');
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
    expect(resolved.ios?.bundleIdentifier).toBe('com.ranuelglennviray.virave.dev');
    expect(resolved.ios?.deploymentTarget).toBe('16.4');
    expect(resolved.ios?.supportsTablet).toBe(false);
    expect(resolved.ios?.icon).toEqual(IOS_DEVELOPMENT_ICON);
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
