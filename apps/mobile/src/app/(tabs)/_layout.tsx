import { Tabs } from 'expo-router';
import { Platform } from 'react-native';
import { Icon, type IconName } from '@/components/icon';
import { useI18n } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { useColors } from '@/lib/theme';

/** Tab bar from 08-components/02-mobile-tabbar; managers also get approvals. */
export default function TabsLayout() {
  const { t } = useI18n();
  const { hasRole, user } = useSession();
  const c = useColors();
  const approver = hasRole('owner', 'hr', 'manager');
  const employee = !!user?.employeeId;
  const icon = (name: IconName) => ({ color }: { color: unknown }) => <Icon name={name} color={typeof color === 'string' ? color : c.muted} />;
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        // Screens shift slightly when switching tabs.
        animation: 'shift',
        tabBarActiveTintColor: c.accent,
        tabBarInactiveTintColor: c.muted,
        // The web build has a fixed 48px bar that squeezes the label under the icon.
        tabBarStyle: { backgroundColor: c.card, borderTopColor: c.line, ...(Platform.OS === 'web' ? { height: 62 } : {}) },
        // Arabic glyphs need a taller line than the default or the labels get clipped.
        tabBarLabelStyle: { fontSize: 11, lineHeight: 16, fontWeight: '600' },
      }}
    >
      <Tabs.Screen name="index" options={{ title: t('الرئيسية', 'Home'), tabBarIcon: icon('home') }} />
      <Tabs.Screen name="attendance" options={{ title: t('الحضور', 'Attendance'), tabBarIcon: icon('clock'), href: employee ? undefined : null }} />
      <Tabs.Screen name="requests" options={{ title: t('طلباتي', 'Requests'), tabBarIcon: icon('calendar'), href: employee ? undefined : null }} />
      <Tabs.Screen name="approvals" options={{ title: t('الموافقات', 'Approvals'), tabBarIcon: icon('inbox'), href: approver ? undefined : null }} />
      <Tabs.Screen name="pay" options={{ title: t('راتبي', 'My pay'), tabBarIcon: icon('wallet'), href: employee ? undefined : null }} />
      <Tabs.Screen name="account" options={{ title: t('حسابي', 'Account'), tabBarIcon: icon('user') }} />
    </Tabs>
  );
}
