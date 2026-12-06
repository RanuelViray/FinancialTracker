import { fireEvent, render, waitFor } from '@testing-library/react-native';

import { PinPad } from '@/components/PinPad';

jest.mock('@/hooks/use-app-theme', () => ({
  useAppTheme: () => ({
    colors: {
      border: '#E5E7EB',
      negative: '#DC2626',
      primary: '#14532D',
      surface: '#FFFFFF',
      text: '#111827',
      textSecondary: '#6B7280',
    },
  }),
}));

describe('<PinPad />', () => {
  it('submits exactly once on the sixth digit and shows processing feedback', async () => {
    let finishSubmission!: (value: boolean) => void;
    const onComplete = jest.fn(
      () =>
        new Promise<boolean>((resolve) => {
          finishSubmission = resolve;
        }),
    );
    const screen = await render(
      <PinPad
        title="Confirm PIN"
        description="Enter the same six digits again."
        busyMessage="Saving securely…"
        onComplete={onComplete}
      />,
    );

    for (const digit of '123456') {
      await fireEvent.press(screen.getByLabelText(`Digit ${digit}`));
    }

    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(onComplete).toHaveBeenCalledWith('123456');
    expect(screen.getByText('Saving securely…')).toBeTruthy();
    expect(screen.getByLabelText('Digit 1').props.accessibilityState.disabled).toBe(true);

    finishSubmission(true);
    await waitFor(() => {
      expect(screen.queryByRole('progressbar')).toBeNull();
      expect(screen.getByLabelText('Digit 1').props.accessibilityState.disabled).toBe(false);
    });
  });

  it('shows rejected operations and makes the keypad usable for another attempt', async () => {
    let rejectSubmission!: (reason: Error) => void;
    const onComplete = jest.fn(
      () =>
        new Promise<boolean>((_, reject) => {
          rejectSubmission = reject;
        }),
    );
    const screen = await render(
      <PinPad title="Enter PIN" description="Enter six digits." onComplete={onComplete} />,
    );

    for (const digit of '123456') {
      await fireEvent.press(screen.getByLabelText(`Digit ${digit}`));
    }
    expect(screen.getByText('Processing securely…')).toBeTruthy();

    rejectSubmission(new Error('Secure storage failed.'));
    await waitFor(() => {
      expect(screen.getByText('Secure storage failed.')).toBeTruthy();
      expect(screen.getByLabelText('Digit 1').props.accessibilityState.disabled).toBe(false);
    });

    await fireEvent.press(screen.getByLabelText('Digit 1'));
    expect(screen.getByLabelText('1 of 6 PIN digits entered')).toBeTruthy();
  });
});
