import { useEffect, useState } from 'react';
import { StyleSheet, useWindowDimensions } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { ViraveWordmark } from '@/components/ViraveWordmark';
import { Brand } from '@/constants/theme';
import { isDevelopmentVariant } from '@/utils/app-variant';

const OPENING_DURATION_MS = 2800;
const REDUCED_MOTION_DURATION_MS = 650;

let hasPlayedBrandOpening = false;

export function BrandOpeningAnimation() {
  const { width: screenWidth } = useWindowDimensions();
  const reduceMotion = useReducedMotion();
  const [visible, setVisible] = useState(() => !hasPlayedBrandOpening);
  const timeline = useSharedValue(reduceMotion ? 1 : 0);

  const frameWidth = Math.min(144, Math.max(138, screenWidth * 0.42));
  const frameHeight = frameWidth / 1.28;
  const markWidth = frameWidth * 0.873;
  const markHeight = frameHeight * 0.866;
  const markOffsetX = frameWidth * 0.067;
  const markOffsetY = frameHeight * 0.067;
  const strokeWidth = markWidth * 0.046;

  const firstStart = {
    x: markOffsetX + markWidth * 0.05,
    y: markOffsetY + markHeight * 0.13,
  };
  const vertex = {
    x: markOffsetX + markWidth * 0.34,
    y: markOffsetY + markHeight * 0.94,
  };
  const secondEnd = {
    x: markOffsetX + markWidth * 0.95,
    y: markOffsetY + markHeight * 0.23,
  };

  const firstAngle = Math.atan2(vertex.y - firstStart.y, vertex.x - firstStart.x);
  const secondAngle = Math.atan2(secondEnd.y - vertex.y, secondEnd.x - vertex.x);
  const firstLength = Math.hypot(vertex.x - firstStart.x, vertex.y - firstStart.y);
  const secondLength = Math.hypot(secondEnd.x - vertex.x, secondEnd.y - vertex.y);

  useEffect(() => {
    if (!visible) return;
    hasPlayedBrandOpening = true;

    if (reduceMotion) {
      timeline.set(1);
    } else {
      timeline.set(
        withTiming(1, {
          duration: OPENING_DURATION_MS,
          easing: Easing.linear,
          reduceMotion: ReduceMotion.System,
        }),
      );
    }

    const timer = setTimeout(
      () => setVisible(false),
      reduceMotion ? REDUCED_MOTION_DURATION_MS : OPENING_DURATION_MS,
    );

    return () => {
      clearTimeout(timer);
      cancelAnimation(timeline);
    };
  }, [reduceMotion, timeline, visible]);

  const openingStyle = useAnimatedStyle(() => ({
    opacity: reduceMotion ? 1 : 1 - stageProgress(timeline.value, 0.97, 1),
  }));

  const compositionStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: 22 * (1 - stageProgress(timeline.value, 0.66, 0.82)) }],
  }));

  const firstStrokeStyle = useAnimatedStyle(() => {
    const width = firstLength * stageProgress(timeline.value, 0, 0.15);
    return {
      width,
      left: firstStart.x - (width / 2) * (1 - Math.cos(firstAngle)),
      top: firstStart.y - strokeWidth / 2 + (width / 2) * Math.sin(firstAngle),
      opacity: 1 - stageProgress(timeline.value, 0.29, 0.51),
    };
  });

  const secondStrokeStyle = useAnimatedStyle(() => {
    const width = secondLength * stageProgress(timeline.value, 0.14, 0.31);
    return {
      width,
      left: vertex.x - (width / 2) * (1 - Math.cos(secondAngle)),
      top: vertex.y - strokeWidth / 2 + (width / 2) * Math.sin(secondAngle),
      opacity: 1 - stageProgress(timeline.value, 0.29, 0.51),
    };
  });

  const silhouetteStyle = useAnimatedStyle(() => ({
    opacity: stageProgress(timeline.value, 0.30, 0.50),
  }));

  const splashHandoffStyle = useAnimatedStyle(() => ({
    opacity: 1 - stageProgress(timeline.value, 0, 0.10),
  }));

  const officialSymbolStyle = useAnimatedStyle(() => {
    const reveal = stageProgress(timeline.value, 0.48, 0.66);
    return {
      opacity: reveal,
      transform: [
        { translateY: (1 - reveal) * 5 },
        { scale: 0.97 + reveal * 0.03 },
      ],
    };
  });

  const markSettleStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: -12 * stageProgress(timeline.value, 0.63, 0.78) }],
  }));

  const wordmarkRevealStyle = useAnimatedStyle(() => {
    const reveal = stageProgress(timeline.value, 0.66, 0.82);
    return {
      height: 54 * reveal,
      opacity: reveal,
      transform: [{ translateY: (1 - reveal) * 9 }],
    };
  });

  const taglineStyle = useAnimatedStyle(() => {
    const reveal = stageProgress(timeline.value, 0.79, 0.95);
    return {
      opacity: reveal,
      transform: [{ translateY: (1 - reveal) * 7 }],
    };
  });

  if (!visible) return null;

  return (
    <Animated.View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="auto"
      style={[styles.opening, openingStyle]}>
      <Animated.View style={[styles.composition, compositionStyle]}>
        <Animated.View
          style={[
            styles.markFrame,
            { width: frameWidth, height: frameHeight },
            markSettleStyle,
          ]}>
          <Animated.Image
            accessibilityLabel="Virave V-wallet logo"
            resizeMode="contain"
            source={require('../../assets/branding/virave-opening-symbol.png')}
            style={[styles.markImage, splashHandoffStyle]}
          />
          <Animated.View
            style={[
              styles.signatureStroke,
              {
                height: strokeWidth,
                borderRadius: strokeWidth / 2,
                transform: [{ rotate: `${firstAngle}rad` }],
              },
              firstStrokeStyle,
            ]}
          />
          <Animated.View
            style={[
              styles.signatureStroke,
              {
                height: strokeWidth,
                borderRadius: strokeWidth / 2,
                transform: [{ rotate: `${secondAngle}rad` }],
              },
              secondStrokeStyle,
            ]}
          />
          <Animated.Image
            accessibilityLabel="Virave V-wallet logo"
            resizeMode="contain"
            source={require('../../assets/branding/virave-mark-silhouette.png')}
            style={[styles.markImage, silhouetteStyle]}
          />
          <Animated.Image
            accessibilityLabel="Virave V-wallet logo"
            resizeMode="contain"
            source={require('../../assets/branding/virave-opening-symbol.png')}
            style={[styles.markImage, officialSymbolStyle]}
          />
        </Animated.View>

        <Animated.View style={[styles.wordmarkClip, wordmarkRevealStyle]}>
          <ViraveWordmark
            fontSize={44}
            lineHeight={54}
            suffix={isDevelopmentVariant() ? 'DEV' : undefined}
            appearance="dark"
          />
        </Animated.View>

        <Animated.Text testID="brand-opening-tagline" style={[styles.tagline, taglineStyle]}>
          {Brand.tagline}
        </Animated.Text>
      </Animated.View>
    </Animated.View>
  );
}

function stageProgress(value: number, start: number, end: number): number {
  'worklet';
  const progress = Math.min(1, Math.max(0, (value - start) / (end - start)));
  const x1 = 0.22;
  const y1 = 0.61;
  const x2 = 0.36;
  const y2 = 1;
  let parameter = progress;

  for (let iteration = 0; iteration < 4; iteration++) {
    const inverse = 1 - parameter;
    const estimatedX =
      3 * inverse * inverse * parameter * x1 +
      3 * inverse * parameter * parameter * x2 +
      parameter * parameter * parameter;
    const derivativeX =
      3 * inverse * inverse * x1 +
      6 * inverse * parameter * (x2 - x1) +
      3 * parameter * parameter * (1 - x2);
    if (derivativeX > 0.0001) {
      parameter = Math.min(1, Math.max(0, parameter - (estimatedX - progress) / derivativeX));
    }
  }

  const inverse = 1 - parameter;
  return (
    3 * inverse * inverse * parameter * y1 +
    3 * inverse * parameter * parameter * y2 +
    parameter * parameter * parameter
  );
}

const styles = StyleSheet.create({
  opening: {
    ...StyleSheet.absoluteFill,
    zIndex: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Brand.openingBackground,
  },
  composition: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  markFrame: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'visible',
  },
  signatureStroke: {
    position: 'absolute',
    left: 0,
    top: 0,
    height: 6,
    backgroundColor: Brand.limeGreen,
  },
  markImage: {
    position: 'absolute',
    width: '100%',
    height: '100%',
  },
  wordmarkClip: {
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'flex-start',
  },
  tagline: {
    color: Brand.offWhite,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '400',
    letterSpacing: 0.1,
  },
});
