import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Auth } from '../core/auth';
import { I18n, TPipe } from '../core/i18n';
import { Icon } from '../shared/icon';

const KEY = 'basma.firstSteps.hidden';

/** What a new company does first. Each step ticks itself from real data; the card goes away when all are done. */
@Component({
  selector: 'app-first-steps',
  imports: [RouterLink, TPipe, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (visible()) {
      <section class="card">
        <div class="card-head">
          <div>
            <h2 class="h3">{{ 'جهّز شركتك على بصمة' | t: 'Set up your company on Basma' }}</h2>
            <span class="caption">{{ i18n.t('أنهيت ' + done() + ' من 4', done() + ' of 4 done') }}</span>
          </div>
          <button type="button" class="btn ghost" (click)="hide()">{{ 'إخفاء' | t: 'Hide' }}</button>
        </div>
        <ol>
          <li [class.done]="employees()">
            <span class="mark">@if (employees()) { <app-icon name="check" [size]="16" /> }</span>
            <div><b>{{ 'أضف موظفيك' | t: 'Add your employees' }}</b><span>{{ 'وأنشئ لكل واحد منهم حسابًا يدخل به.' | t: 'And give each one a login.' }}</span></div>
            @if (!employees()) { <a class="btn sm" routerLink="/app/employees/new">{{ 'أضف موظفًا' | t: 'Add' }}</a> }
          </li>
          <li [class.done]="office()">
            <span class="mark">@if (office()) { <app-icon name="check" [size]="16" /> }</span>
            <div><b>{{ 'حدّد مواعيد العمل ومكانه' | t: 'Set your working hours and place' }}</b><span>{{ 'مكان المكتب، أو أن الشركة تعمل عن بُعد.' | t: 'The office location, or that you work remotely.' }}</span></div>
            @if (!office()) { <a class="btn sm" routerLink="/app/settings">{{ 'الإعدادات' | t: 'Settings' }}</a> }
          </li>
          <li [class.done]="attendance()">
            <span class="mark">@if (attendance()) { <app-icon name="check" [size]="16" /> }</span>
            <div><b>{{ 'أرسل للموظفين رابط البصمة' | t: 'Send your team the check-in link' }}</b><span>{{ 'يفتحونه من الموبايل ويسجّلون حضورهم.' | t: 'They open it on their phone and check in.' }}</span></div>
            @if (!attendance()) { <button type="button" class="btn sm" (click)="copy()">{{ copied() ? i18n.t('تم النسخ', 'Copied') : i18n.t('انسخ الرابط', 'Copy link') }}</button> }
          </li>
          <li [class.done]="payroll()">
            <span class="mark">@if (payroll()) { <app-icon name="check" [size]="16" /> }</span>
            <div><b>{{ 'أنشئ أول كشف رواتب' | t: 'Run your first payroll' }}</b><span>{{ 'يُحسب كمسودة، ولا يُعتمد شيء إلا بموافقتك.' | t: 'It is worked out as a draft; nothing is final until you approve.' }}</span></div>
            @if (!payroll()) { <a class="btn sm" routerLink="/app/payroll">{{ 'الرواتب' | t: 'Payroll' }}</a> }
          </li>
        </ol>
        @if (failed()) { <p class="caption">{{ 'انسخ هذا الرابط:' | t: 'Copy this link:' }} <span class="ltr">{{ link }}</span></p> }
      </section>
    }
  `,
  styles: `
    :host { display: contents; }
    .card { border-color: var(--accent-text); }
    ol { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fit, minmax(min(400px, 100%), 1fr)); gap: 4px 32px; }
    li { display: flex; align-items: center; gap: 12px; padding: 10px 0; }
    li div { flex: 1; min-width: 0; }
    li b { display: block; font-size: 15px; }
    li div span { display: block; font-size: 13px; line-height: 20px; color: var(--ink-muted); }
    .mark { display: grid; place-items: center; flex-shrink: 0; width: 26px; height: 26px; border: 2px solid var(--line-strong); border-radius: 50%; }
    .done .mark { border-color: var(--success); background: var(--success); color: var(--surface-card); }
    .done b { color: var(--ink-muted); font-weight: 400; text-decoration: line-through; }
    .done div span { display: none; }
  `,
})
export class FirstSteps {
  private readonly auth = inject(Auth);
  protected readonly i18n = inject(I18n);
  /** False until everything below is known, so steps do not flash as undone. */
  readonly ready = input(false);
  readonly employees = input(false);
  readonly attendance = input(false);
  readonly payroll = input(false);
  protected readonly office = computed(() => !!this.auth.company()?.settings.geofence || !!this.auth.company()?.settings.remoteWork);
  protected readonly done = computed(() => [this.employees(), this.office(), this.attendance(), this.payroll()].filter(Boolean).length);

  private readonly hiddenFor = signal(read());
  protected readonly visible = computed(() => this.ready() && this.done() < 4 && this.hiddenFor() !== this.auth.company()?.id);

  protected readonly link = `${location.origin}/app`;
  protected readonly copied = signal(false);
  protected readonly failed = signal(false);

  protected async copy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.link);
      this.copied.set(true);
      setTimeout(() => this.copied.set(false), 2500);
    } catch {
      this.failed.set(true);
    }
  }

  protected hide(): void {
    const id = this.auth.company()?.id ?? '';
    this.hiddenFor.set(id);
    try {
      localStorage.setItem(KEY, id);
    } catch {
      /* hidden until the next visit */
    }
  }
}

function read(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}
