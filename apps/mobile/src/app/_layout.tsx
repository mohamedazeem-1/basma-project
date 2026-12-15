import * as Notifications from 'expo-notifications';
import { router, Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { ActivityIndicator, AppState, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { I18nProvider, useI18n } from '@/lib/i18n';
import { notificationHref } from '@/lib/notification-links';
import { syncPunches } from '@/lib/punch';
import { linkOf, registerForPush, useLastTap } from '@/lib/push';
import { SessionProvider, useSession } from '@/lib/session';
import { useColors } from '@/lib/theme';
import { installErrorReporter } from '@/lib/error-reporter';

installErrorReporter();

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <I18nProvider>
        <SessionProvider>
          <Navigator />
        </SessionProvider>
      </I18nProvider>
    </SafeAreaProvider>
  );
}

function Navigator() {
  const { status } = useSession();
  const { rtl, t, lang } = useI18n();
  const lastTap = useLastTap();
  const c = useColors();

  // Punches saved while offline go out when the app comes back to the foreground.
  useEffect(() => {
    if (status !== 'signedIn') return;
    void syncPunches().catch(() => undefined);
    const sub = AppState.addEventListener('change', (s) => s === 'active' && void syncPunches().catch(() => undefined));
    return () => sub.remove();
  }, [status]);

  // Pushes arrive in the app language, so register again when it changes.
  useEffect(() => {
    if (status !== 'signedIn') return;
    void registerForPush(lang).catch(() => undefined);
  }, [status, lang]);

  // Tapping a push opens what it is about.
  useEffect(() => {
    if (status !== 'signedIn' || !lastTap) return;
    const href = notificationHref(linkOf(lastTap));
    if (href) router.push(href);
    void Notifications.clearLastNotificationResponseAsync().catch(() => undefined);
  }, [status, lastTap]);

  if (status === 'loading') {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: c.page }}>
        <ActivityIndicator color={c.accent} />
      </View>
    );
  }
  const signedIn = status === 'signedIn';
  return (
    // Layout direction follows the chosen language without restarting the app.
    <View style={{ flex: 1, direction: rtl ? 'rtl' : 'ltr', backgroundColor: c.page }}>
      <StatusBar style="auto" />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.page }, animation: 'slide_from_right' }}>
        <Stack.Protected guard={signedIn}>
          <Stack.Screen name="(tabs)" options={{ animation: 'fade' }} />
          <Stack.Screen name="scan" options={{ presentation: 'fullScreenModal', animation: 'slide_from_bottom' }} />
          <Stack.Screen name="selfie" options={{ presentation: 'fullScreenModal', animation: 'slide_from_bottom' }} />
          <Stack.Screen name="consent" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
          <Stack.Screen
            name="leave-new"
            options={{ presentation: 'modal', headerShown: true, title: t('طلب إجازة', 'Leave request'), headerStyle: { backgroundColor: c.card }, headerTintColor: c.ink }}
          />
          <Stack.Screen name="notifications" options={{ headerShown: true, title: t('الإشعارات', 'Notifications'), headerStyle: { backgroundColor: c.card }, headerTintColor: c.ink }} />
          <Stack.Screen name="onboarding" options={{ headerShown: true, title: t('الأسبوع الأول', 'Your first week'), headerStyle: { backgroundColor: c.card }, headerTintColor: c.ink }} />
          <Stack.Screen name="documents" options={{ headerShown: true, title: t('مستنداتي', 'My documents'), headerStyle: { backgroundColor: c.card }, headerTintColor: c.ink }} />
          <Stack.Screen name="letters" options={{ headerShown: true, title: t('الخطابات والشهادات', 'Letters and certificates'), headerStyle: { backgroundColor: c.card }, headerTintColor: c.ink }} />
          <Stack.Screen name="tasks" options={{ headerShown: true, title: t('مهامي', 'My tasks'), headerStyle: { backgroundColor: c.card }, headerTintColor: c.ink }} />
          <Stack.Screen name="daily-report" options={{ headerShown: true, title: t('التقرير اليومي', 'Daily report'), headerStyle: { backgroundColor: c.card }, headerTintColor: c.ink }} />
          <Stack.Screen name="security" options={{ headerShown: true, title: t('الأمان', 'Security'), headerStyle: { backgroundColor: c.card }, headerTintColor: c.ink }} />
          <Stack.Screen name="reviews" options={{ headerShown: true, title: t('تقييم الأداء', 'Performance reviews'), headerStyle: { backgroundColor: c.card }, headerTintColor: c.ink }} />
          <Stack.Screen name="my-assets" options={{ headerShown: true, title: t('عهدتي', 'My assets'), headerStyle: { backgroundColor: c.card }, headerTintColor: c.ink }} />
          <Stack.Screen name="requisitions" options={{ headerShown: true, title: t('طلبات الاحتياج', 'Job requisitions'), headerStyle: { backgroundColor: c.card }, headerTintColor: c.ink }} />
          <Stack.Screen name="announcements" options={{ headerShown: true, title: t('إعلانات الشركة', 'Announcements'), headerStyle: { backgroundColor: c.card }, headerTintColor: c.ink }} />
          <Stack.Screen name="team" options={{ headerShown: true, title: t('حضور الفريق', 'Team attendance'), headerStyle: { backgroundColor: c.card }, headerTintColor: c.ink }} />
          <Stack.Screen name="team-leaves" options={{ headerShown: true, title: t('إجازات الفريق', 'Team leave'), headerStyle: { backgroundColor: c.card }, headerTintColor: c.ink }} />
          <Stack.Screen name="leave-request/[id]" options={{ headerShown: true, title: t('تفاصيل الطلب', 'Request details'), headerStyle: { backgroundColor: c.card }, headerTintColor: c.ink }} />
          <Stack.Screen name="resign" options={{ headerShown: true, title: t('تقديم استقالة', 'Resignation'), headerStyle: { backgroundColor: c.card }, headerTintColor: c.ink }} />
          <Stack.Screen
            name="language"
            options={{ headerShown: true, title: t('اللغة', 'Language'), headerStyle: { backgroundColor: c.card }, headerTintColor: c.ink }}
          />
        </Stack.Protected>
        <Stack.Protected guard={!signedIn}>
          <Stack.Screen name="login" options={{ animation: 'fade' }} />
        </Stack.Protected>
      </Stack>
    </View>
  );
}
