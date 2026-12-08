import { fireEvent, render } from '@testing-library/react-native';

import { TransactionAmountField } from '@/features/transactions/TransactionAmountField';
import { focusTransactionAmount } from '@/features/transactions/focus-transaction-amount';
import {
  canSubmitTransactionForm,
  isValidTransactionAmount,
} from '@/features/transactions/transaction-form-rules';
import { parseMoneyToCentavos } from '@/utils/currency';
import { projectTransactionBalance } from '@/utils/transaction-preview';

jest.mock('@/hooks/use-app-theme', () => ({
  useAppTheme: () => ({
    colors: {
      border: '#DCE3DC',
      negative: '#B91C1C',
      primary: '#14532D',
      surface: '#FFFFFF',
      text: '#131D16',
      textSecondary: '#5A665D',
    },
  }),
}));

describe('transaction amount input', () => {
  it('uses a decimal keyboard and routes the full amount area tap to focus', async () => {
    const onRequestFocus = jest.fn();
    const onFocus = jest.fn();
    const screen = await render(
      <TransactionAmountField
        value=""
        focused={false}
        onChangeText={jest.fn()}
        onFocus={onFocus}
        onBlur={jest.fn()}
        onRequestFocus={onRequestFocus}
      />,
    );

    expect(screen.getByTestId('transaction-amount-input').props.keyboardType).toBe('decimal-pad');
    await fireEvent(screen.getByTestId('transaction-amount-container'), 'touchEnd');
    expect(onRequestFocus).toHaveBeenCalledTimes(1);

    await fireEvent(screen.getByTestId('transaction-amount-input'), 'focus');
    expect(onFocus).toHaveBeenCalledTimes(1);
  });

  it('scrolls the field into view before focusing its native input', () => {
    const steps: string[] = [];
    focusTransactionAmount(
      () => steps.push('scroll'),
      () => steps.push('focus'),
    );
    expect(steps).toEqual(['scroll', 'focus']);
  });

  it('propagates amount changes so the balance projection updates immediately', async () => {
    const onChangeText = jest.fn();
    const screen = await render(
      <TransactionAmountField
        value=""
        focused
        onChangeText={onChangeText}
        onFocus={jest.fn()}
        onBlur={jest.fn()}
        onRequestFocus={jest.fn()}
      />,
    );

    await fireEvent.changeText(screen.getByTestId('transaction-amount-input'), '15.25');
    const enteredAmount = parseMoneyToCentavos(onChangeText.mock.calls[0][0]);
    expect(enteredAmount).toBe(1_525);
    expect(
      projectTransactionBalance(
        10_000,
        'account-1',
        {
          type: 'ADD',
          accountId: 'account-1',
          relatedAccountId: null,
          amountCentavos: enteredAmount,
          occurredAt: new Date('2026-01-10T12:00:00.000Z'),
          category: null,
          note: null,
        },
      ),
    ).toBe(11_525);
  });

  it('rejects zero and malformed amounts while accepting valid centavo precision', () => {
    expect(isValidTransactionAmount('12.34')).toBe(true);
    expect(isValidTransactionAmount('0')).toBe(false);
    expect(isValidTransactionAmount('-1')).toBe(false);
    expect(isValidTransactionAmount('12.345')).toBe(false);
    expect(isValidTransactionAmount('90071992547409.92')).toBe(false);
  });

  it('enables Save only when amount and required accounts are valid', () => {
    const base = {
      operation: 'ADD' as const,
      amount: '12.34',
      sourceAccountId: 'account-1',
      destinationAccountId: '',
      saving: false,
    };

    expect(canSubmitTransactionForm(base)).toBe(true);
    expect(canSubmitTransactionForm({ ...base, amount: '' })).toBe(false);
    expect(canSubmitTransactionForm({ ...base, sourceAccountId: '' })).toBe(false);
    expect(canSubmitTransactionForm({ ...base, saving: true })).toBe(false);
    expect(
      canSubmitTransactionForm({
        ...base,
        operation: 'TRANSFER',
        destinationAccountId: '',
      }),
    ).toBe(false);
    expect(
      canSubmitTransactionForm({
        ...base,
        operation: 'TRANSFER',
        destinationAccountId: 'account-2',
      }),
    ).toBe(true);
    expect(
      canSubmitTransactionForm({
        ...base,
        operation: 'TRANSFER',
        destinationAccountId: 'account-1',
      }),
    ).toBe(false);
  });
});
