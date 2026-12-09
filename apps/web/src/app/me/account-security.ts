import { ChangeDetectionStrategy, Component, inject, signal, type WritableSignal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import QRCode from 'qrcode';
import { Api, errorMessage } from '../core/api';
import { Auth } from '../core/auth';
import { I18n, TPipe } from '../core/i18n';
import type { SessionUser } from '../core/models';

type Msg = { tone: 'success' | 'danger'; text: string } | null;

/** The API's answers this page can get, in both languages. */
const KNOWN: Record<string, [string, string]> = {
  'Wrong verification code.': ['الكود غلط. اكتب الكود اللي ظاهر دلوقتي في التطبيق.', 'Wrong code. Enter the code the app shows now.'],
  'Current password is wrong.': ['كلمة السر الحالية غلط.', 'The current password is wrong.'],
};

/** The signed-in person's own account: password, two-factor sign-in, other devices. Every role. */
@Component({
  selector: 'app-account-security',
  imports: [FormsModule, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <header class="page-header">
        <div class="titles">
          <h1 class="h1">{{ 'حسابي والأمان' | t: 'Account and security' }}</h1>
          <span class="caption ltr">{{ auth.user()?.email }}</span>
        </div>
      </header>

      @if (auth.user()?.twoFactorRecommended) {
        <div class="alert warning" role="note">
          {{ 'دورك بيشوف مرتبات أو بيعدّلها. فعّل التحقق بخطوتين عشان محدش يدخل حسابك لو كلمة السر اتسربت.' | t: 'Your role can see or change pay. Turn on two-step sign-in so a leaked password is not enough to get in.' }}
        </div>
      }

      <section class="card">
        <h3 class="h3">{{ 'غيّر كلمة السر' | t: 'Change password' }}</h3>
        <form class="stack" (ngSubmit)="changePassword()">
          <div class="grid-3">
            <label class="field">
              <span class="label">{{ 'كلمة السر الحالية' | t: 'Current password' }}</span>
              <input class="input" type="password" name="current" autocomplete="current-password" required [(ngModel)]="current" />
            </label>
            <label class="field">
              <span class="label">{{ 'كلمة السر الجديدة' | t: 'New password' }}</span>
              <input class="input" type="password" name="next" autocomplete="new-password" minlength="10" required [(ngModel)]="next" />
              <span class="caption">{{ '10 حروف على الأقل' | t: 'At least 10 characters' }}</span>
            </label>
            <label class="field">
              <span class="label">{{ 'اكتبها تاني' | t: 'Type it again' }}</span>
              <input class="input" type="password" name="confirm" autocomplete="new-password" required [(ngModel)]="confirm" />
            </label>
          </div>
          @if (pwMsg(); as m) { <div class="alert" [class]="m.tone" role="status">{{ m.text }}</div> }
          <div class="form-actions">
            <button class="btn primary" type="submit" [disabled]="busy() || !current || !next">{{ 'احفظ كلمة السر' | t: 'Save password' }}</button>
            <span class="caption">{{ 'هتفضل داخل هنا، وأي جهاز تاني هيخرج.' | t: 'You stay signed in here; other devices are signed out.' }}</span>
          </div>
        </form>
      </section>

      <section class="card">
        <h3 class="h3">{{ 'التحقق بخطوتين' | t: 'Two-step sign-in' }}</h3>
        @if (auth.user()?.twoFactorEnabled) {
          <p class="text">
            <span class="badge success">{{ 'شغّال' | t: 'On' }}</span>
            {{ 'مع كل دخول هنسألك عن الكود اللي في تطبيق المصادقة.' | t: 'Each sign-in asks for the code from your authenticator app.' }}
          </p>
          <form class="row" (ngSubmit)="disable2fa()">
            <label class="field">
              <span class="label">{{ 'عشان تقفله، اكتب الكود الحالي' | t: 'To turn it off, enter the current code' }}</span>
              <input class="input ltr code" name="off" inputmode="numeric" autocomplete="one-time-code" maxlength="6" [(ngModel)]="code" />
            </label>
            <button class="btn ghost-danger" type="submit" [disabled]="busy() || code.length !== 6">{{ 'اقفل التحقق بخطوتين' | t: 'Turn off' }}</button>
          </form>
        } @else if (setup(); as s) {
          <ol class="steps-list">
            <li>{{ 'افتح تطبيق مصادقة على موبايلك (Google Authenticator أو Microsoft Authenticator).' | t: 'Open an authenticator app on your phone (Google or Microsoft Authenticator).' }}</li>
            <li>{{ 'امسح الكود ده، أو اكتب المفتاح بإيدك:' | t: 'Scan this code, or type the key by hand:' }}</li>
          </ol>
          <div class="qr-row">
            @if (qr()) { <img [src]="qr()" width="180" height="180" [alt]="'كود QR للتحقق بخطوتين' | t: 'Two-step sign-in QR code'" /> }
            <code class="ltr secret">{{ s.secret }}</code>
          </div>
          <form class="row" (ngSubmit)="enable2fa()">
            <label class="field">
              <span class="label">{{ 'اكتب الكود اللي ظاهر في التطبيق' | t: 'Enter the code the app shows' }}</span>
              <input class="input ltr code" name="on" inputmode="numeric" autocomplete="one-time-code" maxlength="6" [(ngModel)]="code" />
            </label>
            <button class="btn primary" type="submit" [disabled]="busy() || code.length !== 6">{{ 'فعّل' | t: 'Turn on' }}</button>
            <button class="btn" type="button" (click)="setup.set(null)">{{ 'إلغاء' | t: 'Cancel' }}</button>
          </form>
        } @else {
          <p class="text">{{ 'غير كلمة السر، هنطلب كود من تطبيق على موبايلك مع كل دخول.' | t: 'Besides your password, sign-in asks for a code from an app on your phone.' }}</p>
          <div class="form-actions">
            <button class="btn primary" type="button" [disabled]="busy()" (click)="start2fa()">{{ 'ابدأ التفعيل' | t: 'Set it up' }}</button>
          </div>
        }
        @if (tfMsg(); as m) { <div class="alert" [class]="m.tone" role="status">{{ m.text }}</div> }
      </section>

      <section class="card">
        <h3 class="h3">{{ 'الأجهزة التانية' | t: 'Other devices' }}</h3>
        <p class="text">{{ 'لو دخلت من جهاز مش بتاعك أو موبايلك ضاع، اخرج من كل الأجهزة التانية. هتفضل داخل هنا بس.' | t: 'Signed in on a device that is not yours, or lost your phone? Sign out everywhere else; you stay signed in here.' }}</p>
        @if (outMsg(); as m) { <div class="alert" [class]="m.tone" role="status">{{ m.text }}</div> }
        <div class="form-actions">
          <button class="btn" type="button" [disabled]="busy()" (click)="signOutOthers()">{{ 'اخرج من كل الأجهزة التانية' | t: 'Sign out of other devices' }}</button>
        </div>
      </section>
    </div>
  `,
  styles: `
    .page { display: flex; flex-direction: column; gap: var(--space-5); }
    .card { display: flex; flex-direction: column; gap: var(--space-4); }
    .stack { display: flex; flex-direction: column; gap: var(--space-4); }
    .grid-3 { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: var(--space-4); }
    .row { display: flex; flex-wrap: wrap; align-items: flex-end; gap: var(--space-3); }
    .code { width: 140px; letter-spacing: 4px; text-align: center; }
    .text { line-height: 1.7; display: flex; gap: var(--space-2); align-items: center; flex-wrap: wrap; }
    .steps-list { padding-inline-start: 20px; line-height: 1.9; }
    .qr-row { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-4); }
    .qr-row img { background: #fff; padding: 8px; border-radius: var(--radius-md); }
    .secret { font-size: 15px; word-break: break-all; padding: 8px 12px; border: 1px dashed var(--line); border-radius: var(--radius-md); }
  `,
})
export class AccountSecurity {
  protected readonly auth = inject(Auth);
  private readonly api = inject(Api);
  private readonly i18n = inject(I18n);

  protected current = '';
  protected next = '';
  protected confirm = '';
  protected code = '';
  protected readonly busy = signal(false);
  protected readonly pwMsg = signal<Msg>(null);
  protected readonly tfMsg = signal<Msg>(null);
  protected readonly outMsg = signal<Msg>(null);
  protected readonly setup = signal<{ secret: string; otpauthUrl: string } | null>(null);
  protected readonly qr = signal<string | null>(null);

  protected async changePassword(): Promise<void> {
    if (this.next.length < 10) return this.pwMsg.set({ tone: 'danger', text: this.i18n.t('كلمة السر لازم تكون 10 حروف على الأقل.', 'The password needs at least 10 characters.') });
    if (this.next !== this.confirm) return this.pwMsg.set({ tone: 'danger', text: this.i18n.t('كلمتين السر مش زي بعض.', 'The two passwords do not match.') });
    await this.run(this.pwMsg, async () => {
      const r = await this.api.post<{ accessToken: string }>('/auth/change-password', { currentPassword: this.current, newPassword: this.next });
      this.auth.adopt(r.accessToken);
      this.current = this.next = this.confirm = '';
      return this.i18n.t('كلمة السر اتغيرت، وكل الأجهزة التانية خرجت.', 'Password changed; other devices are signed out.');
    });
  }

  protected async start2fa(): Promise<void> {
    await this.run(this.tfMsg, async () => {
      const s = await this.api.post<{ secret: string; otpauthUrl: string }>('/auth/2fa/setup');
      this.code = '';
      this.setup.set(s);
      this.qr.set(await QRCode.toDataURL(s.otpauthUrl, { margin: 1, width: 360 }));
      return null;
    });
  }

  protected async enable2fa(): Promise<void> {
    await this.run(this.tfMsg, async () => {
      this.auth.user.set(await this.api.post<SessionUser>('/auth/2fa/enable', { code: this.code }));
      this.setup.set(null);
      this.code = '';
      return this.i18n.t('التحقق بخطوتين اتفعّل. احتفظ بتطبيق المصادقة على موبايلك.', 'Two-step sign-in is on. Keep the authenticator app on your phone.');
    });
  }

  protected async disable2fa(): Promise<void> {
    await this.run(this.tfMsg, async () => {
      this.auth.user.set(await this.api.post<SessionUser>('/auth/2fa/disable', { code: this.code }));
      this.code = '';
      return this.i18n.t('التحقق بخطوتين اتقفل.', 'Two-step sign-in is off.');
    });
  }

  protected async signOutOthers(): Promise<void> {
    await this.run(this.outMsg, async () => {
      const r = await this.api.post<{ accessToken: string }>('/auth/sign-out-others');
      this.auth.adopt(r.accessToken);
      return this.i18n.t('خرّجنا كل الأجهزة التانية.', 'Every other device is signed out.');
    });
  }

  private async run(msg: WritableSignal<Msg>, fn: () => Promise<string | null>): Promise<void> {
    this.busy.set(true);
    msg.set(null);
    try {
      const text = await fn();
      if (text) msg.set({ tone: 'success', text });
    } catch (err) {
      const m = errorMessage(err);
      const known = KNOWN[m];
      msg.set({ tone: 'danger', text: known ? this.i18n.t(known[0], known[1]) : m });
    } finally {
      this.busy.set(false);
    }
  }
}
