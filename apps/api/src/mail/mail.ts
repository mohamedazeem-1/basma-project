import { Logger } from '@nestjs/common';

/**
 * Sends email. Pick one with MAIL_PROVIDER:
 *
 * - `console` (the default outside production): writes the email to the API log, for local work.
 * - `resend`: RESEND_API_KEY, and MAIL_FROM with a domain verified in Resend
 *   (e.g. `بصمة <no-reply@basma.app>`).
 * - `memory`: keeps emails in `sentMail`, for tests.
 *
 * Without a provider in production, email is off: "forgot password" answers that it is not set
 * up, and welcome emails are skipped. Another service is a class with a `send` method, added to
 * `createMailProvider`.
 */
export interface Mail {
  to: string;
  subject: string;
  text: string;
  html: string;
}

export interface MailProvider {
  readonly name: string;
  send(mail: Mail): Promise<void>;
}

export const MAIL_PROVIDER = Symbol('MAIL_PROVIDER');

/** Emails sent by the `memory` provider, newest last. */
export const sentMail: Mail[] = [];

class MemoryMail implements MailProvider {
  readonly name = 'memory';
  async send(mail: Mail): Promise<void> {
    sentMail.push(mail);
  }
}

class ConsoleMail implements MailProvider {
  readonly name = 'console';
  private readonly log = new Logger('Mail');
  async send(mail: Mail): Promise<void> {
    this.log.log(`to ${mail.to}: ${mail.subject}\n${mail.text}`);
  }
}

class ResendMail implements MailProvider {
  readonly name = 'resend';
  constructor(
    private readonly key: string,
    private readonly from: string,
  ) {}

  async send(mail: Mail): Promise<void> {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { authorization: `Bearer ${this.key}`, 'content-type': 'application/json' },
      body: JSON.stringify({ from: this.from, to: [mail.to], subject: mail.subject, text: mail.text, html: mail.html }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new Error(`Resend returned ${res.status}`);
  }
}

/** Null when no provider is set up: email features are then off. */
export function createMailProvider(env: NodeJS.ProcessEnv = process.env): MailProvider | null {
  const name = env.MAIL_PROVIDER ?? (env.NODE_ENV === 'production' ? '' : 'console');
  switch (name) {
    case 'memory':
      return new MemoryMail();
    case 'console':
      if (env.NODE_ENV === 'production') {
        new Logger('Mail').warn('MAIL_PROVIDER=console is ignored in production; email is off.');
        return null;
      }
      return new ConsoleMail();
    case 'resend': {
      const { RESEND_API_KEY: key, MAIL_FROM: from } = env;
      if (!key || !from) throw new Error('MAIL_PROVIDER=resend needs RESEND_API_KEY and MAIL_FROM.');
      return new ResendMail(key, from);
    }
    case 'off':
    case '':
      return null;
    default:
      throw new Error(`Unknown MAIL_PROVIDER "${name}". Use off, console, resend or memory.`);
  }
}

const escape = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/**
 * A short email with one button: plain text plus a simple HTML version that reads right to left
 * in Arabic. `paragraphs` are plain text.
 */
export function buildMail(
  to: string,
  lang: 'ar' | 'en',
  subject: string,
  paragraphs: string[],
  button?: { label: string; url: string },
  footer?: string,
): Mail {
  const dir = lang === 'ar' ? 'rtl' : 'ltr';
  const text = [...paragraphs, ...(button ? [`${button.label}: ${button.url}`] : []), ...(footer ? [footer] : []), '— بصمة · Basma'].join('\n\n');
  const html = `<!doctype html><html lang="${lang}" dir="${dir}"><body style="margin:0;background:#f5f5f4;font-family:Tahoma,Arial,sans-serif;color:#1c1917">
<div style="max-width:520px;margin:24px auto;background:#fff;border-radius:12px;padding:28px;text-align:${dir === 'rtl' ? 'right' : 'left'}">
<div style="font-size:22px;font-weight:bold;color:#0f766e;margin-bottom:16px">بصمة</div>
${paragraphs.map((p) => `<p style="font-size:15px;line-height:1.7;margin:0 0 12px">${escape(p)}</p>`).join('\n')}
${button ? `<p style="margin:20px 0"><a href="${escape(button.url)}" style="display:inline-block;background:#0f766e;color:#fff;text-decoration:none;padding:12px 22px;border-radius:8px;font-weight:bold">${escape(button.label)}</a></p>` : ''}
${footer ? `<p style="font-size:13px;color:#78716c;line-height:1.6;margin:16px 0 0">${escape(footer)}</p>` : ''}
</div></body></html>`;
  return { to, subject, text, html };
}
