import * as Location from 'expo-location';
import { api, ApiError, OfflineError } from './api';
import type { PunchResult } from './models';
import { prefs } from './storage';

export type PunchKind = 'in' | 'out';

interface QueuedPunch {
  kind: PunchKind;
  at: string;
  method: 'gps' | 'qr';
  lat?: number;
  lng?: number;
  qrToken?: string;
  clientRef: string;
}

export type PunchOutcome = { status: 'sent'; result: PunchResult; clientRef: string } | { status: 'queued'; at: string };

const QUEUE_KEY = 'punchQueue';
export const QR_PREFIX = 'basma:attendance:';

/** The office screen encodes "basma:attendance:<token>"; returns the token or null for any other code. */
export function readQrPayload(data: string): string | null {
  if (!data.startsWith(QR_PREFIX)) return null;
  const token = data.slice(QR_PREFIX.length);
  return /^\d+\.[\w-]{10,60}$/.test(token) ? token : null;
}

function newRef(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export async function currentPosition(): Promise<{ lat: number; lng: number }> {
  const perm = await Location.requestForegroundPermissionsAsync();
  if (perm.status !== 'granted') throw new Error('location-denied');
  const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
  return { lat: +pos.coords.latitude.toFixed(6), lng: +pos.coords.longitude.toFixed(6) };
}

/**
 * Sends a punch now, or keeps it on the phone with its real time when there is no network.
 * The clientRef makes a resend harmless: the API counts it once.
 */
export async function punch(kind: PunchKind, how: { method: 'gps'; lat?: number; lng?: number } | { method: 'qr'; qrToken: string }): Promise<PunchOutcome> {
  const ev: QueuedPunch = { kind, at: new Date().toISOString(), clientRef: newRef(), ...how };
  try {
    const { at: _at, kind: _k, ...body } = ev;
    const result = await api.post<PunchResult>(`/attendance/check-${kind}`, body);
    return { status: 'sent', result, clientRef: ev.clientRef };
  } catch (err) {
    if (!(err instanceof OfflineError)) throw err;
    const queue = await prefs.get<QueuedPunch[]>(QUEUE_KEY, []);
    await prefs.set(QUEUE_KEY, [...queue, ev]);
    return { status: 'queued', at: ev.at };
  }
}

export async function pendingPunches(): Promise<number> {
  return (await prefs.get<QueuedPunch[]>(QUEUE_KEY, [])).length;
}

/** Sends saved punches. Rejected ones (e.g. outside the office) are dropped and reported. */
export async function syncPunches(): Promise<{ sent: number; rejected: string[] }> {
  const queue = await prefs.get<QueuedPunch[]>(QUEUE_KEY, []);
  if (!queue.length) return { sent: 0, rejected: [] };
  try {
    const r = await api.post<{ results: Array<{ clientRef: string; status: string; error?: string }> }>('/attendance/sync', { events: queue.slice(0, 200) });
    const done = new Set(r.results.map((x) => x.clientRef));
    await prefs.set(QUEUE_KEY, queue.filter((q) => !done.has(q.clientRef)));
    return { sent: r.results.filter((x) => x.status !== 'rejected').length, rejected: r.results.filter((x) => x.status === 'rejected').map((x) => x.error ?? '') };
  } catch (err) {
    if (err instanceof OfflineError || (err instanceof ApiError && err.status >= 500)) return { sent: 0, rejected: [] };
    throw err;
  }
}
