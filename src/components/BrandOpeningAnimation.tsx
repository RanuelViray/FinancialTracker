import { useEffect, useState } from 'react';
import { Image, StyleSheet } from 'react-native';
import Animated, {
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { Brand, Spacing, Typography } from '@/constants/theme';

let hasShownBrandOpening = false;

export function BrandOpeningAnimation() {
  const [visible, setVisible] = useState(() => !hasShownBrandOpening);
  const progress = useSharedValue(0);
  const wordmarkProgress = useSharedValue(0);
  const taglineProgress = useSharedValue(0);

  useEffect(() => {
    if (!visible) return;
    hasShownBrandOpening = true;
    progress.value = withSequence(
      withTiming(1, { duration: 220, reduceMotion: ReduceMotion.System }),
      withTiming(0, { duration: 560, reduceMotion: ReduceMotion.System }),
    );
    wordmarkProgress.value = withDelay(
      100,
      withTiming(1, { duration: 180, reduceMotion: ReduceMotion.System }),
    );
    taglineProgress.value = withDelay(
      220,
      withTiming(1, { duration: 180, reduceMotion: ReduceMotion.System }),
    );
    const timer = setTimeout(() => setVisible(false), 800);
    return () => clearTimeout(timer);
  }, [progress, taglineProgress, visible, wordmarkProgress]);

  const openingStyle = useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [{ scale: 0.94 + progress.value * 0.06 }],
  }));
  const wordmarkStyle = useAnimatedStyle(() => ({ opacity: wordmarkProgress.value }));
  const taglineStyle = useAnimatedStyle(() => ({ opacity: taglineProgress.value }));

  if (!visible) return null;

  return (
    <Animated.View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      style={[styles.opening, openingStyle]}>
      <Image
        accessibilityLabel="Ranpon wallet and savings growth logo"
        resizeMode="contain"
        source={require('../../assets/branding/ranpon-splash-symbol.png')}
        style={styles.symbol}
      />
      <Animated.Text style={[styles.wordmark, wordmarkStyle]}>{Brand.name}</Animated.Text>
      <Animated.Text style={[styles.tagline, taglineStyle]}>{Brand.tagline}</Animated.Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  opening: {
    ...StyleSheet.absoluteFill,
    zIndex: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Brand.deepForest,
    gap: Spacing.xs,
  },
  symbol: {
    width: 124,
    height: 124,
  },
  wordmark: {
    color: Brand.offWhite,
    fontSize: 30,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
  tagline: {
    color: Brand.offWhite,
    ...Typography.body,
  },
});
