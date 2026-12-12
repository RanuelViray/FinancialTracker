import { StyleSheet, Text } from 'react-native';

import { Brand } from '@/constants/theme';
import { useAppTheme } from '@/hooks/use-app-theme';

type ViraveWordmarkProps = {
  fontSize?: number;
  lineHeight?: number;
  suffix?: string;
  appearance?: 'light' | 'dark';
};

export function ViraveWordmark({
  fontSize = 26,
  lineHeight = 30,
  suffix,
  appearance,
}: ViraveWordmarkProps) {
  const { scheme } = useAppTheme();
  const dark = (appearance ?? scheme) === 'dark';
  const firstColor = dark ? Brand.offWhite : Brand.deepForest;
  const secondColor = dark ? Brand.limeGreen : Brand.forestGreen;

  return (
    <Text
      accessibilityLabel={`Virave${suffix ? ` ${suffix.trim()}` : ''}`}
      style={[styles.wordmark, { fontSize, lineHeight }]}
      numberOfLines={1}>
      <Text style={{ color: firstColor }}>Vira</Text>
      <Text style={{ color: secondColor }}>ve</Text>
      {suffix ? (
        <Text
          style={[
            styles.suffix,
            {
              color: dark ? Brand.offWhite : Brand.deepForest,
              fontSize: fontSize * 0.62,
              lineHeight: lineHeight * 0.75,
            },
          ]}>
          {` ${suffix.trim()}`}
        </Text>
      ) : null}
    </Text>
  );
}

const styles = StyleSheet.create({
  wordmark: {
    fontWeight: '800',
    letterSpacing: -0.6,
    includeFontPadding: false,
  },
  suffix: {
    marginLeft: 6,
    fontWeight: '700',
    letterSpacing: 0,
  },
});
