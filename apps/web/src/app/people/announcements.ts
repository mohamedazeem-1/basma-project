import { ChangeDetectionStrategy, Component, ElementRef, computed, effect, inject, resource, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api, errorMessage } from '../core/api';
import { Auth } from '../core/auth';
import { DatePipe, I18n, TPipe } from '../core/i18n';
import type { Announcement, Department } from '../core/models';

/** Company announcements: everyone reads them, owner and HR post them (to all or one department). */
@Component({
  selector: 'app-announcements',
  imports: [FormsModule, TPipe, DatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <header class="page-header">
        <div class="titles">
          <h1 class="h1">{{ 'إعلانات الشركة' | t: 'Announcements' }}</h1>
          <span class="caption">{{ 'تصل لكل الموظفين على التطبيق كإشعار' | t: 'Sent to everyone in the app as a notification' }}</span>
        </div>
        @if (isHr()) {
          <div class="actions"><button class="btn primary" type="button" (click)="openNew()">{{ '+ إعلان' | t: '+ Announcement' }}</button></div>
        }
      </header>

      @if (error()) { <div class="alert danger" role="alert">{{ error() }}</div> }
      @if (sent()) { <div class="alert success" role="status">{{ sent() }}</div> }

      <div class="list">
        @for (a of list.value() ?? []; track a.id) {
          <article class="card" [class.unread]="!a.read">
            <div class="head">
              <h2 class="h3">@if (a.pinned) { <span aria-hidden="true">📌</span> } {{ a.title }}</h2>
              @if (isHr()) {
                <button class="btn ghost sm" type="button" (click)="$event.stopPropagation(); remove(a)" [disabled]="busy()">{{ 'حذف' | t: 'Delete' }}</button>
              }
            </div>
            <p class="body">{{ a.body }}</p>
            <div class="caption">
              {{ a.createdByName || '—' }} · {{ a.createdAt | d: 'date' }}
              · {{ a.departmentName ? a.departmentName : ('كل الشركة' | t: 'Everyone') }}
              @if (a.audience !== undefined) { · {{ 'قرأه' | t: 'Read by' }} {{ a.readCount }} {{ 'من' | t: 'of' }} {{ a.audience }} }
            </div>
          </article>
        } @empty {
          <section class="card"><p class="caption empty">{{ list.isLoading() ? ('جارٍ التحميل…' | t: 'Loading…') : ('لا توجد إعلانات' | t: 'No announcements yet') }}</p></section>
        }
      </div>
    </div>

    <dialog #newDialog class="card dialog">
      <form (ngSubmit)="post()" #f="ngForm">
        <h2 class="h3">{{ 'إعلان جديد' | t: 'New announcement' }}</h2>
        <label class="field"><span class="label">{{ 'العنوان' | t: 'Title' }}</span><input class="input" name="t" required minlength="3" maxlength="160" [(ngModel)]="form.title" /></label>
        <label class="field"><span class="label">{{ 'التفاصيل' | t: 'Message' }}</span><textarea class="input" name="b" rows="6" required minlength="3" maxlength="5000" [(ngModel)]="form.body"></textarea></label>
        <label class="field"><span class="label">{{ 'لمن' | t: 'To' }}</span>
          <select class="input" name="d" [(ngModel)]="form.departmentId">
            <option value="">{{ 'كل الشركة' | t: 'Everyone' }}</option>
            @for (d of departments.value() ?? []; track d.id) { <option [value]="d.id">{{ d.name }}</option> }
          </select>
        </label>
        <label class="check"><input type="checkbox" name="p" [(ngModel)]="form.pinned" />{{ 'تثبيت في الأعلى' | t: 'Pin to the top' }}</label>
        @if (formError()) { <div class="alert danger" role="alert">{{ formError() }}</div> }
        <div class="row-end">
          <button class="btn" type="button" (click)="newDialog.close()">{{ 'إلغاء' | t: 'Cancel' }}</button>
          <button class="btn primary" type="submit" [disabled]="busy() || f.invalid">{{ 'إرسال' | t: 'Send' }}</button>
        </div>
      </form>
    </dialog>
  `,
  styles: `
    .list { display: flex; flex-direction: column; gap: 12px; }
    article { cursor: default; }
    article.unread { border-inline-start: 3px solid var(--accent); }
    .head { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; }
    .body { white-space: pre-wrap; margin: 4px 0 8px; line-height: 1.7; }
    .dialog { border: 1px solid var(--line); box-shadow: var(--shadow-pop); color: var(--ink); width: min(560px, calc(100vw - 32px)); padding: 20px; }
    .dialog::backdrop { background: rgba(14, 22, 38, 0.5); }
    form { display: flex; flex-direction: column; gap: 14px; }
    textarea { resize: vertical; min-height: 120px; }
  `,
})
export class Announcements {
  private readonly api = inject(Api);
  private readonly auth = inject(Auth);
  private readonly i18n = inject(I18n);

  protected readonly isHr = computed(() => this.auth.hasRole('owner', 'hr'));
  protected readonly list = resource({ loader: () => this.api.get<Announcement[]>('/announcements') });
  protected readonly departments = resource({
    params: () => (this.isHr() ? true : undefined),
    loader: () => this.api.get<Department[]>('/company/departments'),
  });
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly formError = signal<string | null>(null);
  protected readonly sent = signal<string | null>(null);
  private readonly newDialog = viewChild.required<ElementRef<HTMLDialogElement>>('newDialog');
  protected form = { title: '', body: '', departmentId: '', pinned: false };

  constructor() {
    // Opening the page counts as reading what is on it.
    effect(() => {
      for (const a of this.list.value() ?? []) if (!a.read) void this.api.post(`/announcements/${a.id}/read`).catch(() => undefined);
    });
  }

  protected openNew(): void {
    this.form = { title: '', body: '', departmentId: '', pinned: false };
    this.formError.set(null);
    this.newDialog().nativeElement.showModal();
  }

  protected async post(): Promise<void> {
    this.busy.set(true);
    this.formError.set(null);
    try {
      const r = await this.api.post<{ sentTo: number }>('/announcements', {
        title: this.form.title,
        body: this.form.body,
        pinned: this.form.pinned,
        ...(this.form.departmentId ? { departmentId: this.form.departmentId } : {}),
      });
      this.sent.set(this.i18n.t(`وصل الإعلان إلى ${r.sentTo} موظف`, `Sent to ${r.sentTo} employees`));
      this.newDialog().nativeElement.close();
      this.list.reload();
    } catch (err) {
      this.formError.set(errorMessage(err));
    } finally {
      this.busy.set(false);
    }
  }

  protected async remove(a: Announcement): Promise<void> {
    if (!confirm(this.i18n.t(`حذف إعلان "${a.title}"؟`, `Delete "${a.title}"?`))) return;
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.api.delete(`/announcements/${a.id}`);
      this.list.reload();
    } catch (err) {
      this.error.set(errorMessage(err));
    } finally {
      this.busy.set(false);
    }
  }
}
