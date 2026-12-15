import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';
import { I18n, TPipe } from '../core/i18n';
import { Icon } from './icon';

/** "Download PDF", beside every print button. `make` builds and saves the file (see core/pdf.ts). */
@Component({
  selector: 'app-pdf-button',
  imports: [TPipe, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button class="btn" [class.sm]="small()" type="button" [disabled]="busy()" [attr.aria-busy]="busy()" (click)="run()">
      <app-icon name="download" [size]="small() ? 16 : 18" />{{ busy() ? i18n.t('جارٍ التجهيز…', 'Preparing…') : i18n.t('تنزيل PDF', 'Download PDF') }}
    </button>
    @if (failed()) { <span class="failed" role="alert">{{ 'لم يُنشأ الملف. حاول مرة أخرى.' | t: 'The file could not be made. Try again.' }}</span> }
  `,
  styles: `
    :host { display: inline-flex; flex-direction: column; align-items: stretch; gap: 4px; }
    .failed { font-size: 12px; color: var(--danger); }
  `,
})
export class PdfButton<T = unknown> {
  protected readonly i18n = inject(I18n);
  readonly make = input.required<(of: T) => Promise<void>>();
  /** What to make it from, in a list where every row has its own file. */
  readonly of = input<T>();
  readonly small = input(false);
  protected readonly busy = signal(false);
  protected readonly failed = signal(false);

  protected async run(): Promise<void> {
    this.busy.set(true);
    this.failed.set(false);
    try {
      await this.make()(this.of() as T);
    } catch {
      this.failed.set(true);
    } finally {
      this.busy.set(false);
    }
  }
}
