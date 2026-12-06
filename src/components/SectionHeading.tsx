import { StyleSheet, Text, View } from 'react-native';

import { Spacing, Typography } from '@/constants/theme';
import { useAppTheme } from '@/hooks/use-app-theme';

type SectionHeadingProps = {
  title: string;
  detail?: string;
};

export function SectionHeading({ title, detail }: SectionHeadingProps) {
  const { colors } = useAppTheme();

  return (
    <View style={styles.row}>
      <Text style={[styles.title, { color: colors.text }]}>{title}</Text>
      {detail ? (
        <Text style={[styles.detail, { color: colors.textSecondary }]}>{detail}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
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
});
