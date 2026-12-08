import { forwardRef, type ComponentRef } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import { BorderRadius, Spacing } from '@/constants/theme';
import { useAppTheme } from '@/hooks/use-app-theme';

type TransactionAmountFieldProps = {
  value: string;
  focused: boolean;
  disabled?: boolean;
  error?: boolean;
  onChangeText: (value: string) => void;
  onFocus: () => void;
  onBlur: () => void;
  onRequestFocus: () => void;
};

export const TransactionAmountField = forwardRef<
  ComponentRef<typeof TextInput>,
  TransactionAmountFieldProps
>(function TransactionAmountField(
  { value, focused, disabled = false, error = false, onChangeText, onFocus, onBlur, onRequestFocus },
  ref,
) {
  const { colors } = useAppTheme();

  return (
    <View
      testID="transaction-amount-container"
      onTouchEnd={onRequestFocus}
      style={[
        styles.container,
        {
          backgroundColor: colors.surface,
          borderColor: error ? colors.negative : focused ? colors.primary : colors.border,
          opacity: disabled ? 0.6 : 1,
        },
      ]}>
      <Text style={[styles.currencyPrefix, { color: colors.textSecondary }]}>₱</Text>
      <TextInput
        ref={ref}
        testID="transaction-amount-input"
        accessibilityLabel="Amount in Philippine pesos"
        accessibilityHint="Enter the amount with up to two decimal places"
        editable={!disabled}
        keyboardType="decimal-pad"
        onBlur={onBlur}
        onChangeText={onChangeText}
        onFocus={onFocus}
        placeholder="0.00"
        placeholderTextColor={colors.textSecondary}
        returnKeyType="done"
        showSoftInputOnFocus
        style={[styles.input, { color: colors.text }]}
        value={value}
      />
    </View>
  );
});

const styles = StyleSheet.create({
  container: {
    minHeight: 72,
    borderWidth: 1,
    borderRadius: BorderRadius.medium,
    paddingHorizontal: Spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  currencyPrefix: {
    fontSize: 26,
    fontWeight: '600',
  },
  input: {
    flex: 1,
    minWidth: 0,
    fontSize: 32,
    lineHeight: 40,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    paddingVertical: Spacing.xs,
  },
});
