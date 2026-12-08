/* eslint-disable @typescript-eslint/no-require-imports -- Register the theme and safe-area test doubles before importing the provider. */
import { act, fireEvent, render } from '@testing-library/react-native';
import { Pressable, Text } from 'react-native';

jest.doMock('@/hooks/use-app-theme', () => ({
  useAppTheme: () => ({
    colors: {
      positive: '#15803D',
      positiveSoft: '#E8F5EE',
      text: '#111827',
      textSecondary: '#6B7280',
    },
  }),
}));

jest.doMock('react-native-safe-area-context', () => ({
  ...jest.requireActual('react-native-safe-area-context'),
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

jest.doMock('@/components/AppIcon', () => ({
  AppIcon: () => null,
}));

const { AppFeedbackProvider, useAppFeedback } =
  require('@/providers/app-feedback-provider') as typeof import('@/providers/app-feedback-provider');

function TriggerSuccess() {
  const { showSuccess } = useAppFeedback();
  return (
    <Pressable onPress={() => showSuccess('Transaction saved.')}>
      <Text>Save transaction</Text>
    </Pressable>
  );
}

describe('application success feedback', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.clearAllTimers();
    jest.useRealTimers();
  });

  it('shows one accessible success message and dismisses it automatically', async () => {
    const view = await render(
      <AppFeedbackProvider>
        <TriggerSuccess />
      </AppFeedbackProvider>,
    );

    await fireEvent.press(view.getByText('Save transaction'));
    expect(view.getByText('Transaction saved.')).toBeTruthy();
    expect(view.getByRole('button', { name: 'Dismiss notification' })).toBeTruthy();

    await act(async () => {
      jest.advanceTimersByTime(4_000);
      await Promise.resolve();
    });
    expect(view.queryByText('Transaction saved.')).toBeNull();
    await view.unmount();
  });

  it('allows a user to dismiss success feedback immediately', async () => {
    const view = await render(
      <AppFeedbackProvider>
        <TriggerSuccess />
      </AppFeedbackProvider>,
    );

    await fireEvent.press(view.getByText('Save transaction'));
    await fireEvent.press(view.getByRole('button', { name: 'Dismiss notification' }));
    await act(async () => {
      jest.advanceTimersByTime(250);
      await Promise.resolve();
    });
    expect(view.queryByText('Transaction saved.')).toBeNull();
    await view.unmount();
  });
});
