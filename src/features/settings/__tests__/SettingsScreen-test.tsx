/* eslint-disable @typescript-eslint/no-require-imports -- Register test doubles before loading the screen. */
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import type { PropsWithChildren } from 'react';

jest.doMock('react-native/Libraries/Modal/Modal', () => {
  const React = require('react');
  return {
    __esModule: true,
    default: ({ children }: PropsWithChildren) =>
      React.createElement(React.Fragment, null, children),
  };
});

jest.doMock('@/hooks/use-app-theme', () => ({
  useAppTheme: () => ({
    scheme: 'light',
    colors: {
      border: '#E5E7EB',
      background: '#F7F8FA',
      elevatedSurface: '#FFFFFF',
      mutedSurface: '#EEF2EE',
      negative: '#DC2626',
      negativeSoft: '#FEECEE',
      overlay: 'rgba(0,0,0,0.4)',
      positive: '#15803D',
      positiveSoft: '#E8F5EE',
      primary: '#14532D',
      primaryAccent: '#16A34A',
      accentText: '#14532D',
      onPrimary: '#FFFFFF',
      onNegative: '#FFFFFF',
      surface: '#FFFFFF',
      surfaceSubtle: '#F0F3EE',
      text: '#111827',
      textSecondary: '#6B7280',
      textTertiary: '#78847B',
      divider: '#E7ECE7',
      transfer: '#1D4ED8',
      onPositive: '#FFFFFF',
    },
    typography: {},
  }),
}));

jest.doMock('expo-sqlite', () => ({
  useSQLiteContext: () => ({}),
}));

jest.doMock('@/repositories/account-repository', () => ({
  getAccounts: async () => [],
}));

jest.doMock('@/features/settings/DataManagementSection', () => ({
  DataManagementSection: () => null,
}));

jest.doMock('@/providers/app-preferences-provider', () => {
  const React = require('react');
  const Context = React.createContext(null);
  const pinState = { configured: false };
  const updatePreference = jest.fn();
  const createPin = jest.fn(async () => {
    pinState.configured = true;
  });
  return {
    AppPreferencesProvider: ({ children }: PropsWithChildren) => {
      const [pinEnabled, setPinEnabled] = React.useState(false);
      const [preferences, setPreferences] = React.useState({
        appearance: 'SYSTEM',
        hideBalances: false,
        backgroundPrivacy: false,
        screenCaptureProtection: false,
        lockTimeout: 'IMMEDIATELY',
      });
      updatePreference.mockImplementation(async (key: string, value: unknown) => {
        setPreferences((current: typeof preferences) => ({
          ...current,
          [key]: value,
        }) as typeof preferences);
      });
      const value = {
        preferences,
        updatePreference,
        refreshPreferences: async () => undefined,
        pinEnabled,
        lockNow: () => undefined,
        screenCaptureError: null,
        pinRetryAt: null,
        enablePin: async (_pin: string, onProgress?: (stage: string) => void) => {
          onProgress?.('checking');
          await createPin();
          setPinEnabled(true);
        },
        verifyPin: async (pin: string) => ({
          success: pinState.configured && pin === '123456',
          retryAt: null,
        }),
        changePin: async () => ({ success: true, retryAt: null }),
        disablePin: async () => ({ success: true, retryAt: null }),
      };
      return React.createElement(Context.Provider, { value }, children);
    },
    useAppPreferences: () => React.useContext(Context),
    __test: { pinState, createPin, updatePreference },
  };
});

const { SettingsScreen } = require('@/features/settings/SettingsScreen') as typeof import('@/features/settings/SettingsScreen');
const { AppPreferencesProvider } =
  require('@/providers/app-preferences-provider') as typeof import('@/providers/app-preferences-provider');
const mockHarness = require('@/providers/app-preferences-provider').__test as {
  pinState: { configured: boolean };
  createPin: jest.Mock;
  updatePreference: jest.Mock;
};

function renderSettings() {
  return render(
    <AppPreferencesProvider
      initialPinStatus={{ configured: false, failedAttempts: 0, retryAt: null }}>
      <SettingsScreen />
    </AppPreferencesProvider>,
  );
}

async function enterPin(screen: Awaited<ReturnType<typeof render>>, pin: string) {
  for (const digit of pin) {
    await fireEvent.press(screen.getByLabelText(`Digit ${digit}`));
  }
}

describe('PIN setup in Settings', () => {
  beforeEach(() => {
    mockHarness.pinState.configured = false;
    mockHarness.createPin.mockReset();
    mockHarness.createPin.mockImplementation(async () => {
      mockHarness.pinState.configured = true;
    });
    jest.useRealTimers();
  });

  it('creates a confirmed PIN, enables protection, and dismisses the modal', async () => {
    const screen = await renderSettings();
    await waitFor(() => expect(screen.getByText('PIN protection is off')).toBeTruthy());

    await fireEvent.press(screen.getByRole('button', { name: 'Set up app PIN' }));
    await enterPin(screen, '123456');
    await waitFor(() => expect(screen.getByText('Confirm your new PIN')).toBeTruthy());
    await enterPin(screen, '123456');

    await waitFor(() => {
      expect(screen.getByText('PIN protection is on')).toBeTruthy();
      expect(screen.getByText('ON')).toBeTruthy();
      expect(screen.getByText('PIN protection is on.')).toBeTruthy();
      expect(screen.queryByText('Confirm your new PIN')).toBeNull();
    });
    expect(mockHarness.createPin).toHaveBeenCalledTimes(1);
  });

  it('rejects mismatched confirmation and lets the user retry', async () => {
    const screen = await renderSettings();
    await waitFor(() => expect(screen.getByText('PIN protection is off')).toBeTruthy());

    await fireEvent.press(screen.getByRole('button', { name: 'Set up app PIN' }));
    await enterPin(screen, '123456');
    await waitFor(() => expect(screen.getByText('Confirm your new PIN')).toBeTruthy());
    await enterPin(screen, '000000');

    await waitFor(() => {
      expect(
        screen.getByText('The PINs did not match. Choose and confirm a new PIN.'),
      ).toBeTruthy();
      expect(screen.getByText('Create a new PIN')).toBeTruthy();
    });
    expect(screen.getByText('PIN protection is off')).toBeTruthy();
    expect(mockHarness.createPin).not.toHaveBeenCalled();
  });

  it('times out a stalled setup visibly and leaves the keypad responsive', async () => {
    jest.useFakeTimers();
    mockHarness.createPin.mockImplementationOnce(() => new Promise(() => undefined));
    const screen = await renderSettings();

    await fireEvent.press(screen.getByRole('button', { name: 'Set up app PIN' }));
    await enterPin(screen, '123456');
    await act(async () => {
      await Promise.resolve();
    });
    await enterPin(screen, '123456');

    expect(screen.getByText('Checking secure storage…')).toBeTruthy();
    await act(async () => {
      jest.advanceTimersByTime(30_000);
    });
    expect(
      screen.getByText(
        'PIN setup is taking longer than expected. Do not retry yet. Fully restart the app, then check whether PIN protection is on before setting it up again.',
      ),
    ).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Digit 1'));
    expect(screen.getByLabelText('1 of 6 PIN digits entered')).toBeTruthy();
    jest.useRealTimers();
  });
});

describe('Settings appearance and privacy controls', () => {
  it('persists a theme selection and updates its selected state immediately', async () => {
    mockHarness.updatePreference.mockClear();
    const screen = await renderSettings();
    const darkOption = screen.getByRole('radio', { name: 'Dark' });
    expect(screen.getByRole('radio', { name: 'System' }).props.accessibilityState.selected).toBe(true);

    await fireEvent.press(darkOption);
    expect(mockHarness.updatePreference).toHaveBeenCalledWith('appearance', 'DARK');
    await waitFor(() => {
      expect(screen.getByRole('radio', { name: 'Dark' }).props.accessibilityState.selected).toBe(true);
    });
  });

  it('exposes privacy controls as switches and changes their checked state', async () => {
    mockHarness.updatePreference.mockClear();
    const screen = await renderSettings();
    const hideBalances = screen.getByRole('switch', { name: 'Hide financial balances' });
    expect(hideBalances.props.accessibilityState.checked).toBe(false);

    await fireEvent.press(hideBalances);
    expect(mockHarness.updatePreference).toHaveBeenCalledWith('hideBalances', true);
    await waitFor(() => {
      expect(screen.getByRole('switch', { name: 'Hide financial balances' }).props.accessibilityState.checked).toBe(true);
    });
  });
});
