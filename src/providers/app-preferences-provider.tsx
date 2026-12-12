import * as ScreenCapture from 'expo-screen-capture';
import { useSQLiteContext } from 'expo-sqlite';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PropsWithChildren,
} from 'react';
import { AppState, Platform } from 'react-native';

import { getAppPreferences, setAppPreference } from '@/repositories/preferences-repository';
import { applyBackgroundPrivacyProtection } from '@/services/platform-privacy';
import {
  changeLocalPin,
  createLocalPin,
  disableLocalPin,
  getPinStatus,
  verifyLocalPin,
  type PinStatus,
  type PinSetupProgress,
  type PinVerification,
} from '@/services/local-pin';
import { DEFAULT_APP_PREFERENCES, type AppPreferences } from '@/types/preferences';
import { hasLockTimeoutElapsed } from '@/utils/lock-timeout';
import { measurePinStage, pinPerformanceNow, recordPinDuration } from '@/utils/pin-performance';

type AppPreferencesContextValue = {
  preferences: AppPreferences;
  ready: boolean;
  loadError: string | null;
  pinEnabled: boolean;
  locked: boolean;
  privacyCoverVisible: boolean;
  pinRetryAt: number | null;
  screenCaptureError: string | null;
  updatePreference: <K extends keyof AppPreferences>(
    key: K,
    value: AppPreferences[K],
  ) => Promise<void>;
  refreshPreferences: () => Promise<void>;
  enablePin: (pin: string, onProgress?: PinSetupProgress) => Promise<void>;
  verifyPin: (pin: string) => Promise<PinVerification>;
  changePin: (currentPin: string, newPin: string) => Promise<PinVerification>;
  disablePin: (pin: string) => Promise<PinVerification>;
  lockNow: () => void;
  retrySettingsLoad: () => void;
};

const noProvider = async (): Promise<never> => {
  throw new Error('Application preferences are unavailable outside their provider.');
};

const noProviderUpdate = async <K extends keyof AppPreferences>(
  _key: K,
  _value: AppPreferences[K],
): Promise<void> => noProvider();

const fallbackContext: AppPreferencesContextValue = {
  preferences: DEFAULT_APP_PREFERENCES,
  ready: true,
  loadError: null,
  pinEnabled: false,
  locked: false,
  privacyCoverVisible: false,
  pinRetryAt: null,
  screenCaptureError: null,
  updatePreference: noProviderUpdate,
  refreshPreferences: noProvider,
  enablePin: noProvider,
  verifyPin: noProvider,
  changePin: noProvider,
  disablePin: noProvider,
  lockNow: () => undefined,
  retrySettingsLoad: () => undefined,
};

const AppPreferencesContext = createContext<AppPreferencesContextValue | null>(null);

export function AppPreferencesProvider({
  children,
  initialPinStatus,
}: PropsWithChildren<{ initialPinStatus: PinStatus }>) {
  const db = useSQLiteContext();
  const [preferences, setPreferences] = useState(DEFAULT_APP_PREFERENCES);
  const [ready, setReady] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [pinEnabled, setPinEnabled] = useState(initialPinStatus.configured);
  const [locked, setLocked] = useState(false);
  const [privacyCoverVisible, setPrivacyCoverVisible] = useState(false);
  const [pinRetryAt, setPinRetryAt] = useState<number | null>(initialPinStatus.retryAt);
  const [screenCaptureError, setScreenCaptureError] = useState<string | null>(null);
  const lastAppState = useRef<string | null | undefined>(AppState.currentState);
  const backgroundedAt = useRef<number | null>(null);
  const pendingPinEnable = useRef<Promise<void> | null>(null);

  const loadSettings = useCallback(async () => {
    const storedPreferences = await measurePinStage('preferences_load', () =>
      getAppPreferences(db),
    );
    setPreferences(storedPreferences);
    setLoadError(null);
    setReady(true);
  }, [db]);

  useEffect(() => {
    let active = true;
    void measurePinStage('preferences_load', () => getAppPreferences(db))
      .then((storedPreferences) => {
        if (active) {
          setPreferences(storedPreferences);
          setReady(true);
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setLoadError(
            error instanceof Error
              ? error.message
              : 'Local application preferences could not be loaded.',
          );
        }
      });
    return () => {
      active = false;
    };
  }, [db]);

  useEffect(() => {
    if (!ready) {
      return;
    }
    let active = true;
    const applyScreenCapturePreference = async () => {
      try {
        if (preferences.screenCaptureProtection) {
          if (Platform.OS === 'web') {
            throw new Error('Screen capture protection is available only on Android and iOS.');
          }
          await ScreenCapture.preventScreenCaptureAsync('financialtracker-preference');
        } else {
          await ScreenCapture.allowScreenCaptureAsync('financialtracker-preference');
        }
        await applyBackgroundPrivacyProtection(preferences.backgroundPrivacy);
        if (active) {
          setScreenCaptureError(null);
        }
      } catch (error) {
        if (active) {
          setScreenCaptureError(
            error instanceof Error
              ? error.message
              : 'Screen capture protection could not be applied.',
          );
        }
      }
    };
    void applyScreenCapturePreference();
    return () => {
      active = false;
    };
  }, [preferences.backgroundPrivacy, preferences.screenCaptureProtection, ready]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState) => {
      const previousState = lastAppState.current;
      lastAppState.current = nextState;

      if (nextState !== 'active') {
        if (backgroundedAt.current === null) {
          backgroundedAt.current = Date.now();
        }
        if (preferences.backgroundPrivacy) {
          setPrivacyCoverVisible(true);
        }
        if (pinEnabled && preferences.lockTimeout === 'IMMEDIATELY') {
          setLocked(true);
        }
        return;
      }

      if (previousState !== 'active') {
        const timeAway = backgroundedAt.current ?? Date.now();
        if (
          pinEnabled &&
          hasLockTimeoutElapsed(preferences.lockTimeout, timeAway, Date.now())
        ) {
          setLocked(true);
        }
        backgroundedAt.current = null;
        setPrivacyCoverVisible(false);
      }
    });
    return () => subscription.remove();
  }, [pinEnabled, preferences.backgroundPrivacy, preferences.lockTimeout]);

  const updatePreference = useCallback(
    async <K extends keyof AppPreferences>(key: K, value: AppPreferences[K]) => {
      await setAppPreference(db, key, value);
      setPreferences((current) => ({ ...current, [key]: value }));
    },
    [db],
  );

  const enablePin = useCallback(
    async (pin: string, onProgress?: PinSetupProgress) => {
      const setEnabledState = () => {
        setPreferences((current) => ({ ...current, lockTimeout: 'IMMEDIATELY' }));
        setPinEnabled(true);
        setPinRetryAt(null);
        setLocked(false);
      };

      const pending = pendingPinEnable.current;
      if (pending) {
        await pending;
        const verification = await verifyLocalPin(pin);
        if (!verification.success) {
          throw new Error('The saved PIN could not be verified. PIN protection remains locked.');
        }
        return;
      }

      const operation = measurePinStage('pin_setup_total', async () => {
        onProgress?.('preferences');
        await measurePinStage('pin_setup_preference_write', () =>
          setAppPreference(db, 'lockTimeout', 'IMMEDIATELY'),
        );
        try {
          await createLocalPin(pin, onProgress);
        } catch (creationError) {
          let status;
          try {
            status = await getPinStatus();
          } catch (statusError) {
            const detail =
              statusError instanceof Error
                ? statusError.message
                : 'Secure PIN status could not be verified.';
            throw new Error(
              `PIN setup did not complete cleanly. Access remains locked until secure status is verified. ${detail}`,
            );
          }

          if (!status.configured) {
            throw creationError;
          }

          const verification = await verifyLocalPin(pin);
          if (!verification.success) {
            throw creationError;
          }
        }
        setEnabledState();
      });
      pendingPinEnable.current = operation;
      try {
        await operation;
      } finally {
        if (pendingPinEnable.current === operation) {
          pendingPinEnable.current = null;
        }
      }
    },
    [db],
  );

  const verifyPin = useCallback(async (pin: string) => {
    const result = await measurePinStage('provider_pin_verification', () =>
      verifyLocalPin(pin),
    );
    const stateUpdateStartedAt = pinPerformanceNow();
    setPinRetryAt(result.retryAt);
    if (result.success) {
      setLocked(false);
    }
    recordPinDuration('auth_state_update_schedule', stateUpdateStartedAt);
    return result;
  }, []);

  const changePin = useCallback(async (currentPin: string, newPin: string) => {
    const result = await changeLocalPin(currentPin, newPin);
    setPinRetryAt(result.retryAt);
    return result;
  }, []);

  const disablePin = useCallback(
    async (pin: string) => {
      const result = await disableLocalPin(pin);
      setPinRetryAt(result.retryAt);
      if (result.success) {
        await setAppPreference(db, 'lockTimeout', 'IMMEDIATELY');
        setPreferences((current) => ({ ...current, lockTimeout: 'IMMEDIATELY' }));
        setPinEnabled(false);
        setLocked(false);
      }
      return result;
    },
    [db],
  );

  const lockNow = useCallback(() => {
    if (pinEnabled) {
      setLocked(true);
    }
  }, [pinEnabled]);

  const retrySettingsLoad = useCallback(() => {
    setReady(false);
    setLoadError(null);
    void loadSettings().catch((error: unknown) => {
      setLoadError(
        error instanceof Error
          ? error.message
          : 'Local preferences and secure PIN status could not be loaded.',
      );
    });
  }, [loadSettings]);

  const value = useMemo<AppPreferencesContextValue>(
    () => ({
      preferences,
      ready,
      loadError,
      pinEnabled,
      locked,
      privacyCoverVisible,
      pinRetryAt,
      screenCaptureError,
      updatePreference,
      refreshPreferences: loadSettings,
      enablePin,
      verifyPin,
      changePin,
      disablePin,
      lockNow,
      retrySettingsLoad,
    }),
    [
      preferences,
      ready,
      loadError,
      pinEnabled,
      locked,
      privacyCoverVisible,
      pinRetryAt,
      screenCaptureError,
      updatePreference,
      loadSettings,
      enablePin,
      verifyPin,
      changePin,
      disablePin,
      lockNow,
      retrySettingsLoad,
    ],
  );

  return <AppPreferencesContext.Provider value={value}>{children}</AppPreferencesContext.Provider>;
}

export function useAppPreferences(): AppPreferencesContextValue {
  return useContext(AppPreferencesContext) ?? fallbackContext;
}
