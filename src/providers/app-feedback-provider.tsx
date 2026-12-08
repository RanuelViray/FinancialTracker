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
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  FadeInUp,
  FadeOutDown,
  ReduceMotion,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppIcon } from '@/components/AppIcon';
import { AnimationDuration, BorderRadius, Dimensions, Spacing, Typography } from '@/constants/theme';
import { useAppTheme } from '@/hooks/use-app-theme';

const SUCCESS_DURATION_MS = 3_500;

type AppFeedbackContextValue = {
  showSuccess: (message: string) => void;
};

type SuccessMessage = {
  id: number;
  text: string;
};

const AppFeedbackContext = createContext<AppFeedbackContextValue | null>(null);

export function AppFeedbackProvider({ children }: PropsWithChildren) {
  const [message, setMessage] = useState<SuccessMessage | null>(null);
  const messageId = useRef(0);
  const timeout = useRef<ReturnType<typeof setTimeout> | null>(null);

  const dismiss = useCallback(() => {
    if (timeout.current !== null) {
      clearTimeout(timeout.current);
      timeout.current = null;
    }
    setMessage(null);
  }, []);

  const showSuccess = useCallback((text: string) => {
    if (timeout.current !== null) {
      clearTimeout(timeout.current);
    }
    messageId.current += 1;
    setMessage({ id: messageId.current, text });
    timeout.current = setTimeout(() => {
      timeout.current = null;
      setMessage(null);
    }, SUCCESS_DURATION_MS);
  }, []);
  const value = useMemo(() => ({ showSuccess }), [showSuccess]);

  useEffect(
    () => () => {
      if (timeout.current !== null) {
        clearTimeout(timeout.current);
      }
    },
    [],
  );

  return (
    <AppFeedbackContext.Provider value={value}>
      {children}
      {message ? <SuccessToast key={message.id} message={message.text} onDismiss={dismiss} /> : null}
    </AppFeedbackContext.Provider>
  );
}

export function useAppFeedback(): AppFeedbackContextValue {
  const value = useContext(AppFeedbackContext);
  if (!value) {
    throw new Error('useAppFeedback must be used within AppFeedbackProvider.');
  }
  return value;
}

function SuccessToast({ message, onDismiss }: { message: string; onDismiss: () => void }) {
  const { colors } = useAppTheme();
  const insets = useSafeAreaInsets();

  return (
    <Animated.View
      accessibilityLiveRegion="polite"
      entering={FadeInUp.duration(AnimationDuration.standard).reduceMotion(ReduceMotion.System)}
      exiting={FadeOutDown.duration(AnimationDuration.standard).reduceMotion(ReduceMotion.System)}
      pointerEvents="box-none"
      style={[styles.position, { bottom: Math.max(insets.bottom, Spacing.sm) + 68 }]}
    >
      <View
        accessibilityRole="summary"
        style={[styles.toast, { backgroundColor: colors.positiveSoft, borderColor: colors.positive }]}
      >
        <AppIcon name="check" color={colors.positive} size={20} />
        <Text style={[styles.message, { color: colors.text }]}>{message}</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Dismiss notification"
          onPress={onDismiss}
          style={({ pressed }) => [styles.dismiss, { opacity: pressed ? 0.65 : 1 }]}
        >
          <AppIcon name="close" color={colors.textSecondary} size={18} />
        </Pressable>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  position: {
    position: 'absolute',
    left: Spacing.md,
    right: Spacing.md,
    zIndex: 20,
    elevation: 12,
  },
  toast: {
    minHeight: Dimensions.touchTarget,
    borderWidth: 1,
    borderRadius: BorderRadius.medium,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingLeft: Spacing.md,
    paddingRight: Spacing.xs,
    paddingVertical: Spacing.xs,
  },
  message: {
    ...Typography.bodyEmphasis,
    flex: 1,
  },
  dismiss: {
    width: Dimensions.touchTarget,
    height: Dimensions.touchTarget,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
