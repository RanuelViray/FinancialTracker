import { getPageHorizontalPadding } from '@/components/AppPage';

describe('AppPage responsive content padding', () => {
  it.each([
    [320, 16],
    [360, 16],
    [393, 24],
    [412, 24],
    [480, 24],
  ])('keeps readable horizontal gutters at %i dp', (width, expectedPadding) => {
    expect(getPageHorizontalPadding(width)).toBe(expectedPadding);
  });
});
