import { NavigationBar } from 'expo-navigation-bar';
import { Stack, type ErrorBoundaryProps } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { SQLiteProvider } from 'expo-sqlite';
import { StatusBar } from 'expo-status-bar';
import { Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  AppState,
  Image,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppIcon } from '@/components/AppIcon';
import { AuthenticationRecoveryGate } from '@/components/AuthenticationRecoveryGate';
import { BrandOpeningAnimation } from '@/components/BrandOpeningAnimation';
import { PinPad } from '@/components/PinPad';
import { ViraveWordmark } from '@/components/ViraveWordmark';
import { BorderRadius, Brand, Dimensions, Spacing, Typography } from '@/constants/theme';
import { DATABASE_NAME, initializeDatabase } from '@/database/migrations';
import { useAppTheme } from '@/hooks/use-app-theme';
import { AppPreferencesProvider, useAppPreferences } from '@/providers/app-preferences-provider';
import { AppFeedbackProvider } from '@/providers/app-feedback-provider';
import {
  resolvePinBootstrapStatus,
  verifyLocalPin,
  type PinBootstrapStatus,
  type PinStatus,
  type PinVerification,
} from '@/services/local-pin';
import { hasFinancialDatabaseFiles } from '@/services/financial-database-files';
import {
  canCommitPinAuthentication,
  mayMountFinancialScreens,
  type PinBootstrapDecision,
} from '@/services/pin-bootstrap-state';
import { isNativePinDerivationAvailable } from '@/services/pin-derivation';
import { isDevelopmentVariant } from '@/utils/app-variant';
import { financialFormScreenOptions } from '@/utils/financial-form-navigation';
import { measurePinStage, pinPerformanceNow, recordPinDuration } from '@/utils/pin-performance';

if (Platform.OS !== 'web') {
  void SplashScreen.preventAutoHideAsync().catch((error: unknown) => {
    if (__DEV__) {
      console.warn('Native splash control could not be initialized.', error);
    }
  });
}

function SystemChrome() {
  const { scheme } = useAppTheme();

  return (
    <>
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      {Platform.OS === 'android' ? (
        <NavigationBar style={scheme === 'dark' ? 'dark' : 'light'} />
      ) : null}
    </>
  );
}

export default function RootLayout() {
  return <SecurePinBootstrap />;
}

function SecurePinBootstrap() {
  const [pinStatus, setPinStatus] = useState<PinStatus | null>(null);
  const [bootstrapDecision, setBootstrapDecision] = useState<PinBootstrapDecision | null>(null);
  const [authenticated, setAuthenticated] = useState(false);
  const [authenticatedAt, setAuthenticatedAt] = useState<number | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);
  const authLifecycleGeneration = useRef(0);
  const lastLifecycleState = useRef(AppState.currentState);

  const retryBootstrap = () => {
    setLoadError(null);
    setPinStatus(null);
    setBootstrapDecision(null);
    setRetryCount((count) => count + 1);
  };

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState) => {
      const previousState = lastLifecycleState.current;
      lastLifecycleState.current = nextState;
      if (nextState !== 'active') {
        authLifecycleGeneration.current += 1;
        return;
      }
      if (previousState !== 'active' && pinStatus === null && loadError === null) {
        setRetryCount((count) => count + 1);
      }
    });
    return () => subscription.remove();
  }, [loadError, pinStatus]);

  useEffect(() => {
    let active = true;
    void measurePinStage('secure_status_bootstrap', async () => {
      const databaseFilesExist = Platform.OS === 'web' ? true : hasFinancialDatabaseFiles();
      return resolvePinBootstrapStatus(databaseFilesExist);
    })
      .then(({ decision, pinStatus: status }: PinBootstrapStatus) => {
        if (active && AppState.currentState === 'active') {
          setPinStatus(status);
          setBootstrapDecision(decision);
          setAuthenticated(decision === 'no-pin');
          setAuthenticatedAt(null);
          setLoadError(null);
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setLoadError(
            error instanceof Error
              ? error.message
              : 'Secure PIN status could not be verified. Access remains locked.',
          );
        }
      });
    return () => {
      active = false;
    };
  }, [retryCount]);

  useEffect(() => {
    if (Platform.OS !== 'web' && (pinStatus !== null || loadError !== null)) {
      SplashScreen.hide();
    }
  }, [loadError, pinStatus]);

  let appContent: ReactNode;
  if (loadError) {
    appContent = (
      <>
        <SystemChrome />
        <StartupError
          message={loadError}
          onRetry={retryBootstrap}
        />
      </>
    );
  } else if (!pinStatus) {
    appContent = (
      <>
        <SystemChrome />
        <StartupStatus message="Checking secure PIN status…" />
      </>
    );
  } else if (bootstrapDecision === null) {
    appContent = (
      <>
        <SystemChrome />
        <StartupStatus message="Resolving secure access state…" />
      </>
    );
  } else if (bootstrapDecision === 'recovery-required') {
    appContent = (
      <AuthenticationRecoveryGate
        reason="The app cannot determine whether a PIN was intentionally disabled or the saved credential was lost."
        onRetry={retryBootstrap}
        onComplete={retryBootstrap}
      />
    );
  } else if (bootstrapDecision === 'pin-required' && !authenticated) {
    appContent = (
      <>
        <SystemChrome />
        <PinUnlockGate
          retryAt={pinStatus.retryAt}
          verify={async (pin) => {
            const lifecycleGeneration = authLifecycleGeneration.current;
            const result = await verifyLocalPin(pin);
            setPinStatus((current) =>
              current
                ? {
                    ...current,
                    failedAttempts: result.success ? 0 : current.failedAttempts + 1,
                    retryAt: result.retryAt,
                  }
                : current,
            );
            if (
              result.success &&
              canCommitPinAuthentication(
                lifecycleGeneration,
                authLifecycleGeneration.current,
                AppState.currentState === 'active',
              )
            ) {
              setAuthenticatedAt(pinPerformanceNow());
              setAuthenticated(true);
            } else if (result.success) {
              return { success: false, retryAt: result.retryAt };
            }
            return result;
          }}
        />
      </>
    );
  } else if (mayMountFinancialScreens(bootstrapDecision, authenticated)) {
    appContent = (
      <Suspense fallback={<StartupStatus message="Opening your local finances…" />}>
        <SQLiteProvider
          databaseName={DATABASE_NAME}
          onInit={(db) => measurePinStage('database_initialize', () => initializeDatabase(db))}
          useSuspense>
          <AppPreferencesProvider initialPinStatus={pinStatus}>
            <ApplicationRoot authenticatedAt={authenticatedAt} />
          </AppPreferencesProvider>
        </SQLiteProvider>
      </Suspense>
    );
  } else {
    appContent = (
      <>
        <SystemChrome />
        <StartupStatus message="Financial data stays hidden until secure access is resolved…" />
      </>
    );
  }

  return (
    <View style={styles.bootstrapRoot}>
      {appContent}
      {pinStatus !== null || loadError !== null ? <BrandOpeningAnimation /> : null}
    </View>
  );
}

function ApplicationRoot({ authenticatedAt }: { authenticatedAt: number | null }) {
  const { colors } = useAppTheme();
  const {
    ready,
    loadError,
    retrySettingsLoad,
    locked,
    pinEnabled,
    privacyCoverVisible,
    pinRetryAt,
    verifyPin,
  } = useAppPreferences();
  const unlockStartedAt = useRef<number | null>(null);

  useEffect(() => {
    if (!locked && unlockStartedAt.current !== null) {
      recordPinDuration('unlock_to_application_render', unlockStartedAt.current);
      unlockStartedAt.current = null;
    }
  }, [locked]);
  useEffect(() => {
    if (ready && authenticatedAt !== null) {
      recordPinDuration('pin_to_application_ready', authenticatedAt);
    }
  }, [authenticatedAt, ready]);

  if (loadError) {
    return (
      <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.background }]}>
        <SystemChrome />
        <View style={styles.message}>
          <Text style={[styles.title, { color: colors.text }]}>Privacy settings unavailable</Text>
          <Text accessibilityRole="alert" style={[styles.body, { color: colors.textSecondary }]}>
            {loadError} Access remains blocked until local settings can be verified.
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={retrySettingsLoad}
            style={({ pressed }) => [
              styles.retryButton,
              { backgroundColor: colors.primary, opacity: pressed ? 0.85 : 1 },
            ]}>
            <Text style={[styles.retryLabel, { color: colors.onPrimary }]}>
              Try again
            </Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  if (!ready) {
    return (
      <>
        <SystemChrome />
        <StartupStatus message="Loading local preferences…" />
      </>
    );
  }

  const protectedContent = locked || privacyCoverVisible;
  return (
    <View style={[styles.application, { backgroundColor: colors.background }]}>
      <SystemChrome />
      <View
        accessibilityElementsHidden={protectedContent}
        importantForAccessibility={protectedContent ? 'no-hide-descendants' : 'auto'}
        style={styles.application}>
        <AppFeedbackProvider>
          <Stack screenOptions={{ headerShown: false }}>
            <Stack.Screen name="(tabs)" />
            <Stack.Screen name="account/new" options={financialFormScreenOptions} />
            <Stack.Screen name="account/[id]" options={{ presentation: 'modal' }} />
            <Stack.Screen name="account/[id]/edit" options={financialFormScreenOptions} />
            <Stack.Screen name="transaction/add" options={financialFormScreenOptions} />
            <Stack.Screen name="transaction/subtract" options={financialFormScreenOptions} />
            <Stack.Screen name="transaction/transfer" options={financialFormScreenOptions} />
            <Stack.Screen name="transaction/[id]" options={{ presentation: 'modal' }} />
            <Stack.Screen name="transaction/[id]/edit" options={financialFormScreenOptions} />
          </Stack>
        </AppFeedbackProvider>
      </View>
      {locked && pinEnabled ? (
        <PinUnlockGate
          retryAt={pinRetryAt}
          verify={async (pin) => {
            unlockStartedAt.current = pinPerformanceNow();
            return verifyPin(pin);
          }}
        />
      ) : privacyCoverVisible ? (
        <PrivacyCover />
      ) : null}
    </View>
  );
}

function PinUnlockGate({
  retryAt,
  verify,
}: {
  retryAt: number | null;
  verify: (pin: string) => Promise<PinVerification>;
}) {
  const { colors } = useAppTheme();
  const { height, width } = useWindowDimensions();
  const [error, setError] = useState<string | null>(null);
  const compactLayout = height < 720 || width < 360;
  const logoSize = compactLayout ? 96 : 112;
  const logoImageSize = Math.round(logoSize * 1.62);
  const brandBackdrop = colors.primarySoft;

  async function handleUnlock(pin: string): Promise<boolean> {
    try {
      const result = await verify(pin);
      setError(
        result.success
          ? null
          : result.retryAt
            ? 'Too many attempts. Wait for the retry timer before trying again.'
            : 'Incorrect PIN. Try again.',
      );
      return result.success;
    } catch (verificationError) {
      setError(
        verificationError instanceof Error
          ? verificationError.message
          : 'PIN verification failed. Access remains locked.',
      );
      return false;
    }
  }

  return (
    <SafeAreaView
      accessibilityViewIsModal
      edges={['top', 'bottom', 'left', 'right']}
      style={[styles.gate, { backgroundColor: colors.background }]}>
      <ScrollView
        contentContainerStyle={styles.gateScroll}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}>
        <View style={styles.gateBrand}>
          <View
            style={[
              styles.brandMark,
              {
                width: logoSize,
                height: logoSize,
                borderRadius: compactLayout ? 24 : 28,
                backgroundColor: brandBackdrop,
              },
            ]}>
            <Image
              accessibilityLabel="Virave V-wallet symbol"
              resizeMode="contain"
              source={require('../../assets/branding/virave-symbol-transparent.png')}
              style={[styles.brandMarkImage, { width: logoImageSize, height: logoImageSize }]}
            />
          </View>
          <View style={styles.gateBrandName}>
            <ViraveWordmark
              fontSize={30}
              lineHeight={36}
              suffix={isDevelopmentVariant() ? 'DEV' : undefined}
            />
          </View>
          <Text style={[styles.brandTagline, { color: colors.textSecondary }]}>
            {Brand.tagline}
          </Text>
        </View>
        <PinPad
          title="Unlock your finances"
          description="Enter your six-digit local PIN to continue."
          error={error}
          busyMessage={
            isNativePinDerivationAvailable()
              ? 'Verifying PIN securely…'
              : 'Expo Go is using slower local verification…'
          }
          retryAt={retryAt}
          onComplete={handleUnlock}
        />
        <Text style={[styles.lockNotice, { color: colors.textSecondary }]}>
          Your PIN protects app access. It does not encrypt your local SQLite records.
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

function StartupError({ message, onRetry }: { message: string; onRetry: () => void }) {
  const { colors } = useAppTheme();
  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.background }]}>
      <View style={styles.message}>
        <Text style={[styles.title, { color: colors.text }]}>PIN status unavailable</Text>
        <Text accessibilityRole="alert" style={[styles.body, { color: colors.textSecondary }]}>
          {message}
        </Text>
        <Pressable
          accessibilityRole="button"
          onPress={onRetry}
          style={({ pressed }) => [
            styles.retryButton,
            { backgroundColor: colors.primary, opacity: pressed ? 0.85 : 1 },
          ]}>
          <Text style={[styles.retryLabel, { color: colors.onPrimary }]}>
            Try again
          </Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

function PrivacyCover() {
  const { colors } = useAppTheme();
  const accentColor = colors.accentText;
  const brandBackdrop = colors.primarySoft;

  return (
    <View
      accessibilityViewIsModal
      style={[styles.privacyCover, { backgroundColor: colors.background }]}>
      <View style={[styles.brandMark, { backgroundColor: brandBackdrop }]}>
        <AppIcon name="lock" color={accentColor} size={24} />
      </View>
      <ViraveWordmark
        fontSize={Typography.pageTitle.fontSize}
        lineHeight={Typography.pageTitle.lineHeight}
        suffix={isDevelopmentVariant() ? 'DEV' : undefined}
      />
      <Text style={[styles.body, { color: colors.textSecondary }]}>
        Your financial information is hidden while the app is inactive.
      </Text>
    </View>
  );
}

export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  const { colors } = useAppTheme();

  useEffect(() => {
    if (Platform.OS !== 'web') {
      SplashScreen.hide();
    }
  }, []);

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.background }]}>
      <SystemChrome />
      <View style={styles.message}>
        <Text style={[styles.title, { color: colors.text }]}>Virave could not start</Text>
        <Text style={[styles.body, { color: colors.textSecondary }]}>
          Local database initialization failed. Your existing data was not reset.
        </Text>
        <Text selectable style={[styles.error, { color: colors.negative }]}>
          {error.message}
        </Text>
        <Pressable
          accessibilityRole="button"
          onPress={retry}
          style={({ pressed }) => [
            styles.retryButton,
            { backgroundColor: colors.primary, opacity: pressed ? 0.85 : 1 },
          ]}>
          <Text style={[styles.retryLabel, { color: colors.onPrimary }]}>
            Try again
          </Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

function StartupStatus({ message }: { message: string }) {
  const { colors } = useAppTheme();
  const accentColor = colors.accentText;

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.background }]}>
      <View style={styles.message}>
        <ActivityIndicator color={accentColor} />
        <Text style={[styles.body, { color: colors.textSecondary }]}>{message}</Text>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  bootstrapRoot: {
    flex: 1,
  },
  application: {
    flex: 1,
  },
  safeArea: {
    flex: 1,
  },
  gate: {
    ...StyleSheet.absoluteFill,
  },
  gateScroll: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    gap: Spacing.xs,
  },
  gateBrand: {
    alignItems: 'center',
  },
  gateBrandName: {
    marginTop: 14,
  },
  brandTagline: {
    ...Typography.caption,
    marginTop: Spacing.xxs,
  },
  brandMark: {
    width: 60,
    height: 60,
    borderRadius: BorderRadius.xl,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'visible',
  },
  brandMarkImage: {
    width: 48,
    height: 48,
  },
  lockNotice: {
    ...Typography.caption,
    textAlign: 'center',
    maxWidth: 320,
    paddingHorizontal: Spacing.sm,
  },
  privacyCover: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.xl,
    gap: Spacing.sm,
  },
  message: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: Spacing.xl,
    gap: Spacing.md,
  },
  title: {
    ...Typography.sectionTitle,
    textAlign: 'center',
  },
  body: {
    ...Typography.body,
    textAlign: 'center',
    maxWidth: 320,
  },
  error: {
    ...Typography.caption,
    textAlign: 'center',
  },
  retryButton: {
    minHeight: Dimensions.touchTarget,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: BorderRadius.medium,
    paddingHorizontal: Spacing.lg,
    marginTop: Spacing.sm,
  },
  retryLabel: {
    ...Typography.bodyEmphasis,
  },
});
