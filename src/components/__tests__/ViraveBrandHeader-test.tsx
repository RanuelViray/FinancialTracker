import { render } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { ViraveBrandHeader } from '@/components/ViraveBrandHeader';
import { Colors, Typography } from '@/constants/theme';
import { useAppTheme } from '@/hooks/use-app-theme';

jest.mock('@/hooks/use-app-theme', () => ({
  useAppTheme: jest.fn(),
}));

const mockedUseAppTheme = jest.mocked(useAppTheme);

describe('Virave brand header', () => {
  it.each([
    ['light', Colors.light, '#10271D', '#14532D'],
    ['dark', Colors.dark, '#F7F8F5', '#A3F34C'],
  ] as const)('renders the shared lockup in %s mode', async (mode, colors, wordmarkColor, accentColor) => {
    mockedUseAppTheme.mockReturnValue({ scheme: mode, colors, typography: Typography });
    const screen = await render(<ViraveBrandHeader />);

    expect(screen.getByLabelText('Virave. Make every peso count.')).toBeTruthy();
    const logo = screen.getByLabelText('Virave V-wallet symbol');
    expect(logo.props.source).toEqual({
      testUri: '../../../assets/branding/virave-symbol-transparent.png',
    });
    expect(StyleSheet.flatten(logo.props.style)).toMatchObject({ width: 86, height: 86 });
    expect(screen.getByText('Make every peso count.')).toBeTruthy();
    expect(screen.getByText('Vira').props.style).toMatchObject({ color: wordmarkColor });
    expect(screen.getByText('ve').props.style).toMatchObject({ color: accentColor });
  });
});
