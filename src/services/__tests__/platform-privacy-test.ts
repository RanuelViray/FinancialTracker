import * as ScreenCapture from 'expo-screen-capture';

import { applyBackgroundPrivacyProtection } from '@/services/platform-privacy';

describe('platform background privacy adapter', () => {
  afterEach(() => jest.restoreAllMocks());

  it('enables the iOS native app-switcher privacy overlay when background privacy is enabled', async () => {
    const enable = jest.spyOn(ScreenCapture, 'enableAppSwitcherProtectionAsync').mockResolvedValue();

    await applyBackgroundPrivacyProtection(true, 'ios');

    expect(enable).toHaveBeenCalledWith(0.85);
  });

  it('disables the iOS native overlay when background privacy is disabled', async () => {
    const disable = jest.spyOn(ScreenCapture, 'disableAppSwitcherProtectionAsync').mockResolvedValue();

    await applyBackgroundPrivacyProtection(false, 'ios');

    expect(disable).toHaveBeenCalledTimes(1);
  });

  it('does not call the iOS-only API on Android or web', async () => {
    const enable = jest.spyOn(ScreenCapture, 'enableAppSwitcherProtectionAsync').mockResolvedValue();
    const disable = jest.spyOn(ScreenCapture, 'disableAppSwitcherProtectionAsync').mockResolvedValue();

    await applyBackgroundPrivacyProtection(true, 'android');
    await applyBackgroundPrivacyProtection(false, 'web');

    expect(enable).not.toHaveBeenCalled();
    expect(disable).not.toHaveBeenCalled();
  });
});
