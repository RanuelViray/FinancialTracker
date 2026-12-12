import type { ConfigContext, ExpoConfig } from 'expo/config';

const PRODUCTION_PACKAGE = 'com.ranuelglennviray.FinancialTracker';
const DEV_PACKAGE = `${PRODUCTION_PACKAGE}.dev`;
const PRODUCTION_IOS_BUNDLE_ID = 'com.ranuelglennviray.virave';
const DEV_IOS_BUNDLE_ID = `${PRODUCTION_IOS_BUNDLE_ID}.dev`;
const PRODUCTION_SCHEME = 'financialtracker';
const DEV_SCHEME = `${PRODUCTION_SCHEME}-dev`;
const APP_BACKGROUND_COLOR = '#061B13';
const DEV_BACKGROUND_COLOR = '#14532D';
const PRODUCTION_ICON = './assets/branding/virave-android-icon.png';
const DEV_ICON = './assets/branding/virave-android-icon-dev.png';
const PRODUCTION_IOS_ICON = {
  light: './assets/branding/ios/virave-ios-icon.png',
  dark: './assets/branding/ios/virave-ios-icon-dark.png',
  tinted: './assets/branding/ios/virave-ios-icon-tinted.png',
};
const DEV_IOS_ICON = {
  light: './assets/branding/ios/virave-ios-icon-dev.png',
  dark: './assets/branding/ios/virave-ios-icon-dev-dark.png',
  tinted: './assets/branding/ios/virave-ios-icon-dev-tinted.png',
};
const PRODUCTION_BACKGROUND = './assets/branding/virave-android-background.png';
const DEV_ICON_BACKGROUND = './assets/branding/virave-android-background-dev.png';
const PRODUCTION_FOREGROUND = './assets/branding/virave-android-foreground.png';
const DEV_FOREGROUND = './assets/branding/virave-android-foreground-dev.png';
const PRODUCTION_MONOCHROME = './assets/branding/virave-android-monochrome.png';
const DEV_MONOCHROME = './assets/branding/virave-android-monochrome-dev.png';

export default ({ config }: ConfigContext): ExpoConfig => {
  const appVariant = process.env.APP_VARIANT === 'development' ? 'development' : 'production';
  const isDev = appVariant === 'development';

  const plugins = (config.plugins ?? []).map((plugin) => {
    if (
      Array.isArray(plugin) &&
      plugin[0] === 'expo-splash-screen' &&
      plugin[1] &&
      typeof plugin[1] === 'object'
    ) {
      return [
        'expo-splash-screen',
        {
          ...(plugin[1] as Record<string, unknown>),
          backgroundColor: (plugin[1] as Record<string, unknown>).backgroundColor,
        },
      ] as typeof plugin;
    }
    return plugin;
  });

  return {
    ...config,
    name: isDev ? 'Virave DEV' : (config.name ?? 'Virave'),
    slug: config.slug ?? 'FinancialTracker',
    icon: isDev ? DEV_ICON : (config.icon ?? PRODUCTION_ICON),
    backgroundColor: APP_BACKGROUND_COLOR,
    scheme: isDev ? DEV_SCHEME : config.scheme,
    ios: {
      ...config.ios,
      bundleIdentifier: isDev ? DEV_IOS_BUNDLE_ID : PRODUCTION_IOS_BUNDLE_ID,
      deploymentTarget: '16.4',
      supportsTablet: false,
      icon: isDev ? DEV_IOS_ICON : PRODUCTION_IOS_ICON,
      entitlements: {
        ...config.ios?.entitlements,
        'com.apple.developer.default-data-protection':
          'NSFileProtectionCompleteUntilFirstUserAuthentication',
      },
      infoPlist: {
        ...config.ios?.infoPlist,
        UIFileSharingEnabled: false,
        LSSupportsOpeningDocumentsInPlace: false,
      },
      privacyManifests: {
        ...config.ios?.privacyManifests,
        NSPrivacyTracking: false,
        NSPrivacyTrackingDomains: [],
        NSPrivacyCollectedDataTypes: [],
        NSPrivacyAccessedAPITypes: [],
      },
    },
    android: {
      ...config.android,
      package: isDev ? DEV_PACKAGE : (config.android?.package ?? PRODUCTION_PACKAGE),
      adaptiveIcon: {
        ...config.android?.adaptiveIcon,
        backgroundColor: isDev
          ? DEV_BACKGROUND_COLOR
          : config.android?.adaptiveIcon?.backgroundColor,
        backgroundImage: isDev
          ? DEV_ICON_BACKGROUND
          : (config.android?.adaptiveIcon?.backgroundImage ?? PRODUCTION_BACKGROUND),
        foregroundImage: isDev
          ? DEV_FOREGROUND
          : (config.android?.adaptiveIcon?.foregroundImage ?? PRODUCTION_FOREGROUND),
        monochromeImage: isDev
          ? DEV_MONOCHROME
          : (config.android?.adaptiveIcon?.monochromeImage ?? PRODUCTION_MONOCHROME),
      },
    },
    plugins,
    extra: {
      ...config.extra,
      appVariant,
    },
  };
};
