import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { request } from './api';
import { prefs } from './storage';

const TOKEN_PREF = 'pushToken';

// A notification that arrives while the app is open still shows as a banner.
Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: true }),
});

/** The Expo project id, from app.json (extra.eas.projectId) once the app is linked with `eas init`. */
function projectId(): string | undefined {
  return Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId ?? undefined;
}

/**
 * Asks for permission once and registers this phone with the API, so notifications also arrive as
 * pushes. Quietly does nothing on the web, in a simulator, without permission, or before the app
 * has an Expo project id. Called again when the language changes, since pushes follow it.
 */
export async function registerForPush(locale: 'ar' | 'en'): Promise<void> {
  if (Platform.OS === 'web' || !Device.isDevice) return;
  const id = projectId();
  if (!id) return;
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('default', { name: 'بصمة', importance: Notifications.AndroidImportance.HIGH });
  }
  let { status } = await Notifications.getPermissionsAsync();
  if (status === 'undetermined') status = (await Notifications.requestPermissionsAsync()).status;
  if (status !== 'granted') return;
  const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId: id });
  await request('POST', '/notifications/push-token', { token, platform: Platform.OS === 'ios' ? 'ios' : 'android', locale });
  await prefs.set(TOKEN_PREF, token);
}

/** On sign-out: this phone stops getting the account's pushes. */
export async function unregisterPush(): Promise<void> {
  const token = await prefs.get<string | null>(TOKEN_PREF, null);
  if (!token) return;
  await request('DELETE', '/notifications/push-token', { token }).catch(() => undefined);
  await prefs.remove(TOKEN_PREF);
}

/**
 * The last notification the user tapped. Not available on the web (the native module throws), so
 * there it is always null. Platform.OS never changes at run time, so the hook order is stable.
 */
export const useLastTap: () => Notifications.NotificationResponse | null | undefined =
  Platform.OS === 'web' ? () => null : Notifications.useLastNotificationResponse;

/** The `link` of a tapped notification (null when there is nothing to open). */
export function linkOf(response: Notifications.NotificationResponse | null | undefined): string | null {
  const data = response?.notification.request.content.data as { link?: unknown } | undefined;
  return typeof data?.link === 'string' ? data.link : null;
}
