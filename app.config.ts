import type { ConfigContext, ExpoConfig } from 'expo/config';

const PRODUCTION_PACKAGE = 'com.ranuelglennviray.FinancialTracker';
const DEV_PACKAGE = `${PRODUCTION_PACKAGE}.dev`;
const PRODUCTION_SCHEME = 'financialtracker';
const DEV_SCHEME = `${PRODUCTION_SCHEME}-dev`;
const DEV_BACKGROUND_COLOR = '#1E3A8A';
const PRODUCTION_ICON = './assets/branding/ranpon-android-icon.png';
const DEV_ICON = './assets/branding/ranpon-android-icon-dev.png';
const PRODUCTION_BACKGROUND = './assets/branding/ranpon-android-background.png';
const DEV_ICON_BACKGROUND = './assets/branding/ranpon-android-background-dev.png';
const PRODUCTION_FOREGROUND = './assets/branding/ranpon-android-foreground.png';
const DEV_FOREGROUND = './assets/branding/ranpon-android-foreground-dev.png';
const PRODUCTION_MONOCHROME = './assets/branding/ranpon-android-monochrome.png';
const DEV_MONOCHROME = './assets/branding/ranpon-android-monochrome-dev.png';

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
          backgroundColor: isDev
            ? DEV_BACKGROUND_COLOR
            : (plugin[1] as Record<string, unknown>).backgroundColor,
        },
      ] as typeof plugin;
    }
    return plugin;
  });

  return {
    ...config,
    name: isDev ? 'Ranpon DEV' : (config.name ?? 'Ranpon'),
    slug: config.slug ?? 'FinancialTracker',
    icon: isDev ? DEV_ICON : (config.icon ?? PRODUCTION_ICON),
    backgroundColor: isDev ? DEV_BACKGROUND_COLOR : config.backgroundColor,
    scheme: isDev ? DEV_SCHEME : config.scheme,
    ios: {
      ...config.ios,
      icon: isDev ? DEV_ICON : (config.ios?.icon ?? PRODUCTION_ICON),
      ...(isDev ? { bundleIdentifier: DEV_PACKAGE } : {}),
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
