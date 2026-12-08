import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { AppIcon, type AppIconName } from '@/components/AppIcon';
import { Dimensions, Spacing, Typography } from '@/constants/theme';
import { useAppTheme } from '@/hooks/use-app-theme';

type ModalHeaderRightAction = {
  label: string;
  icon?: AppIconName;
  onPress: () => void;
  disabled?: boolean;
  tone?: 'accent' | 'negative' | 'neutral';
};

type ModalHeaderProps = {
  title: string;
  subtitle?: string;
  closeLabel?: string;
  onClose?: () => void;
  closeDisabled?: boolean;
  rightAction?: ModalHeaderRightAction;
};

export function ModalHeader({
  title,
  subtitle,
  closeLabel,
  onClose,
  closeDisabled = false,
  rightAction,
}: ModalHeaderProps) {
  const { colors } = useAppTheme();
  const accentColor = colors.accentText;
  const dividerColor = colors.divider;
  const rightColor =
    rightAction?.tone === 'negative'
      ? colors.negative
      : rightAction?.tone === 'neutral'
        ? colors.textSecondary
        : accentColor;

  function handleClose() {
    if (closeDisabled) {
      return;
    }
    if (onClose) {
      onClose();
    } else {
      router.back();
    }
  }

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: colors.background,
          borderBottomColor: dividerColor,
        },
      ]}>
      <View style={styles.inner}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={closeLabel ?? 'Close'}
          accessibilityState={closeDisabled ? { disabled: true } : undefined}
          disabled={closeDisabled}
          hitSlop={6}
          onPress={handleClose}
          style={({ pressed }) => [
            styles.sideAction,
            styles.leftAction,
            { opacity: closeDisabled ? 0.45 : pressed ? 0.65 : 1 },
          ]}>
          {closeLabel ? (
            <Text style={[styles.actionLabel, { color: accentColor }]} numberOfLines={1}>
              {closeLabel}
            </Text>
          ) : (
            <AppIcon name="close" color={colors.text} size={20} />
          )}
        </Pressable>

        <View style={styles.center}>
          <Text style={[styles.title, { color: colors.text }]} numberOfLines={1}>
            {title}
          </Text>
          {subtitle ? (
            <Text style={[styles.subtitle, { color: colors.textSecondary }]} numberOfLines={1}>
              {subtitle}
            </Text>
          ) : null}
        </View>

        {rightAction ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={rightAction.label}
            accessibilityState={rightAction.disabled ? { disabled: true } : undefined}
            disabled={rightAction.disabled}
            hitSlop={6}
            onPress={rightAction.onPress}
            style={({ pressed }) => [
              styles.sideAction,
              styles.rightAction,
              { opacity: rightAction.disabled ? 0.45 : pressed ? 0.65 : 1 },
            ]}>
            {rightAction.icon ? (
              <AppIcon name={rightAction.icon} color={rightColor} size={18} />
            ) : null}
            <Text style={[styles.actionLabel, { color: rightColor }]} numberOfLines={1}>
              {rightAction.label}
            </Text>
          </Pressable>
        ) : (
          <View style={[styles.sideAction, styles.rightAction]} />
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  inner: {
    width: '100%',
    maxWidth: Dimensions.contentMaxWidth,
    minHeight: Dimensions.headerHeight,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.sm,
    gap: Spacing.xs,
  },
  sideAction: {
    minWidth: Dimensions.touchTarget,
    minHeight: Dimensions.touchTarget,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xxs,
    paddingHorizontal: Spacing.xs,
  },
  leftAction: {
    justifyContent: 'flex-start',
  },
  rightAction: {
    justifyContent: 'flex-end',
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    ...Typography.bodyEmphasis,
    textAlign: 'center',
  },
  subtitle: {
    ...Typography.caption,
    textAlign: 'center',
  },
  actionLabel: {
    ...Typography.bodyEmphasis,
  },
});
