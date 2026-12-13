import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import QRCode from 'qrcode';
import { Api, errorMessage } from '../core/api';
import { Auth } from '../core/auth';
import { TPipe } from '../core/i18n';
import { Logo } from '../shared/icon';

/**
 * Office screen with the rotating attendance code. Employees scan it from Basma on their phone (app or website);
 * the API accepts each code for about a minute, so a photo sent to someone at home is useless.
 */
@Component({
  selector: 'app-qr-screen',
  imports: [RouterLink, TPipe, Logo],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="screen">
      <div class="head"><app-logo [size]="40" /><span>{{ auth.company()?.name }}</span></div>
      <h1>{{ 'افتح بصمة على موبايلك وامسح الكود عشان تسجّل حضورك' | t: 'Open Basma on your phone and scan the code to check in' }}</h1>
      <div class="qr">
        @if (svg()) {
          <img [src]="svg()" [alt]="'كود الحضور' | t: 'Attendance code'" width="360" height="360" />
        }
      </div>
      <div class="countdown" aria-live="polite">{{ 'الكود بيتغيّر كل 30 ثانية' | t: 'The code changes every 30 seconds' }} · {{ seconds() }}</div>
      @if (error()) {
        <div class="alert danger">{{ error() }}</div>
      }
      <a class="btn" routerLink="/app/attendance">{{ 'رجوع' | t: 'Back' }}</a>
    </div>
  `,
  styles: `
    .screen { min-height: 100vh; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 24px; padding: 32px; background: var(--brand-block); color: #fff; text-align: center; }
    .head { display: flex; align-items: center; gap: 12px; font-size: 22px; font-weight: 700; }
    h1 { font-size: 28px; line-height: 36px; font-weight: 700; max-width: 640px; }
    .qr { background: #fff; padding: 20px; border-radius: 16px; width: 400px; height: 400px; max-width: 90vw; max-height: 90vw; display: flex; align-items: center; justify-content: center; img { width: 100%; height: 100%; } }
    .countdown { color: #c9d3e2; font-variant-numeric: tabular-nums; }
  `,
})
export class QrScreen {
  private readonly api = inject(Api);
  protected readonly auth = inject(Auth);
  protected readonly svg = signal<string | null>(null);
  protected readonly seconds = signal(30);
  protected readonly error = signal<string | null>(null);
  private expiresAt = 0;

  constructor() {
    void this.refresh();
    const timer = setInterval(() => {
      const left = Math.max(0, Math.ceil((this.expiresAt - Date.now()) / 1000));
      this.seconds.set(left);
      if (left === 0) void this.refresh();
    }, 1000);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
  }

  private async refresh(): Promise<void> {
    try {
      const { token, expiresAt } = await this.api.get<{ token: string; expiresAt: string }>('/attendance/qr');
      this.expiresAt = Date.parse(expiresAt);
      this.svg.set(await QRCode.toDataURL(`basma:attendance:${token}`, { margin: 0, width: 720, errorCorrectionLevel: 'M' }));
      this.error.set(null);
    } catch (err) {
      this.expiresAt = Date.now() + 5000;
      this.error.set(errorMessage(err));
    }
  }
}
