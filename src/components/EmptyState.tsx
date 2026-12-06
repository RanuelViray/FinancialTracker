import { StyleSheet, Text, View } from 'react-native';

import { AppIcon, type AppIconName } from '@/components/AppIcon';
import { BorderRadius, Spacing, Typography } from '@/constants/theme';
import { useAppTheme } from '@/hooks/use-app-theme';

type EmptyStateProps = {
  icon: AppIconName;
  title: string;
  description: string;
};

export function EmptyState({ icon, title, description }: EmptyStateProps) {
  const { colors } = useAppTheme();

  return (
    <View
      accessibilityRole="summary"
      style={[styles.container, { borderColor: colors.border, backgroundColor: colors.surface }]}>
      <View style={[styles.iconWrap, { backgroundColor: colors.mutedSurface }]}>
        <AppIcon name={icon} color={colors.primary} size={23} />
      </View>
      <Text style={[styles.title, { color: colors.text }]}>{title}</Text>
      <Text style={[styles.description, { color: colors.textSecondary }]}>{description}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    borderWidth: 1,
    borderStyle: 'dashed',
    borderRadius: BorderRadius.medium,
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
    marginBottom: Spacing.xs,
  },
  title: {
    ...Typography.bodyEmphasis,
    textAlign: 'center',
  },
  description: {
    ...Typography.body,
    textAlign: 'center',
    maxWidth: 280,
  },
});
