import { SymbolView } from 'expo-symbols';
import { Tabs } from 'expo-router';
import { StatusBar } from 'expo-status-bar';

import { useAppTheme } from '@/hooks/use-app-theme';

export default function TabLayout() {
  const { colors, scheme, typography } = useAppTheme();

  return (
    <>
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      <Tabs
        screenOptions={{
          headerShown: false,
          tabBarActiveTintColor: colors.primary,
          tabBarInactiveTintColor: colors.textSecondary,
          tabBarStyle: {
            backgroundColor: colors.surface,
            borderTopColor: colors.border,
          },
          tabBarLabelStyle: {
            fontSize: typography.caption.fontSize,
            fontWeight: '500',
          },
        }}>
        <Tabs.Screen
          name="index"
          options={{
            title: 'Home',
            tabBarAccessibilityLabel: 'Home tab',
            tabBarIcon: ({ color }) => (
              <SymbolView
                name={{ ios: 'house.fill', android: 'home', web: 'home' }}
                tintColor={color}
                size={22}
              />
            ),
          }}
        />
        <Tabs.Screen
          name="accounts"
          options={{
            title: 'Accounts',
            tabBarAccessibilityLabel: 'Accounts tab',
            tabBarIcon: ({ color }) => (
              <SymbolView
                name={{
                  ios: 'building.columns',
                  android: 'account_balance_wallet',
                  web: 'account_balance_wallet',
                }}
                tintColor={color}
                size={22}
              />
            ),
          }}
        />
        <Tabs.Screen
          name="history"
          options={{
            title: 'History',
            tabBarAccessibilityLabel: 'History tab',
            tabBarIcon: ({ color }) => (
              <SymbolView
                name={{
                  ios: 'clock.arrow.circlepath',
                  android: 'receipt_long',
                  web: 'receipt_long',
                }}
                tintColor={color}
                size={22}
              />
            ),
          }}
        />
        <Tabs.Screen
          name="settings"
          options={{
            title: 'Settings',
            tabBarAccessibilityLabel: 'Settings tab',
            tabBarIcon: ({ color }) => (
              <SymbolView
                name={{ ios: 'gearshape', android: 'settings', web: 'settings' }}
                tintColor={color}
                size={22}
              />
            ),
          }}
        />
      </Tabs>
    </>
  );
}
