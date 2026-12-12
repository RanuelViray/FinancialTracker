import * as ScreenCapture from 'expo-screen-capture';
import { Platform } from 'react-native';

/** Apply iOS's native interruption and app-switcher blur for the existing background-privacy setting. */
export async function applyBackgroundPrivacyProtection(
  enabled: boolean,
  platform: string = Platform.OS,
): Promise<void> {
  if (platform !== 'ios') {
    return;
  }

  if (enabled) {
    await ScreenCapture.enableAppSwitcherProtectionAsync(0.85);
  } else {
    await ScreenCapture.disableAppSwitcherProtectionAsync();
  }
}
