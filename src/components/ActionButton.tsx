import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';

import { AppIcon, type AppIconName } from '@/components/AppIcon';
import { BorderRadius, Dimensions, Spacing, Typography } from '@/constants/theme';
import { useAppTheme } from '@/hooks/use-app-theme';

type ActionButtonProps = {
  label: string;
  icon: AppIconName;
  emphasis?: boolean;
  stacked?: boolean;
  onPress?: () => void;
  comingSoon?: boolean;
  disabled?: boolean;
  tone?: 'primary' | 'positive' | 'negative' | 'neutral';
};

export function ActionButton({
  label,
  icon,
  emphasis = false,
  stacked = false,
  onPress,
  comingSoon = onPress === undefined,
  disabled = false,
  tone = 'primary',
}: ActionButtonProps) {
  const { colors } = useAppTheme();
  const accentColor =
    tone === 'positive'
      ? colors.positive
      : tone === 'negative'
        ? colors.negative
        : tone === 'neutral'
          ? colors.textSecondary
          : colors.primary;
  const foreground = emphasis ? '#FFFFFF' : accentColor;
  const background = emphasis ? accentColor : colors.surface;

  function showUnavailableMessage() {
    Alert.alert(
      'Coming soon',
      `${label} is not available yet. No financial information has been changed.`,
    );
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={comingSoon ? `${label}, coming soon` : label}
      accessibilityHint={
        comingSoon ? 'This action is a placeholder and will not change your finances.' : undefined
      }
      accessibilityState={disabled ? { disabled: true } : undefined}
      disabled={disabled}
      onPress={onPress ?? showUnavailableMessage}
      style={({ pressed }) => [
        styles.button,
        stacked && styles.stackedButton,
        {
          backgroundColor: background,
          borderColor: emphasis ? accentColor : tone === 'primary' ? colors.border : accentColor,
          opacity: disabled ? 0.5 : pressed ? 0.78 : 1,
        },
      ]}>
      <View style={[styles.content, stacked && styles.stackedContent]}>
        <AppIcon name={icon} color={foreground} size={18} />
        <Text style={[styles.label, stacked && styles.stackedLabel, { color: foreground }]}>
          {label}
        </Text>
      </View>
      {comingSoon ? (
        <Text style={[styles.comingSoon, stacked && styles.stackedLabel, { color: foreground }]}>
          Soon
        </Text>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: Dimensions.buttonHeight,
    flexGrow: 1,
    flexBasis: 0,
    borderWidth: 1,
    borderRadius: BorderRadius.medium,
    paddingHorizontal: Spacing.sm,
    paddingVertical: Spacing.xs,
    justifyContent: 'center',
    gap: Spacing.xxs,
  },
  stackedButton: {
    minHeight: 88,
    paddingHorizontal: Spacing.xs,
  },
  content: {
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: Spacing.xs,
  },
  stackedContent: {
    flexDirection: 'column',
    gap: Spacing.xxs,
  },
  label: {
    ...Typography.bodyEmphasis,
    fontSize: 13,
  },
  stackedLabel: {
    textAlign: 'center',
    maxWidth: '100%',
  },
  comingSoon: {
    ...Typography.caption,
    textAlign: 'center',
    opacity: 0.8,
  },
});
