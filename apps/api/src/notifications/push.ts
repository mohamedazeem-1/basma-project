import { Logger } from '@nestjs/common';

/**
 * Sends push notifications to phones. Pick one with PUSH_PROVIDER:
 *
 * - `expo` (the default in production): Expo's push service, which hands the message to Apple
 *   and Google. EXPO_ACCESS_TOKEN is optional (needed only if the Expo project requires it).
 * - `console` (the default outside production): writes the message to the API log.
 * - `memory`: keeps messages in `sentPushes`, for tests.
 * - `off`: sends nothing (notifications stay in the app only).
 */
export interface PushMessage {
  to: string;
  title: string;
  body?: string;
  /** Opened by the app when the notification is tapped. */
  data: { link: string | null; notificationId?: string };
  badge?: number;
}

export interface PushProvider {
  readonly name: string;
  /** Returns the tokens the push service says are no longer valid (the app was removed). */
  send(messages: PushMessage[]): Promise<{ invalidTokens: string[] }>;
}

export const PUSH_PROVIDER = Symbol('PUSH_PROVIDER');

/** Messages sent by the `memory` provider, newest last. */
export const sentPushes: PushMessage[] = [];

class MemoryPush implements PushProvider {
  readonly name = 'memory';
  async send(messages: PushMessage[]) {
    sentPushes.push(...messages);
    // Tests mark a token as removed by giving it this prefix.
    return { invalidTokens: messages.filter((m) => m.to.startsWith('ExponentPushToken[gone')).map((m) => m.to) };
  }
}

class ConsolePush implements PushProvider {
  readonly name = 'console';
  private readonly log = new Logger('Push');
  async send(messages: PushMessage[]) {
    for (const m of messages) this.log.log(`to ${m.to.slice(0, 28)}…: ${m.title}${m.body ? ` — ${m.body}` : ''}`);
    return { invalidTokens: [] };
  }
}

const EXPO_URL = 'https://exp.host/--/api/v2/push/send';

class ExpoPush implements PushProvider {
  readonly name = 'expo';
  private readonly log = new Logger('Push');
  constructor(private readonly accessToken?: string) {}

  async send(messages: PushMessage[]) {
    const invalidTokens: string[] = [];
    // Expo takes at most 100 messages per request.
    for (let i = 0; i < messages.length; i += 100) {
      const batch = messages.slice(i, i + 100);
      try {
        const res = await fetch(EXPO_URL, {
          method: 'POST',
          headers: {
            accept: 'application/json',
            'content-type': 'application/json',
            ...(this.accessToken ? { authorization: `Bearer ${this.accessToken}` } : {}),
          },
          body: JSON.stringify(batch.map((m) => ({ ...m, sound: 'default', channelId: 'default' }))),
          signal: AbortSignal.timeout(10_000),
        });
        if (!res.ok) {
          this.log.warn(`Expo push returned ${res.status}`);
          continue;
        }
        const body = (await res.json()) as { data?: Array<{ status: string; details?: { error?: string } }> };
        body.data?.forEach((ticket, j) => {
          if (ticket.status === 'error' && ticket.details?.error === 'DeviceNotRegistered') invalidTokens.push(batch[j]!.to);
        });
      } catch (err) {
        // A push that fails is not retried: the notification is still in the app.
        this.log.warn(`Expo push failed: ${(err as Error).message}`);
      }
    }
    return { invalidTokens };
  }
}

export function createPushProvider(env: NodeJS.ProcessEnv = process.env): PushProvider | null {
  const name = env.PUSH_PROVIDER ?? (env.NODE_ENV === 'production' ? 'expo' : 'console');
  switch (name) {
    case 'memory':
      return new MemoryPush();
    case 'console':
      return new ConsolePush();
    case 'expo':
      return new ExpoPush(env.EXPO_ACCESS_TOKEN || undefined);
    case 'off':
    case '':
      return null;
    default:
      throw new Error(`Unknown PUSH_PROVIDER "${name}" (use expo, console, memory or off).`);
  }
}

/** An Expo push token, e.g. ExponentPushToken[xxxxxxxxxxxxxxxxxxxxxx]. */
export const EXPO_TOKEN = /^Expo(nent)?PushToken\[[A-Za-z0-9_-]{10,200}\]$/;
