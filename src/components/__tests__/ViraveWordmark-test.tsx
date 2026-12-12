import { render } from '@testing-library/react-native';

import { ViraveWordmark } from '@/components/ViraveWordmark';
import { Colors, Typography } from '@/constants/theme';
import { useAppTheme } from '@/hooks/use-app-theme';

jest.mock('@/hooks/use-app-theme', () => ({
  useAppTheme: jest.fn(),
}));

const mockedUseAppTheme = jest.mocked(useAppTheme);

describe('Virave wordmark', () => {
  it.each([
    ['light', Colors.light, '#10271D', '#14532D'],
    ['dark', Colors.dark, '#F7F8F5', '#A3F34C'],
  ] as const)('uses the approved two-tone palette in %s mode', async (mode, colors, first, second) => {
    mockedUseAppTheme.mockReturnValue({ scheme: mode, colors, typography: Typography });
    const screen = await render(<ViraveWordmark suffix="DEV" />);

    expect(screen.getByLabelText('Virave DEV')).toBeTruthy();
    expect(screen.getByText('Vira').props.style).toMatchObject({ color: first });
    expect(screen.getByText('ve').props.style).toMatchObject({ color: second });
    expect(screen.getByText(' DEV')).toBeTruthy();
  });
});
