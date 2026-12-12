import { act, render } from '@testing-library/react-native';

import { BrandOpeningAnimation } from '@/components/BrandOpeningAnimation';

jest.mock('react-native-reanimated', () => ({
  ...jest.requireActual('react-native-reanimated/mock'),
  useReducedMotion: jest.fn(() => true),
}));

describe('BrandOpeningAnimation', () => {
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('shows the settled brand without motion and cleans up after the short transition', async () => {
    jest.useFakeTimers();

    const screen = await render(<BrandOpeningAnimation />);
    const renderedTree = () => JSON.stringify(screen.toJSON());
    expect(renderedTree()).toContain('Make every peso count.');

    await act(async () => {
      jest.advanceTimersByTime(REDUCED_MOTION_DURATION_MS - 1);
    });
    expect(renderedTree()).toContain('Make every peso count.');

    await act(async () => {
      jest.advanceTimersByTime(1);
    });
    expect(screen.toJSON()).toBeNull();
  });
});

const REDUCED_MOTION_DURATION_MS = 650;
