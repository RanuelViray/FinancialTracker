import { Pressable, StyleSheet, Text, View } from 'react-native';

import { AppIcon, type AppIconName } from '@/components/AppIcon';
import { BorderRadius, Dimensions, Spacing, Typography } from '@/constants/theme';
import { useAppTheme } from '@/hooks/use-app-theme';

type EmptyStateProps = {
  icon: AppIconName;
  title: string;
  description: string;
  actionLabel?: string;
  onActionPress?: () => void;
};

export function EmptyState({
  icon,
  title,
  description,
  actionLabel,
  onActionPress,
}: EmptyStateProps) {
  const { colors } = useAppTheme();
  const iconColor = colors.accentText;
  const iconBackdrop = colors.primarySoft;
  const containerBackground = colors.surfaceSubtle;
  const dividerColor = colors.divider;

  return (
    <View
      accessibilityRole="summary"
      style={[
        styles.container,
        { borderColor: dividerColor, backgroundColor: containerBackground },
      ]}>
      <View style={[styles.iconWrap, { backgroundColor: iconBackdrop }]}>
        <AppIcon name={icon} color={iconColor} size={22} />
      </View>
      <Text style={[styles.title, { color: colors.text }]}>{title}</Text>
      <Text style={[styles.description, { color: colors.textSecondary }]}>{description}</Text>
      {actionLabel && onActionPress ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={actionLabel}
          onPress={onActionPress}
          style={({ pressed }) => [
            styles.actionButton,
            {
              backgroundColor: colors.primary,
              opacity: pressed ? 0.84 : 1,
            },
          ]}>
          <Text style={[styles.actionLabel, { color: colors.onPrimary }]}>
            {actionLabel}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: BorderRadius.large,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.xl,
    gap: Spacing.xs,
  },
  iconWrap: {
    width: 44,
    height: 44,
    borderRadius: BorderRadius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.xxs,
  },
  title: {
    ...Typography.bodyEmphasis,
    textAlign: 'center',
  },
  description: {
    ...Typography.body,
    textAlign: 'center',
    maxWidth: 300,
  },
  actionButton: {
    marginTop: Spacing.sm,
    minHeight: Dimensions.touchTarget,
    borderRadius: BorderRadius.medium,
    paddingHorizontal: Spacing.lg,
    justifyContent: 'center',
    alignItems: 'center',
  },
  actionLabel: {
    ...Typography.bodyEmphasis,
  },
});
