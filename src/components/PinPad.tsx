import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { AppIcon } from '@/components/AppIcon';
import {
  AnimationDuration,
  BorderRadius,
  Dimensions,
  Spacing,
  Typography,
} from '@/constants/theme';
import { useAppTheme } from '@/hooks/use-app-theme';
import { applyPinInputKey } from '@/utils/pin-input';
import { pinPerformanceNow, recordPinDuration } from '@/utils/pin-performance';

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

type KeypadKey = (typeof KEYPAD_ROWS)[number][number];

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
  const reducedMotion = useReducedMotion();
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
  const activeError = error ?? submissionError;
  const accentColor = colors.accentText;
  const dividerColor = colors.divider;
  const dotsTranslateX = useSharedValue(0);
  const previousError = useRef<string | null | undefined>(null);

  useEffect(() => {
    if (retryAt == null || !locked) {
      return;
    }
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [retryAt, locked]);

  useEffect(() => {
    const hadError = Boolean(previousError.current);
    const hasError = Boolean(activeError);
    previousError.current = activeError;

    if (!hasError || hadError || reducedMotion) {
      return;
    }

    dotsTranslateX.set(withSequence(
      withTiming(-8, { duration: 45 }),
      withTiming(8, { duration: 55 }),
      withTiming(-5, { duration: 50 }),
      withTiming(5, { duration: 50 }),
      withTiming(0, { duration: 45 }),
    ));
  }, [activeError, dotsTranslateX, reducedMotion]);

  const dotsRowAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: dotsTranslateX.value }],
  }));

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
    } catch (completeError) {
      setSubmissionError(
        completeError instanceof Error
          ? completeError.message
          : 'PIN verification could not be completed.',
      );
    } finally {
      pinBuffer.current = '';
      setPin('');
      submissionInProgress.current = false;
      setBusy(false);
      recordPinDuration('pinpad_submission', startedAt);
    }
  }

  function pressKey(key: KeypadKey) {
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
        <Text style={[styles.description, { color: colors.textSecondary }]}>
          {description}
        </Text>
      </View>

      <Animated.View
        accessible
        accessibilityLabel={`${pin.length} of 6 PIN digits entered`}
        style={[styles.dots, dotsRowAnimatedStyle]}>
        {Array.from({ length: 6 }, (_, index) => (
          <PinDot
            key={index}
            filled={index < pin.length}
            activeColor={accentColor}
            emptyColor={colors.surface}
            borderColor={index < pin.length ? accentColor : colors.border}
            reducedMotion={reducedMotion}
          />
        ))}
      </Animated.View>

      <View style={styles.statusSlot}>
        {isBusy ? (
          <View accessibilityRole="progressbar" style={styles.processing}>
            <ActivityIndicator color={accentColor} size="small" />
            <Text
              accessibilityLiveRegion="polite"
              style={[styles.processingText, { color: colors.textSecondary }]}>
              {busyMessage ?? 'Processing securely…'}
            </Text>
          </View>
        ) : locked ? (
          <Text accessibilityRole="alert" style={[styles.error, { color: colors.negative }]}>
            {now === null
              ? 'Checking PIN retry status…'
              : `Try again in ${formatRemainingTime(remainingMilliseconds)}.`}
          </Text>
        ) : activeError ? (
          <Text accessibilityRole="alert" style={[styles.error, { color: colors.negative }]}>
            {activeError}
          </Text>
        ) : null}
      </View>

      <View style={styles.keypad}>
        {KEYPAD_ROWS.map((row, rowIndex) => (
          <View key={rowIndex} style={styles.keypadRow}>
            {row.map((key, keyIndex) =>
              key === '' ? (
                <View key={`${rowIndex}-${keyIndex}`} style={styles.keySpacer} />
              ) : (
                <PinKey
                  key={key}
                  keyValue={key}
                  disabled={isBusy || locked}
                  surfaceColor={colors.surface}
                  pressedSurfaceColor={colors.mutedSurface}
                  borderColor={dividerColor}
                  textColor={colors.text}
                  reducedMotion={reducedMotion}
                  onPress={() => pressKey(key)}
                />
              ),
            )}
          </View>
        ))}
      </View>

      {onCancel && cancelLabel ? (
        <Pressable
          accessibilityRole="button"
          hitSlop={8}
          onPress={onCancel}
          style={({ pressed }) => [styles.cancel, { opacity: pressed ? 0.65 : 1 }]}>
          <Text style={[styles.cancelLabel, { color: accentColor }]}>{cancelLabel}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

function PinDot({
  filled,
  activeColor,
  emptyColor,
  borderColor,
  reducedMotion,
}: {
  filled: boolean;
  activeColor: string;
  emptyColor: string;
  borderColor: string;
  reducedMotion: boolean;
}) {
  const scale = useSharedValue(1);
  const wasFilled = useRef(filled);

  useEffect(() => {
    if (filled && !wasFilled.current && !reducedMotion) {
      scale.set(withSequence(
        withTiming(1.22, { duration: 75 }),
        withTiming(1, { duration: 95 }),
      ));
    } else if (!filled) {
      scale.set(1);
    }
    wasFilled.current = filled;
  }, [filled, reducedMotion, scale]);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  return (
    <Animated.View
      style={[
        styles.dot,
        animatedStyle,
        {
          backgroundColor: filled ? activeColor : emptyColor,
          borderColor,
        },
      ]}
    />
  );
}

function PinKey({
  keyValue,
  disabled,
  surfaceColor,
  pressedSurfaceColor,
  borderColor,
  textColor,
  reducedMotion,
  onPress,
}: {
  keyValue: Exclude<KeypadKey, ''>;
  disabled: boolean;
  surfaceColor: string;
  pressedSurfaceColor: string;
  borderColor: string;
  textColor: string;
  reducedMotion: boolean;
  onPress: () => void;
}) {
  const scale = useSharedValue(1);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  function handlePressIn() {
    if (disabled || reducedMotion) {
      return;
    }
    scale.set(withTiming(0.94, { duration: AnimationDuration.quick }));
  }

  function handlePressOut() {
    if (reducedMotion) {
      scale.set(1);
      return;
    }
    scale.set(withTiming(1, { duration: AnimationDuration.quick }));
  }

  const isBackspace = keyValue === 'backspace';

  return (
    <Animated.View style={[styles.keyWrapper, animatedStyle]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={isBackspace ? 'Delete last PIN digit' : `Digit ${keyValue}`}
        accessibilityState={{ disabled }}
        disabled={disabled}
        onPress={onPress}
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
        style={({ pressed }) => [
          styles.key,
          {
            backgroundColor: isBackspace
              ? 'transparent'
              : pressed
                ? pressedSurfaceColor
                : surfaceColor,
            borderColor: isBackspace ? 'transparent' : borderColor,
            opacity: disabled ? 0.45 : isBackspace && pressed ? 0.6 : 1,
          },
        ]}>
        {isBackspace ? (
          <AppIcon name="backspace" color={textColor} size={22} />
        ) : (
          <Text style={[styles.keyLabel, { color: textColor }]}>{keyValue}</Text>
        )}
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
    maxWidth: 360,
    alignSelf: 'center',
    alignItems: 'center',
    gap: Spacing.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
  },
  heading: {
    alignItems: 'center',
    gap: Spacing.xxs,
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
    marginTop: Spacing.xxs,
  },
  dot: {
    width: 14,
    height: 14,
    borderWidth: 1.5,
    borderRadius: BorderRadius.pill,
  },
  statusSlot: {
    minHeight: 34,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: Spacing.xs,
  },
  error: {
    ...Typography.caption,
    textAlign: 'center',
  },
  processing: {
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
    maxWidth: 300,
    gap: Spacing.sm,
  },
  keypadRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: Spacing.sm,
  },
  keyWrapper: {
    flex: 1,
  },
  keySpacer: {
    flex: 1,
    minHeight: 58,
  },
  key: {
    minHeight: 58,
    borderWidth: 1,
    borderRadius: BorderRadius.xl,
    alignItems: 'center',
    justifyContent: 'center',
  },
  keyLabel: {
    fontSize: 23,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  cancel: {
    minHeight: Dimensions.touchTarget,
    minWidth: Dimensions.touchTarget,
    paddingHorizontal: Spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: Spacing.xxs,
  },
  cancelLabel: {
    ...Typography.bodyEmphasis,
  },
});
