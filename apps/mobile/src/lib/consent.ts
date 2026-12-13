import { Platform } from 'react-native';
import { api } from './api';
import { prefs } from './storage';

export interface AttendanceConsent {
  granted: boolean;
  decidedAt: string;
  /** False when the wording changed since the employee answered. */
  current: boolean;
}

const KEY = 'attendanceConsent';
const REMOTE_KEY = 'attendanceRemote';

/**
 * The employee's answer on the consent screen. Read from the server, with the last known
 * answer kept on the phone so check-in still works without a connection.
 */
export async function loadConsent(): Promise<AttendanceConsent | null> {
  try {
    const r = await api.get<{ consent: AttendanceConsent | null; remote?: boolean }>('/attendance/consent');
    await prefs.set(REMOTE_KEY, !!r.remote);
    await prefs.set(KEY, r.consent);
    return r.consent;
  } catch {
    return prefs.get<AttendanceConsent | null>(KEY, null);
  }
}

/** Remote staff check in with one tap. The answer comes with loadConsent() and is kept for offline use. */
export function worksRemotely(): Promise<boolean> {
  return prefs.get<boolean>(REMOTE_KEY, false);
}

export async function saveConsent(granted: boolean): Promise<AttendanceConsent> {
  const r = await api.post<{ consent: AttendanceConsent }>('/attendance/consent', { granted });
  await prefs.set(KEY, r.consent);
  return r.consent;
}

export async function forgetConsent(): Promise<void> {
  await prefs.remove(KEY);
  await prefs.remove(REMOTE_KEY);
}

/** Sends the check-in selfie. `uri` is a file URI on phones and a data URI on the web. */
export async function sendSelfie(clientRef: string, uri: string): Promise<void> {
  const form = new FormData();
  form.append('clientRef', clientRef);
  if (Platform.OS === 'web') {
    const blob = await (await fetch(uri)).blob();
    form.append('photo', blob, 'selfie.jpg');
  } else {
    // React Native's FormData uploads straight from the file URI.
    form.append('photo', { uri, name: 'selfie.jpg', type: 'image/jpeg' } as unknown as Blob);
  }
  await api.upload('/attendance/selfie', form);
}
