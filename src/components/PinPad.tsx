import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { BorderRadius, Dimensions, Spacing, Typography } from '@/constants/theme';
import { useAppTheme } from '@/hooks/use-app-theme';
import { pinPerformanceNow, recordPinDuration } from '@/utils/pin-performance';
import { applyPinInputKey } from '@/utils/pin-input';

type PinPadProps = {
  title: string;
  description: string;
  error?: string | null;
  busy?: boolean;
  busyMessage?: string;
  retryAt?: number | null;
  cancelLabel?: string;
  onCancel?: () => void;
  onComplete: (pin: string) => Promise<boolean | void> | boolean | void;
};

const KEYPAD_ROWS = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['7', '8', '9'],
  ['', '0', 'backspace'],
] as const;

function formatRemainingTime(milliseconds: number): string {
  const totalSeconds = Math.ceil(milliseconds / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return minutes > 0
    ? `${minutes}:${seconds.toString().padStart(2, '0')}`
    : `${seconds} seconds`;
}

export function PinPad({
  title,
  description,
  error,
  busy: externalBusy = false,
  busyMessage,
  retryAt,
  cancelLabel,
  onCancel,
  onComplete,
}: PinPadProps) {
  const { colors } = useAppTheme();
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const isBusy = busy || externalBusy;
  const [submissionError, setSubmissionError] = useState<string | null>(null);
  const pinBuffer = useRef('');
  const submissionInProgress = useRef(false);
  const [now, setNow] = useState<number | null>(null);
  const remainingMilliseconds =
    retryAt == null || now === null ? 0 : Math.max(0, retryAt - now);
  const locked = retryAt != null && (now === null || remainingMilliseconds > 0);

  useEffect(() => {
    if (retryAt == null || !locked) {
      return;
    }
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [retryAt, locked]);

  async function complete(nextPin: string) {
    if (submissionInProgress.current || locked) {
      return;
    }
    const startedAt = pinPerformanceNow();
    submissionInProgress.current = true;
    setBusy(true);
    setSubmissionError(null);
    try {
      await onComplete(nextPin);
    } catch (error) {
      setSubmissionError(
        error instanceof Error ? error.message : 'PIN verification could not be completed.',
      );
    } finally {
      pinBuffer.current = '';
      setPin('');
      submissionInProgress.current = false;
      setBusy(false);
      recordPinDuration('pinpad_submission', startedAt);
    }
  }

  function pressKey(key: (typeof KEYPAD_ROWS)[number][number]) {
    if (!key || isBusy || submissionInProgress.current || locked) {
      return;
    }
    const nextPin = applyPinInputKey(pinBuffer.current, key);
    if (nextPin === pinBuffer.current) {
      return;
    }
    pinBuffer.current = nextPin;
    setPin(nextPin);
    setSubmissionError(null);
    if (nextPin.length === 6) {
      void complete(nextPin);
    }
  }

  return (
    <View style={styles.container}>
      <View style={styles.heading}>
        <Text style={[styles.title, { color: colors.text }]}>{title}</Text>
        <Text style={[styles.description, { color: colors.textSecondary }]}>{description}</Text>
      </View>

      <View
        accessible
        accessibilityLabel={`${pin.length} of 6 PIN digits entered`}
        style={styles.dots}>
        {Array.from({ length: 6 }, (_, index) => (
          <View
            key={index}
            style={[
              styles.dot,
              {
                backgroundColor: index < pin.length ? colors.primary : colors.surface,
                borderColor: index < pin.length ? colors.primary : colors.border,
              },
            ]}
          />
        ))}
      </View>

      {isBusy ? (
        <View accessibilityRole="progressbar" style={styles.processing}>
          <ActivityIndicator color={colors.primary} />
          <Text accessibilityLiveRegion="polite" style={[styles.processingText, { color: colors.textSecondary }]}>
            {busyMessage ?? 'Processing securely…'}
          </Text>
        </View>
      ) : locked ? (
        <Text accessibilityRole="alert" style={[styles.error, { color: colors.negative }]}>
          {now === null
            ? 'Checking PIN retry status…'
            : `Try again in ${formatRemainingTime(remainingMilliseconds)}.`}
        </Text>
      ) : error || submissionError ? (
        <Text accessibilityRole="alert" style={[styles.error, { color: colors.negative }]}>
          {error ?? submissionError}
        </Text>
      ) : null}

      <View style={styles.keypad}>
        {KEYPAD_ROWS.map((row, rowIndex) => (
          <View key={rowIndex} style={styles.keypadRow}>
            {row.map((key, keyIndex) =>
              key === '' ? (
                <View key={`${rowIndex}-${keyIndex}`} style={styles.key} />
              ) : (
                <Pressable
                  key={key}
                  accessibilityRole="button"
                  accessibilityLabel={key === 'backspace' ? 'Delete last PIN digit' : `Digit ${key}`}
                  accessibilityState={{ disabled: isBusy || locked }}
                  disabled={isBusy || locked}
                  onPress={() => pressKey(key)}
                  style={({ pressed }) => [
                    styles.key,
                    {
                      backgroundColor: colors.surface,
                      borderColor: colors.border,
                      opacity: pressed ? 0.7 : isBusy || locked ? 0.5 : 1,
                    },
                  ]}>
                  <Text style={[styles.keyLabel, { color: colors.text }]}>
                    {key === 'backspace' ? '⌫' : key}
                  </Text>
                </Pressable>
              ),
            )}
          </View>
        ))}
      </View>

      {onCancel && cancelLabel ? (
        <Pressable
          accessibilityRole="button"
          onPress={onCancel}
          style={styles.cancel}>
          <Text style={[styles.cancelLabel, { color: colors.primary }]}>{cancelLabel}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
    maxWidth: 400,
    alignSelf: 'center',
    alignItems: 'center',
    gap: Spacing.lg,
    padding: Spacing.lg,
  },
  heading: {
    alignItems: 'center',
    gap: Spacing.xs,
  },
  title: {
    ...Typography.sectionTitle,
    textAlign: 'center',
  },
  description: {
    ...Typography.body,
    textAlign: 'center',
  },
  dots: {
    minHeight: 28,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.sm,
  },
  dot: {
    width: 14,
    height: 14,
    borderWidth: 1,
    borderRadius: BorderRadius.pill,
  },
  error: {
    ...Typography.caption,
    textAlign: 'center',
  },
  processing: {
    minHeight: 24,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.xs,
  },
  processingText: {
    ...Typography.caption,
  },
  keypad: {
    width: '100%',
    gap: Spacing.xs,
  },
  keypadRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: Spacing.xs,
  },
  key: {
    width: '30%',
    minHeight: Dimensions.touchTarget,
    borderWidth: 1,
    borderRadius: BorderRadius.medium,
    alignItems: 'center',
    justifyContent: 'center',
  },
  keyLabel: {
    fontSize: 22,
    fontWeight: '600',
  },
  cancel: {
    minHeight: Dimensions.touchTarget,
    minWidth: Dimensions.touchTarget,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelLabel: {
    ...Typography.bodyEmphasis,
  },
});
