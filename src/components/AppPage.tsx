import type { ComponentRef, PropsWithChildren, ReactElement, ReactNode, RefObject } from 'react';
import {
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type RefreshControlProps,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BorderRadius, Dimensions, Spacing, Typography } from '@/constants/theme';
import { useAppTheme } from '@/hooks/use-app-theme';

type AppPageProps = PropsWithChildren<{
  title?: string;
  subtitle?: string;
  headerAction?: ReactNode;
  topBar?: ReactNode;
  refreshControl?: ReactElement<RefreshControlProps>;
  scrollRef?: RefObject<ComponentRef<typeof ScrollView> | null>;
}>;

export function AppPage({
  title,
  subtitle,
  headerAction,
  topBar,
  refreshControl,
  scrollRef,
  children,
}: AppPageProps) {
  const { colors } = useAppTheme();
  const { width } = useWindowDimensions();
  const horizontalPadding = getPageHorizontalPadding(width);

  return (
    <SafeAreaView
      edges={['top', 'left', 'right']}
      style={[styles.safeArea, { backgroundColor: colors.background }]}>
      {topBar}
      <ScrollView
        ref={scrollRef}
        contentContainerStyle={[
          styles.content,
          {
            paddingHorizontal: horizontalPadding,
            paddingTop: topBar ? Spacing.md : Spacing.lg,
          },
        ]}
        keyboardShouldPersistTaps="always"
        keyboardDismissMode={getAppPageKeyboardDismissMode(Platform.OS)}
        refreshControl={refreshControl}
        showsVerticalScrollIndicator={false}>
        {title ? (
          <View style={styles.pageHeaderRow}>
            <View style={styles.pageHeaderCopy}>
              <Text style={[styles.title, { color: colors.text }]}>{title}</Text>
              {subtitle ? (
                <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
                  {subtitle}
                </Text>
              ) : null}
            </View>
            {headerAction ? <View style={styles.headerAction}>{headerAction}</View> : null}
          </View>
        ) : null}
        {children}
      </ScrollView>
    </SafeAreaView>
  );
}

export function getPageHorizontalPadding(width: number): number {
  return width < 380 ? Spacing.md : Spacing.lg;
}

export function getAppPageKeyboardDismissMode(
  platform: typeof Platform.OS,
): 'interactive' | 'none' {
  return platform === 'ios' ? 'interactive' : 'none';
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
    paddingBottom: Spacing.xl,
    gap: Spacing.lg,
  },
  pageHeaderRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: Spacing.md,
  },
  pageHeaderCopy: {
    flex: 1,
    gap: Spacing.xxs,
  },
  headerAction: {
    paddingTop: 2,
  },
  title: {
    ...Typography.pageTitle,
  },
  subtitle: {
    ...Typography.body,
  },
});
