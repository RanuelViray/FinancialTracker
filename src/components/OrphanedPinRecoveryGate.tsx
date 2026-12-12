import { useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ViraveWordmark } from '@/components/ViraveWordmark';
import { BorderRadius, Dimensions, Spacing, Typography } from '@/constants/theme';
import { useAppTheme } from '@/hooks/use-app-theme';

type OrphanedPinRecoveryGateProps = {
  onRecover: () => Promise<void>;
};

export function OrphanedPinRecoveryGate({ onRecover }: OrphanedPinRecoveryGateProps) {
  const { colors } = useAppTheme();
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const canRecover = confirmation === 'RESET' && !busy;

  async function recover() {
    if (!canRecover) return;
    setBusy(true);
    setError(null);
    try {
      await onRecover();
    } catch (recoveryError) {
      setError(
        recoveryError instanceof Error
          ? recoveryError.message
          : 'The saved PIN could not be cleared. Access remains locked.',
      );
      setBusy(false);
    }
  }

  return (
    <SafeAreaView
      accessibilityViewIsModal
      edges={['top', 'bottom', 'left', 'right']}
      style={[styles.root, { backgroundColor: colors.background }]}>
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}>
        <ViraveWordmark fontSize={30} lineHeight={38} />
        <Text style={[styles.title, { color: colors.text }]}>No local database found</Text>
        <Text style={[styles.body, { color: colors.textSecondary }]}>
          iOS may keep Virave&apos;s PIN verifier in Keychain after the app is removed. This installation
          has no Virave financial database. If this is a fresh install, you can clear that saved PIN
          and start with an empty database.
        </Text>
        <Text style={[styles.body, { color: colors.textSecondary }]}>
          This does not recover local records. Encrypted backups are unaffected and can be restored
          after setup. If you expected this device to contain your records, cancel and restore a
          backup or contact support before continuing.
        </Text>
        <View style={styles.confirmation}>
          <Text style={[styles.label, { color: colors.text }]}>Type RESET to clear the saved PIN</Text>
          <TextInput
            accessibilityLabel="Type RESET to clear the saved PIN"
            autoCapitalize="characters"
            autoCorrect={false}
            editable={!busy}
            onChangeText={(value) => setConfirmation(value.toUpperCase())}
            placeholder="RESET"
            placeholderTextColor={colors.textTertiary}
            style={[
              styles.input,
              { backgroundColor: colors.surface, borderColor: colors.border, color: colors.text },
            ]}
            value={confirmation}
          />
        </View>
        {error ? (
          <Text accessibilityRole="alert" style={[styles.error, { color: colors.negative }]}>
            {error}
          </Text>
        ) : null}
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: !canRecover }}
          disabled={!canRecover}
          onPress={() => void recover()}
          style={({ pressed }) => [
            styles.button,
            {
              backgroundColor: canRecover ? colors.negative : colors.mutedSurface,
              opacity: pressed ? 0.84 : 1,
            },
          ]}>
          <Text style={[styles.buttonText, { color: canRecover ? colors.onNegative : colors.textTertiary }]}>
            {busy ? 'Checking local storage…' : 'Reset local PIN and continue'}
          </Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: {
    ...StyleSheet.absoluteFill,
  },
  content: {
    flexGrow: 1,
    justifyContent: 'center',
    width: '100%',
    maxWidth: 440,
    alignSelf: 'center',
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.xl,
    gap: Spacing.md,
  },
  title: {
    ...Typography.pageTitle,
    textAlign: 'center',
  },
  body: {
    ...Typography.body,
    textAlign: 'center',
  },
  confirmation: {
    gap: Spacing.xs,
  },
  label: {
    ...Typography.caption,
    fontWeight: '600',
  },
  input: {
    minHeight: Dimensions.inputHeight,
    borderWidth: 1,
    borderRadius: BorderRadius.medium,
    paddingHorizontal: Spacing.md,
    ...Typography.body,
  },
  error: {
    ...Typography.caption,
    textAlign: 'center',
  },
  button: {
    minHeight: Dimensions.touchTarget,
    borderRadius: BorderRadius.medium,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.md,
  },
  buttonText: {
    ...Typography.bodyEmphasis,
    textAlign: 'center',
  },
});
