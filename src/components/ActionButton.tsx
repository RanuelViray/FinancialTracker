import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { AppIcon, type AppIconName } from '@/components/AppIcon';
import {
  AnimationDuration,
  BorderRadius,
  Dimensions,
  Spacing,
  Typography,
} from '@/constants/theme';
import { useAppTheme } from '@/hooks/use-app-theme';

type ActionButtonProps = {
  label: string;
  icon: AppIconName;
  accessibilityLabel?: string;
  emphasis?: boolean;
  stacked?: boolean;
  equalStacked?: boolean;
  mutedWhenDisabled?: boolean;
  onPress?: () => void;
  comingSoon?: boolean;
  disabled?: boolean;
  tone?: 'primary' | 'positive' | 'negative' | 'neutral';
};

export function ActionButton({
  label,
  icon,
  accessibilityLabel,
  emphasis = false,
  stacked = false,
  equalStacked = false,
  mutedWhenDisabled = false,
  onPress,
  comingSoon = onPress === undefined,
  disabled = false,
  tone = 'primary',
}: ActionButtonProps) {
  const { colors } = useAppTheme();
  const reducedMotion = useReducedMotion();
  const scale = useSharedValue(1);

  const accentForeground =
    tone === 'positive'
      ? colors.positive
      : tone === 'negative'
        ? colors.negative
        : tone === 'neutral'
          ? colors.text
        : colors.accentText;

  const solidBackground =
    tone === 'positive'
      ? colors.positive
      : tone === 'negative'
        ? colors.negative
        : tone === 'neutral'
          ? colors.elevatedSurface
          : colors.primary;

  const solidForeground =
    tone === 'positive'
      ? colors.onPositive
      : tone === 'negative'
        ? colors.onNegative
        : tone === 'neutral'
          ? colors.text
          : colors.onPrimary;

  const softBackground =
    tone === 'positive'
      ? colors.positiveSoft
      : tone === 'negative'
        ? colors.negativeSoft
        : tone === 'neutral'
          ? colors.surfaceSubtle
          : colors.surface;

  const borderColor = emphasis
    ? solidBackground
    : tone === 'positive'
      ? colors.positiveSoft
      : tone === 'negative'
        ? colors.negativeSoft
        : colors.border;

  const foreground = emphasis ? solidForeground : accentForeground;
  const background = emphasis ? solidBackground : softBackground;
  const displayedForeground = disabled && mutedWhenDisabled ? colors.textSecondary : foreground;
  const displayedBackground = disabled && mutedWhenDisabled ? colors.surfaceSubtle : background;
  const displayedBorder = disabled && mutedWhenDisabled ? colors.border : borderColor;

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  function showUnavailableMessage() {
    Alert.alert(
      'Coming soon',
      `${label} is not available yet. No financial information has been changed.`,
    );
  }

  function handlePressIn() {
    if (disabled || reducedMotion) {
      return;
    }
    scale.set(withTiming(0.98, { duration: AnimationDuration.quick }));
  }

  function handlePressOut() {
    if (reducedMotion) {
      scale.set(1);
      return;
    }
    scale.set(withTiming(1, { duration: AnimationDuration.quick }));
  }

  return (
    <Animated.View style={[styles.wrapper, equalStacked && styles.equalStackedWrapper, animatedStyle]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={comingSoon ? `${accessibilityLabel ?? label}, coming soon` : accessibilityLabel ?? label}
        accessibilityHint={
          comingSoon
            ? 'This action is a placeholder and will not change your finances.'
            : undefined
        }
        accessibilityState={disabled ? { disabled: true } : undefined}
        disabled={disabled}
        onPress={onPress ?? showUnavailableMessage}
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
        style={({ pressed }) => [
          styles.button,
          stacked && styles.stackedButton,
          equalStacked && styles.equalStackedButton,
          {
            backgroundColor: displayedBackground,
            borderColor: displayedBorder,
            opacity: disabled ? (mutedWhenDisabled ? 1 : 0.5) : pressed ? 0.84 : 1,
          },
        ]}>
        <View style={[styles.content, stacked && styles.stackedContent, equalStacked && styles.equalStackedContent]}>
          <AppIcon name={icon} color={displayedForeground} size={stacked ? 20 : 18} />
          <Text
            adjustsFontSizeToFit
            minimumFontScale={equalStacked ? 0.85 : 0.72}
            numberOfLines={stacked ? 2 : 1}
            style={[styles.label, stacked && styles.stackedLabel, equalStacked && styles.equalStackedLabel, { color: displayedForeground }]}>
            {label}
          </Text>
        </View>
        {comingSoon ? (
          <Text style={[styles.comingSoon, stacked && styles.stackedLabel, { color: foreground }]}>
            Soon
          </Text>
        ) : null}
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    flexGrow: 1,
    flexBasis: 0,
  },
  equalStackedWrapper: {
    alignItems: 'stretch',
  },
  button: {
    minHeight: Dimensions.buttonHeight,
    borderWidth: 1,
    borderRadius: BorderRadius.medium,
    paddingHorizontal: Spacing.sm,
    paddingVertical: Spacing.xs,
    justifyContent: 'center',
    gap: Spacing.xxs,
  },
  stackedButton: {
    minHeight: 78,
    paddingHorizontal: Spacing.xs,
    paddingVertical: Spacing.sm,
  },
  equalStackedButton: {
    height: 92,
    minHeight: 92,
    alignSelf: 'stretch',
    justifyContent: 'center',
  },
  content: {
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: Spacing.xs,
  },
  stackedContent: {
    flexDirection: 'column',
    gap: 6,
  },
  equalStackedContent: {
    flex: 1,
    width: '100%',
    justifyContent: 'center',
    gap: Spacing.xxs,
  },
  label: {
    ...Typography.bodyEmphasis,
    fontSize: 14,
    lineHeight: 19,
  },
  stackedLabel: {
    fontSize: 13,
    lineHeight: 17,
    textAlign: 'center',
    maxWidth: '100%',
  },
  equalStackedLabel: {
    width: '100%',
    minHeight: 34,
    lineHeight: 17,
    textAlign: 'center',
    textAlignVertical: 'center',
  },
  comingSoon: {
    ...Typography.caption,
    textAlign: 'center',
    opacity: 0.8,
  },
});
