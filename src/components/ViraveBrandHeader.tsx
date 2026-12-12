import { Image, StyleSheet, Text, View } from 'react-native';

import { Brand } from '@/constants/theme';
import { useAppTheme } from '@/hooks/use-app-theme';
import { ViraveWordmark } from '@/components/ViraveWordmark';
import { isDevelopmentVariant } from '@/utils/app-variant';

/** Shared compact brand lockup for the four primary tab screens. */
export function ViraveBrandHeader() {
  const { colors } = useAppTheme();

  return (
    <View
      accessibilityRole="image"
      accessibilityLabel={`Virave. ${Brand.tagline}`}
      style={styles.header}>
      <View style={styles.symbolFrame}>
        <Image
          accessibilityIgnoresInvertColors
          accessibilityLabel="Virave V-wallet symbol"
          resizeMode="contain"
          source={require('../../assets/branding/virave-symbol-transparent.png')}
          style={styles.symbol}
        />
      </View>
      <View style={styles.copy}>
        <ViraveWordmark suffix={isDevelopmentVariant() ? 'DEV' : undefined} />
        <View accessible accessibilityLabel={Brand.tagline}>
          <ViraveTagline color={colors.textSecondary} />
        </View>
      </View>
    </View>
  );
}

function ViraveTagline({ color }: { color: string }) {
  return <Text style={[styles.tagline, { color }]}>{Brand.tagline}</Text>;
}

const styles = StyleSheet.create({
  header: {
    width: '100%',
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  symbolFrame: {
    width: 40,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'visible',
  },
  symbol: {
    position: 'absolute',
    width: 86,
    height: 86,
  },
  copy: {
    flex: 1,
    minWidth: 0,
    justifyContent: 'center',
  },
  tagline: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '400',
  },
});
