import { Logger } from '@nestjs/common';

/**
 * Sends text messages. Pick one with SMS_PROVIDER:
 *
 * - `console` (the default outside production): writes the message to the API log, for local work.
 * - `twilio`: TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN and TWILIO_FROM (a number or sender ID).
 * - `memory`: keeps messages in `sentSms`, for tests.
 *
 * Another gateway (an Egyptian one such as a carrier's bulk SMS API) is a class with a `send`
 * method, added to `createSmsProvider`.
 */
export interface SmsProvider {
  readonly name: string;
  /** `to` is in international form without "+", e.g. 201012345678. */
  send(to: string, text: string): Promise<void>;
}

export const SMS_PROVIDER = Symbol('SMS_PROVIDER');

/** Messages sent by the `memory` provider, newest last. */
export const sentSms: Array<{ to: string; text: string }> = [];

class MemorySms implements SmsProvider {
  readonly name = 'memory';
  async send(to: string, text: string): Promise<void> {
    sentSms.push({ to, text });
  }
}

class ConsoleSms implements SmsProvider {
  readonly name = 'console';
  private readonly log = new Logger('SMS');
  async send(to: string, text: string): Promise<void> {
    this.log.log(`to ${to}: ${text}`);
  }
}

class TwilioSms implements SmsProvider {
  readonly name = 'twilio';
  constructor(
    private readonly sid: string,
    private readonly token: string,
    private readonly from: string,
  ) {}

  async send(to: string, text: string): Promise<void> {
    const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(this.sid)}/Messages.json`, {
      method: 'POST',
      headers: {
        authorization: `Basic ${Buffer.from(`${this.sid}:${this.token}`).toString('base64')}`,
        'content-type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({ To: `+${to}`, From: this.from, Body: text }),
      signal: AbortSignal.timeout(10_000),
    });
    // The response can echo the message (with the code), so only the status is reported.
    if (!res.ok) throw new Error(`Twilio returned ${res.status}`);
  }
}

/** Null when no provider is set up: phone sign-in is then turned off. */
export function createSmsProvider(env: NodeJS.ProcessEnv = process.env): SmsProvider | null {
  const name = env.SMS_PROVIDER ?? (env.NODE_ENV === 'production' ? '' : 'console');
  switch (name) {
    case 'memory':
      return new MemorySms();
    case 'console':
      if (env.NODE_ENV === 'production') {
        new Logger('SMS').warn('SMS_PROVIDER=console is ignored in production; phone sign-in is off.');
        return null;
      }
      return new ConsoleSms();
    case 'twilio': {
      const { TWILIO_ACCOUNT_SID: sid, TWILIO_AUTH_TOKEN: token, TWILIO_FROM: from } = env;
      if (!sid || !token || !from) throw new Error('SMS_PROVIDER=twilio needs TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN and TWILIO_FROM.');
      return new TwilioSms(sid, token, from);
    }
    case 'off':
    case '':
      return null;
    default:
      throw new Error(`Unknown SMS_PROVIDER "${name}". Use off, console, twilio or memory.`);
  }
}
