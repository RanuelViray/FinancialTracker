import Constants from 'expo-constants';
import { useState, type ReactNode } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ActionButton } from '@/components/ActionButton';
import { PinPad } from '@/components/PinPad';
import { AppPage } from '@/components/AppPage';
import { BorderRadius, Dimensions, Spacing, Typography } from '@/constants/theme';
import { DataManagementSection } from '@/features/settings/DataManagementSection';
import { useAppTheme } from '@/hooks/use-app-theme';
import { useAppPreferences } from '@/providers/app-preferences-provider';
import type { PinSetupStage } from '@/services/local-pin';
import type { AppearancePreference, LockTimeout } from '@/types/preferences';

type PinFlow = 'enable' | 'change' | 'disable';
type PinStage = 'current' | 'new' | 'confirm';

const APPEARANCE_OPTIONS: { value: AppearancePreference; label: string }[] = [
  { value: 'SYSTEM', label: 'System' },
  { value: 'LIGHT', label: 'Light' },
  { value: 'DARK', label: 'Dark' },
];

const LOCK_TIMEOUT_OPTIONS: { value: LockTimeout; label: string }[] = [
  { value: 'IMMEDIATELY', label: 'Immediately' },
  { value: '30_SECONDS', label: '30 sec' },
  { value: '1_MINUTE', label: '1 min' },
  { value: '5_MINUTES', label: '5 min' },
];

const PIN_SETUP_TIMEOUT_MS = 30_000;

const PIN_SETUP_STAGE_LABELS: Record<PinSetupStage, string> = {
  preferences: 'Updating local security settings…',
  checking: 'Checking secure storage…',
  deriving: 'Preparing your protected PIN credential…',
  saving: 'Saving securely on this device…',
  verifying: 'Verifying the saved credential…',
};

async function waitForPinSetup<T>(operation: Promise<T>): Promise<T> {
  let timeout: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timeout = setTimeout(
      () =>
        reject(
          new Error(
            'PIN setup is taking longer than expected. Do not retry yet. Fully restart the app, then check whether PIN protection is on before setting it up again.',
          ),
        ),
      PIN_SETUP_TIMEOUT_MS,
    );
  });
  try {
    return await Promise.race([operation, deadline]);
  } finally {
    if (timeout !== undefined) {
      clearTimeout(timeout);
    }
  }
}

export function SettingsScreen() {
  const { colors } = useAppTheme();
  const {
    preferences,
    updatePreference,
    pinEnabled,
    lockNow,
    screenCaptureError,
  } = useAppPreferences();
  const [pinFlow, setPinFlow] = useState<PinFlow | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pinNotice, setPinNotice] = useState<string | null>(null);

  async function savePreference<K extends keyof typeof preferences>(
    key: K,
    value: (typeof preferences)[K],
  ) {
    setError(null);
    try {
      await updatePreference(key, value);
    } catch (saveError) {
      setError(
        saveError instanceof Error
          ? saveError.message
          : 'This preference could not be saved to local storage.',
      );
    }
  }

  return (
    <AppPage title="Settings" subtitle="Appearance, privacy, and local app controls.">
      <SettingsSection title="APPEARANCE">
        <Text style={[styles.helper, { color: colors.textSecondary }]}>
          Choose how FinancialTracker looks. Changes apply immediately.
        </Text>
        <View style={styles.options}>
          {APPEARANCE_OPTIONS.map((option) => (
            <SettingOption
              key={option.value}
              label={option.label}
              selected={preferences.appearance === option.value}
              onPress={() => void savePreference('appearance', option.value)}
            />
          ))}
        </View>
      </SettingsSection>

      <SettingsSection title="PRIVACY">
        <SettingToggle
          label="Hide financial balances"
          detail="Masks saved amounts on Home, Accounts, History, and transaction details."
          value={preferences.hideBalances}
          onValueChange={(value) => void savePreference('hideBalances', value)}
        />
        <SettingToggle
          label="Background privacy cover"
          detail="Shows a neutral screen when the app is inactive. This JavaScript cover may not hide the OS snapshot instantly."
          value={preferences.backgroundPrivacy}
          onValueChange={(value) => void savePreference('backgroundPrivacy', value)}
        />
        <SettingToggle
          label="Block screenshots and recording"
          detail={
            screenCaptureError
              ? `Protection could not be applied: ${screenCaptureError}`
              : 'Uses Android FLAG_SECURE or the supported iOS capture controls. Enabled only by your choice.'
          }
          value={preferences.screenCaptureProtection}
          onValueChange={(value) => void savePreference('screenCaptureProtection', value)}
          error={Boolean(screenCaptureError)}
        />
        <Text style={[styles.securityNote, { color: colors.textSecondary }]}>
          Balance masking is visual only. Neither masking nor a local PIN encrypts your SQLite
          financial records.
        </Text>
      </SettingsSection>

      <SettingsSection title="APP LOCK">
        <View style={styles.securityHeader}>
          <View style={styles.securityCopy}>
            <Text style={[styles.rowTitle, { color: colors.text }]}>
              {pinEnabled ? 'PIN protection is on' : 'PIN protection is off'}
            </Text>
            <Text style={[styles.helper, { color: colors.textSecondary }]}>
              Optional local six-digit PIN. This is not bank authentication.
            </Text>
          </View>
          {pinNotice ? (
            <Text accessibilityRole="alert" style={[styles.success, { color: colors.positive }]}>
              {pinNotice}
            </Text>
          ) : null}
          <Text style={[styles.stateLabel, { color: pinEnabled ? colors.positive : colors.textSecondary }]}>
            {pinEnabled ? 'ON' : 'OFF'}
          </Text>
        </View>

        {pinEnabled ? (
          <>
            <View style={styles.actions}>
              <ActionButton
                label="Change PIN"
                icon="settings"
                comingSoon={false}
                onPress={() => {
                  setPinNotice(null);
                  setPinFlow('change');
                }}
              />
              <ActionButton
                label="Turn off PIN"
                icon="remove"
                tone="negative"
                comingSoon={false}
                onPress={() => {
                  setPinNotice(null);
                  setPinFlow('disable');
                }}
              />
            </View>
            <Text style={[styles.rowTitle, { color: colors.text }]}>Lock after app is away</Text>
            <View style={styles.options}>
              {LOCK_TIMEOUT_OPTIONS.map((option) => (
                <SettingOption
                  key={option.value}
                  label={option.label}
                  selected={preferences.lockTimeout === option.value}
                  onPress={() => void savePreference('lockTimeout', option.value)}
                />
              ))}
            </View>
            <ActionButton
              label="Lock now"
              icon="remove"
              comingSoon={false}
              onPress={lockNow}
            />
            <Text style={[styles.securityNote, { color: colors.textSecondary }]}>
              A forgotten app PIN cannot be reset. Keep a current encrypted backup and its separate
              passphrase somewhere safe before clearing app storage or reinstalling.
            </Text>
          </>
        ) : (
          <>
            <ActionButton
              label="Set up app PIN"
              icon="settings"
              emphasis
              comingSoon={false}
              onPress={() => {
                setPinNotice(null);
                setPinFlow('enable');
              }}
            />
            <Text style={[styles.helper, { color: colors.textSecondary }]}>
              The first lock timeout is set to Immediately. SecureStore protects the PIN verifier;
              the SQLite database remains unencrypted.
            </Text>
          </>
        )}
      </SettingsSection>

      <DataManagementSection />

      <SettingsSection title="ABOUT">
        <View style={[styles.aboutPanel, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <AboutRow label="Application" value="FinancialTracker" />
          <AboutRow label="Tagline" value="Know where your money is." />
          <AboutRow label="Version" value={Constants.expoConfig?.version ?? 'Unavailable'} />
          <AboutRow label="Default currency" value="Philippine Peso (PHP)" />
          <AboutRow label="Storage" value="Local SQLite on this device" />
          <Text style={[styles.securityNote, { color: colors.textSecondary }]}>
            No bank connection or cloud sync is configured. Local SQLite records are not encrypted
            by the app PIN. Encrypted backups require a separate passphrase; CSV exports are
            unencrypted. Android cloud backup is disabled; device-to-device transfer behavior may vary.
          </Text>
        </View>
      </SettingsSection>

      {error ? (
        <Text accessibilityRole="alert" style={[styles.error, { color: colors.negative }]}>
          {error}
        </Text>
      ) : null}

      {pinFlow ? (
        <PinWorkflowModal
          key={pinFlow}
          flow={pinFlow}
          onClose={() => setPinFlow(null)}
          onComplete={() => {
            setPinNotice(
              pinFlow === 'enable'
                ? 'PIN protection is on.'
                : pinFlow === 'change'
                  ? 'Your PIN was changed.'
                  : 'PIN protection is off.',
            );
            setPinFlow(null);
          }}
        />
      ) : null}
    </AppPage>
  );
}

function PinWorkflowModal({
  flow,
  onClose,
  onComplete,
}: {
  flow: PinFlow;
  onClose: () => void;
  onComplete: () => void;
}) {
  const { colors } = useAppTheme();
  const {
    enablePin,
    verifyPin,
    changePin,
    disablePin,
    pinRetryAt,
  } = useAppPreferences();
  const [stage, setStage] = useState<PinStage>(flow === 'enable' ? 'new' : 'current');
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(PIN_SETUP_STAGE_LABELS.preferences);

  const title =
    flow === 'disable'
      ? 'Turn off PIN protection'
      : stage === 'current'
        ? 'Verify current PIN'
        : stage === 'new'
          ? 'Create a new PIN'
          : 'Confirm your new PIN';
  const description =
    stage === 'current'
      ? 'Enter your current six-digit PIN.'
      : stage === 'confirm'
        ? 'Enter the same six digits again.'
        : 'Choose six digits. Avoid reusing a bank or device PIN.';

  async function handlePin(pin: string): Promise<boolean> {
    setError(null);
    setBusy(true);
    try {
      if (flow === 'enable') {
        if (stage === 'new') {
          setNewPin(pin);
          setStage('confirm');
          return true;
        }
        if (pin !== newPin) {
          setNewPin('');
          setStage('new');
          setError('The PINs did not match. Choose and confirm a new PIN.');
          return false;
        }
        setProgress(PIN_SETUP_STAGE_LABELS.preferences);
        await waitForPinSetup(
          enablePin(pin, (stage) => setProgress(PIN_SETUP_STAGE_LABELS[stage])),
        );
        onComplete();
        return true;
      }

      if (stage === 'current') {
        if (flow === 'disable') {
          const result = await disablePin(pin);
          if (!result.success) {
            setError(
              result.retryAt
                ? 'Too many attempts. Wait for the retry timer before trying again.'
                : 'The current PIN is incorrect.',
            );
            return false;
          }
          onComplete();
          return true;
        }
        const result = await verifyPin(pin);
        if (!result.success) {
          setError(
            result.retryAt
              ? 'Too many attempts. Wait for the retry timer before trying again.'
              : 'The current PIN is incorrect.',
          );
          return false;
        }
        setCurrentPin(pin);
        setStage('new');
        return true;
      }

      if (stage === 'new') {
        setNewPin(pin);
        setStage('confirm');
        return true;
      }

      if (pin !== newPin) {
        setNewPin('');
        setStage('new');
        setError('The PINs did not match. Choose and confirm a new PIN.');
        return false;
      }
      const result = await changePin(currentPin, pin);
      if (!result.success) {
        setCurrentPin('');
        setNewPin('');
        setStage('current');
        setError(
          result.retryAt
            ? 'Too many attempts. Wait for the retry timer before trying again.'
            : 'The current PIN could not be verified. Start again.',
        );
        return false;
      }
      onComplete();
      return true;
    } catch (pinError) {
      setError(pinError instanceof Error ? pinError.message : 'PIN protection could not be updated.');
      return false;
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      animationType="fade"
      onRequestClose={() => {
        if (!busy) {
          onClose();
        }
      }}
      transparent
      visible>
      <View style={[styles.modalOverlay, { backgroundColor: colors.overlay }]}>
        <SafeAreaView
          accessibilityViewIsModal
          style={[styles.modalPanel, { backgroundColor: colors.surface }]}>
          <ScrollView
            contentContainerStyle={styles.modalContent}
            keyboardShouldPersistTaps="handled">
            <PinPad
              key={`${flow}-${stage}`}
              title={title}
              description={description}
              error={error}
              busyMessage={flow === 'enable' ? progress : 'Verifying PIN…'}
              busy={busy}
              retryAt={pinRetryAt}
              cancelLabel="Cancel"
              onCancel={busy ? undefined : onClose}
              onComplete={handlePin}
            />
            {flow === 'disable' ? (
              <Text style={[styles.helper, { color: colors.textSecondary }]}>
                Verification is required before local PIN protection is removed.
              </Text>
            ) : null}
          </ScrollView>
        </SafeAreaView>
      </View>
    </Modal>
  );
}

function SettingsSection({ title, children }: { title: string; children: ReactNode }) {
  const { colors } = useAppTheme();
  return (
    <View style={styles.section}>
      <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>{title}</Text>
      <View style={[styles.sectionContent, { borderColor: colors.border }]}>{children}</View>
    </View>
  );
}

function SettingOption({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  const { colors } = useAppTheme();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[
        styles.option,
        {
          backgroundColor: selected ? colors.mutedSurface : colors.surface,
          borderColor: selected ? colors.primaryAccent : colors.border,
        },
      ]}>
      <Text style={[styles.optionText, { color: selected ? colors.primaryAccent : colors.text }]}>
        {label}
      </Text>
    </Pressable>
  );
}

function SettingToggle({
  label,
  detail,
  value,
  onValueChange,
  error = false,
}: {
  label: string;
  detail: string;
  value: boolean;
  onValueChange: (value: boolean) => void;
  error?: boolean;
}) {
  const { colors } = useAppTheme();
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityHint={detail}
      accessibilityState={{ checked: value }}
      onPress={() => onValueChange(!value)}
      style={styles.toggleRow}>
      <View style={styles.toggleCopy}>
        <Text style={[styles.rowTitle, { color: colors.text }]}>{label}</Text>
        <Text style={[styles.helper, { color: error ? colors.negative : colors.textSecondary }]}>
          {detail}
        </Text>
      </View>
      <View
        style={[
          styles.switchTrack,
          {
            backgroundColor: value ? colors.primaryAccent : colors.mutedSurface,
            borderColor: value ? colors.primaryAccent : colors.border,
          },
        ]}>
        <View
          style={[
            styles.switchThumb,
            {
              backgroundColor: colors.surface,
              alignSelf: value ? 'flex-end' : 'flex-start',
            },
          ]}
        />
      </View>
    </Pressable>
  );
}

function AboutRow({ label, value }: { label: string; value: string }) {
  const { colors } = useAppTheme();
  return (
    <View style={styles.aboutRow}>
      <Text style={[styles.helper, { color: colors.textSecondary }]}>{label}</Text>
      <Text style={[styles.aboutValue, { color: colors.text }]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    gap: Spacing.xs,
  },
  sectionTitle: {
    ...Typography.caption,
    fontWeight: '700',
    letterSpacing: 0.8,
  },
  sectionContent: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingVertical: Spacing.sm,
    gap: Spacing.sm,
  },
  helper: {
    ...Typography.caption,
  },
  options: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.xs,
  },
  option: {
    minHeight: Dimensions.touchTarget,
    borderWidth: 1,
    borderRadius: BorderRadius.small,
    paddingHorizontal: Spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionText: {
    ...Typography.bodyEmphasis,
  },
  toggleRow: {
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  toggleCopy: {
    flex: 1,
    gap: Spacing.xxs,
  },
  rowTitle: {
    ...Typography.bodyEmphasis,
  },
  switchTrack: {
    width: 52,
    height: 32,
    borderWidth: 1,
    borderRadius: BorderRadius.pill,
    justifyContent: 'center',
    padding: 3,
  },
  switchThumb: {
    width: 24,
    height: 24,
    borderRadius: BorderRadius.pill,
  },
  securityHeader: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.md,
  },
  securityCopy: {
    flex: 1,
    gap: Spacing.xxs,
  },
  stateLabel: {
    ...Typography.caption,
    fontWeight: '700',
  },
  actions: {
    flexDirection: 'row',
    gap: Spacing.xs,
  },
  securityNote: {
    ...Typography.caption,
    lineHeight: 18,
  },
  aboutPanel: {
    borderWidth: 1,
    borderRadius: BorderRadius.medium,
    padding: Spacing.md,
    gap: Spacing.md,
  },
  aboutRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: Spacing.md,
  },
  aboutValue: {
    ...Typography.bodyEmphasis,
    flex: 1,
    textAlign: 'right',
  },
  error: {
    ...Typography.body,
  },
  success: {
    ...Typography.bodyEmphasis,
  },
  modalOverlay: {
    flex: 1,
    justifyContent: 'center',
    padding: Spacing.md,
  },
  modalPanel: {
    width: '100%',
    maxWidth: 460,
    maxHeight: '90%',
    alignSelf: 'center',
    borderRadius: BorderRadius.medium,
    overflow: 'hidden',
  },
  modalContent: {
    alignItems: 'center',
    paddingVertical: Spacing.md,
  },
});
