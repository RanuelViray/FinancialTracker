import { Tabs } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppIcon } from '@/components/AppIcon';
import { Dimensions } from '@/constants/theme';
import { useAppTheme } from '@/hooks/use-app-theme';

export default function TabLayout() {
  const { colors, scheme, typography } = useAppTheme();
  const insets = useSafeAreaInsets();
  const activeColor = colors.accentText;
  const dividerColor = colors.divider;

  return (
    <>
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      <Tabs
        screenOptions={{
          headerShown: false,
          tabBarActiveTintColor: activeColor,
          tabBarInactiveTintColor: colors.textSecondary,
          tabBarHideOnKeyboard: true,
          tabBarStyle: {
            backgroundColor: colors.surface,
            borderTopColor: dividerColor,
            height: 58 + insets.bottom,
            paddingTop: 6,
            paddingBottom: Math.max(8, insets.bottom),
          },
          tabBarLabelStyle: {
            fontSize: typography.caption.fontSize,
            fontWeight: '600',
          },
        }}>
        <Tabs.Screen
          name="index"
          options={{
            title: 'Home',
            tabBarAccessibilityLabel: 'Home tab',
            tabBarIcon: ({ color }) => (
              <AppIcon name="home" color={color} size={Dimensions.tabBarIcon} />
            ),
          }}
        />
        <Tabs.Screen
          name="accounts"
          options={{
            title: 'Accounts',
            tabBarAccessibilityLabel: 'Accounts tab',
            tabBarIcon: ({ color }) => (
              <AppIcon name="accounts" color={color} size={Dimensions.tabBarIcon} />
            ),
          }}
        />
        <Tabs.Screen
          name="history"
          options={{
            title: 'History',
            tabBarAccessibilityLabel: 'History tab',
            tabBarIcon: ({ color }) => (
              <AppIcon name="history" color={color} size={Dimensions.tabBarIcon} />
            ),
          }}
        />
        <Tabs.Screen
          name="settings"
          options={{
            title: 'Settings',
            tabBarAccessibilityLabel: 'Settings tab',
            tabBarIcon: ({ color }) => (
              <AppIcon name="settings" color={color} size={Dimensions.tabBarIcon} />
            ),
          }}
        />
      </Tabs>
    </>
  );
}
