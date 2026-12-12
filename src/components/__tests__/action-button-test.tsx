/* eslint-disable @typescript-eslint/no-require-imports -- Register the theme double before loading the component. */
import { fireEvent, render } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

jest.doMock('@/hooks/use-app-theme', () => ({
  useAppTheme: () => ({
    colors: {
      positive: '#15803D',
      onPositive: '#FFFFFF',
      positiveSoft: '#E8F5EE',
      negative: '#B91C1C',
      onNegative: '#FFFFFF',
      negativeSoft: '#FEECEE',
      text: '#131D16',
      accentText: '#14532D',
      onPrimary: '#FFFFFF',
      border: '#DCE3DC',
      surface: '#FFFFFF',
      elevatedSurface: '#FFFFFF',
      surfaceSubtle: '#F0F3EE',
      primary: '#14532D',
    },
  }),
}));

const { ActionButton } = require('@/components/ActionButton') as typeof import('@/components/ActionButton');

describe('equal quick action buttons', () => {
  it('keeps equal minimum heights and supports its full accessibility label', async () => {
    const onPress = jest.fn();
    const view = await render(
      <>
        <ActionButton
          label="Add"
          accessibilityLabel="Add money"
          icon="add"
          stacked
          equalStacked
          tone="positive"
          comingSoon={false}
          onPress={onPress}
        />
        <ActionButton
          label="Subtract"
          accessibilityLabel="Subtract money"
          icon="remove"
          stacked
          equalStacked
          tone="negative"
          comingSoon={false}
          onPress={onPress}
        />
        <ActionButton
          label="Transfer"
          accessibilityLabel="Transfer money between accounts"
          icon="transfer"
          stacked
          equalStacked
          tone="neutral"
          comingSoon={false}
          onPress={onPress}
        />
      </>,
    );
    const labels = ['Add money', 'Subtract money', 'Transfer money between accounts'];
    const buttons = labels.map((label) => view.getByRole('button', { name: label }));
    const dimensions = buttons.map((button) => {
      const style = button.props.style;
      const pressedStyle = typeof style === 'function' ? style({ pressed: false }) : style;
      const flattened = StyleSheet.flatten(pressedStyle);
      return [flattened.height, flattened.minHeight];
    });

    expect(dimensions).toEqual([[undefined, 92], [undefined, 92], [undefined, 92]]);
    await fireEvent.press(buttons[0]);
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});
