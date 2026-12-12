import {
  getAppPageKeyboardDismissMode,
  getPageHorizontalPadding,
} from '@/components/AppPage';

describe('AppPage responsive content padding', () => {
  it.each([
    [320, 16],
    [375, 16],
    [390, 24],
    [393, 24],
    [402, 24],
    [430, 24],
    [440, 24],
    [480, 24],
  ])('keeps readable horizontal gutters at %i dp', (width, expectedPadding) => {
    expect(getPageHorizontalPadding(width)).toBe(expectedPadding);
  });

  it('uses interactive keyboard dismissal only on iOS', () => {
    expect(getAppPageKeyboardDismissMode('ios')).toBe('interactive');
    expect(getAppPageKeyboardDismissMode('android')).toBe('none');
  });
});
