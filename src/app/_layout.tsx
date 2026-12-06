import { SQLiteProvider } from 'expo-sqlite';
import { Stack, type ErrorBoundaryProps } from 'expo-router';
import { Suspense, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  Platform,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { NavigationBar } from 'expo-navigation-bar';
import * as SplashScreen from 'expo-splash-screen';

import { AppIcon } from '@/components/AppIcon';
import { PinPad } from '@/components/PinPad';
import { BorderRadius, Spacing, Typography } from '@/constants/theme';
import { DATABASE_NAME, initializeDatabase } from '@/database/migrations';
import { useAppTheme } from '@/hooks/use-app-theme';
import { AppPreferencesProvider, useAppPreferences } from '@/providers/app-preferences-provider';
import {
  getPinStatus,
  verifyLocalPin,
  type PinStatus,
  type PinVerification,
} from '@/services/local-pin';
import {
  isNativePinDerivationAvailable,
} from '@/services/pin-derivation';
import { measurePinStage, pinPerformanceNow, recordPinDuration } from '@/utils/pin-performance';

if (Platform.OS !== 'web') {
  void SplashScreen.preventAutoHideAsync().catch((error: unknown) => {
    if (__DEV__) {
      console.warn('Native splash control could not be initialized.', error);
    }
  });
}

export default function RootLayout() {
  return <SecurePinBootstrap />;
}

function SecurePinBootstrap() {
  const [pinStatus, setPinStatus] = useState<PinStatus | null>(null);
  const [authenticated, setAuthenticated] = useState(false);
  const [authenticatedAt, setAuthenticatedAt] = useState<number | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    let active = true;
    void measurePinStage('secure_status_bootstrap', () => getPinStatus())
      .then((status) => {
        if (active) {
          setPinStatus(status);
          setAuthenticated(!status.configured);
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

  if (loadError) {
    return (
      <StartupError
        message={loadError}
        onRetry={() => {
          setLoadError(null);
          setPinStatus(null);
          setRetryCount((count) => count + 1);
        }}
      />
    );
  }
  if (!pinStatus) {
    return <StartupStatus message="Checking secure PIN status…" />;
  }
  if (!authenticated) {
    return (
      <PinUnlockGate
        retryAt={pinStatus.retryAt}
        verify={async (pin) => {
          const result = await verifyLocalPin(pin);
          setPinStatus((current) =>
            current
              ? {
                  ...current,
                  failedAttempts: result.success
                    ? 0
                    : current.failedAttempts + 1,
                  retryAt: result.retryAt,
                }
              : current,
          );
          if (result.success) {
            setAuthenticatedAt(pinPerformanceNow());
            setAuthenticated(true);
          }
          return result;
        }}
      />
    );
  }

  return (
    <Suspense fallback={<StartupStatus message="Opening your local finances…" />}>
      <SQLiteProvider
        databaseName={DATABASE_NAME}
        onInit={(db) =>
          measurePinStage('database_initialize', () => initializeDatabase(db))
        }
        useSuspense>
        <AppPreferencesProvider initialPinStatus={pinStatus}>
          <ApplicationRoot authenticatedAt={authenticatedAt} />
        </AppPreferencesProvider>
      </SQLiteProvider>
    </Suspense>
  );
}

function ApplicationRoot({ authenticatedAt }: { authenticatedAt: number | null }) {
  const { colors, scheme } = useAppTheme();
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
        <View style={styles.message}>
          <Text style={[styles.title, { color: colors.text }]}>Privacy settings unavailable</Text>
          <Text accessibilityRole="alert" style={[styles.body, { color: colors.textSecondary }]}>
            {loadError} Access remains blocked until local settings can be verified.
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={retrySettingsLoad}
            style={[styles.retryButton, { backgroundColor: colors.primary }]}>
            <Text style={styles.retryLabel}>Try again</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  if (!ready) {
    return <StartupStatus message="Loading local preferences…" />;
  }

  const protectedContent = locked || privacyCoverVisible;
  return (
    <View style={[styles.application, { backgroundColor: colors.background }]}>
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      {Platform.OS === 'android' ? (
        <NavigationBar style={scheme === 'dark' ? 'dark' : 'light'} />
      ) : null}
      <View
        accessibilityElementsHidden={protectedContent}
        importantForAccessibility={protectedContent ? 'no-hide-descendants' : 'auto'}
        style={styles.application}>
        <Stack screenOptions={{ headerShown: false }}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="account/new" options={{ presentation: 'modal' }} />
          <Stack.Screen name="account/[id]" options={{ presentation: 'modal' }} />
          <Stack.Screen name="account/[id]/edit" options={{ presentation: 'modal' }} />
          <Stack.Screen name="transaction/add" options={{ presentation: 'modal' }} />
          <Stack.Screen name="transaction/subtract" options={{ presentation: 'modal' }} />
          <Stack.Screen name="transaction/transfer" options={{ presentation: 'modal' }} />
          <Stack.Screen name="transaction/[id]" options={{ presentation: 'modal' }} />
          <Stack.Screen name="transaction/[id]/edit" options={{ presentation: 'modal' }} />
        </Stack>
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
  const [error, setError] = useState<string | null>(null);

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
      <View style={styles.gateBrand}>
        <View style={[styles.brandMark, { backgroundColor: colors.mutedSurface }]}>
          <AppIcon name="wallet" color={colors.primaryAccent} size={26} />
        </View>
        <Text style={[styles.brandName, { color: colors.text }]}>FinancialTracker</Text>
        <Text style={[styles.brandTagline, { color: colors.textSecondary }]}>
          Know where your money is.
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
          style={[styles.retryButton, { backgroundColor: colors.primary }]}>
          <Text style={styles.retryLabel}>Try again</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

function PrivacyCover() {
  const { colors } = useAppTheme();
  return (
    <View
      accessibilityViewIsModal
      style={[styles.privacyCover, { backgroundColor: colors.background }]}>
      <View style={[styles.brandMark, { backgroundColor: colors.mutedSurface }]}>
        <AppIcon name="wallet" color={colors.primaryAccent} size={26} />
      </View>
      <Text style={[styles.title, { color: colors.text }]}>FinancialTracker</Text>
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
      <View style={styles.message}>
        <Text style={[styles.title, { color: colors.text }]}>FinancialTracker could not start</Text>
        <Text style={[styles.body, { color: colors.textSecondary }]}>
          Local database initialization failed. Your existing data was not reset.
        </Text>
        <Text selectable style={[styles.error, { color: colors.negative }]}>
          {error.message}
        </Text>
        <Pressable
          accessibilityRole="button"
          onPress={retry}
          style={[styles.retryButton, { backgroundColor: colors.primary }]}>
          <Text style={styles.retryLabel}>Try again</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

function StartupStatus({ message }: { message: string }) {
  const { colors } = useAppTheme();

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.background }]}>
      <View style={styles.message}>
        <ActivityIndicator color={colors.primary} />
        <Text style={[styles.body, { color: colors.textSecondary }]}>{message}</Text>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  application: {
    flex: 1,
  },
  safeArea: {
    flex: 1,
  },
  gate: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.md,
  },
  gateBrand: {
    alignItems: 'center',
    gap: Spacing.sm,
  },
  brandMark: {
    width: 52,
    height: 52,
    borderRadius: BorderRadius.medium,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandName: {
    ...Typography.bodyEmphasis,
  },
  brandTagline: {
    ...Typography.caption,
  },
  lockNotice: {
    ...Typography.caption,
    textAlign: 'center',
    maxWidth: 320,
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
  },
  error: {
    ...Typography.caption,
    textAlign: 'center',
  },
  retryButton: {
    minHeight: 48,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: BorderRadius.medium,
    paddingHorizontal: Spacing.lg,
    marginTop: Spacing.sm,
  },
  retryLabel: {
    ...Typography.bodyEmphasis,
    color: '#FFFFFF',
  },
});
