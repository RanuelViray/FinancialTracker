import { fireEvent, render, waitFor } from '@testing-library/react-native';

import { OrphanedPinRecoveryGate } from '@/components/OrphanedPinRecoveryGate';

jest.mock('@/hooks/use-app-theme', () => ({
  useAppTheme: () => ({
    colors: {
      background: '#ffffff',
      border: '#cccccc',
      mutedSurface: '#eeeeee',
      negative: '#b91c1c',
      onNegative: '#ffffff',
      surface: '#ffffff',
      text: '#111111',
      textSecondary: '#555555',
      textTertiary: '#777777',
    },
  }),
}));

describe('orphaned PIN recovery gate', () => {
  it('requires the explicit RESET confirmation before requesting credential cleanup', async () => {
    const onRecover = jest.fn(async () => undefined);
    const view = await render(<OrphanedPinRecoveryGate onRecover={onRecover} />);

    const resetButton = view.getByRole('button', { name: 'Reset local PIN and continue' });
    expect(resetButton.props.accessibilityState.disabled).toBe(true);
    expect(onRecover).not.toHaveBeenCalled();

    await fireEvent.changeText(view.getByLabelText('Type RESET to clear the saved PIN'), 'reset');
    expect(resetButton.props.accessibilityState.disabled).toBe(false);
    await fireEvent.press(resetButton);

    await waitFor(() => expect(onRecover).toHaveBeenCalledTimes(1));
  });

  it('keeps the gate locked and reports a failed cleanup attempt', async () => {
    const onRecover = jest.fn(async () => {
      throw new Error('Local financial data was found. Verify the PIN to continue.');
    });
    const view = await render(<OrphanedPinRecoveryGate onRecover={onRecover} />);

    await fireEvent.changeText(view.getByLabelText('Type RESET to clear the saved PIN'), 'RESET');
    await fireEvent.press(view.getByRole('button', { name: 'Reset local PIN and continue' }));

    await waitFor(() => {
      expect(view.getByText('Local financial data was found. Verify the PIN to continue.')).toBeTruthy();
    });
  });
});
