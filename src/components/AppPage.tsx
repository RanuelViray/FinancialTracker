import type { PropsWithChildren } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BorderRadius, Dimensions, Spacing, Typography } from '@/constants/theme';
import { useAppTheme } from '@/hooks/use-app-theme';

type AppPageProps = PropsWithChildren<{
  title: string;
  subtitle?: string;
}>;

export function AppPage({ title, subtitle, children }: AppPageProps) {
  const { colors } = useAppTheme();

  return (
    <SafeAreaView
      edges={['top', 'left', 'right']}
      style={[styles.safeArea, { backgroundColor: colors.background }]}>
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}>
        <View style={styles.pageHeader}>
          <Text style={[styles.title, { color: colors.text }]}>{title}</Text>
          {subtitle ? (
            <Text style={[styles.subtitle, { color: colors.textSecondary }]}>{subtitle}</Text>
          ) : null}
        </View>
        {children}
      </ScrollView>
    </SafeAreaView>
  );
}

export const sharedStyles = StyleSheet.create({
  section: {
    gap: Spacing.md,
  },
  sectionTitle: {
    ...Typography.sectionTitle,
  },
  borderedPanel: {
    borderWidth: 1,
    borderRadius: BorderRadius.medium,
    padding: Spacing.lg,
  },
  label: {
    ...Typography.caption,
  },
  body: {
    ...Typography.body,
  },
});

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  content: {
    width: '100%',
    maxWidth: Dimensions.contentMaxWidth,
    alignSelf: 'center',
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.lg,
    paddingBottom: Spacing.xl,
    gap: Spacing.xl,
  },
  pageHeader: {
    gap: Spacing.xxs,
  },
  title: {
    ...Typography.pageTitle,
  },
  subtitle: {
    ...Typography.body,
  },
});
