import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Dimensions, Spacing, Typography } from '@/constants/theme';
import { useAppTheme } from '@/hooks/use-app-theme';

type SectionHeadingProps = {
  title: string;
  detail?: string;
  actionLabel?: string;
  onActionPress?: () => void;
};

export function SectionHeading({
  title,
  detail,
  actionLabel,
  onActionPress,
}: SectionHeadingProps) {
  const { colors } = useAppTheme();
  const accentColor = colors.accentText;

  return (
    <View style={styles.row}>
      <View style={styles.left}>
        <Text style={[styles.title, { color: colors.text }]}>{title}</Text>
        {detail ? (
          <Text style={[styles.detail, { color: colors.textSecondary }]}>{detail}</Text>
        ) : null}
      </View>
      {actionLabel && onActionPress ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={actionLabel}
          hitSlop={8}
          onPress={onActionPress}
          style={({ pressed }) => [styles.action, { opacity: pressed ? 0.65 : 1 }]}>
          <Text style={[styles.actionLabel, { color: accentColor }]}>{actionLabel}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  left: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  title: {
    ...Typography.sectionTitle,
  },
  detail: {
    ...Typography.caption,
  },
  action: {
    minHeight: Dimensions.touchTarget,
    justifyContent: 'center',
    paddingLeft: Spacing.xs,
  },
  actionLabel: {
    ...Typography.captionEmphasis,
  },
});
