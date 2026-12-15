import { ChangeDetectionStrategy, Component, ElementRef, computed, inject, resource, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api, errorMessage } from '../core/api';
import { DatePipe, I18n, TPipe } from '../core/i18n';
import {
  KINDS,
  KIND_ORDER,
  fmt,
  fromPct,
  ltr,
  parts,
  summary,
  toPct,
  type AdminRuleEntry,
  type FieldDef,
  type RuleChange,
  type RuleKind,
  type RulePackView,
  type RulePreview,
} from './rule-fields';

interface Draft {
  kind: RuleKind;
  from: string;
  values: Record<string, number | null>;
  brackets: { upTo: number | null; rate: number | null }[];
  source: string;
  needsReview: boolean;
  note: string;
}

/** First day of next month, the usual start of a new figure. */
function nextMonth(): string {
  const d = new Date();
  const y = d.getMonth() === 11 ? d.getFullYear() + 1 : d.getFullYear();
  const m = (d.getMonth() + 1) % 12;
  return `${y}-${String(m + 1).padStart(2, '0')}-01`;
}

/** Screen 01-web-hr-egypt-new/10-admin-rules: country rule packs, edited as dated entries. */
@Component({
  selector: 'app-admin-rules',
  imports: [FormsModule, TPipe, DatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <header class="page-header">
        <div class="titles">
          <h1 class="h1">{{ 'حزم قوانين الدول' | t: 'Country rule packs' }}</h1>
          <p class="muted">{{ 'لكل رقم تاريخ سريان. التعديل هنا يصل لكل الشركات بدون نشر كود.' | t: 'Every figure has a start date. Changes here reach every company without a code release.' }}</p>
        </div>
        <div class="chips" role="group" [attr.aria-label]="'الدولة' | t: 'Country'">
          <button class="chip" aria-pressed="true">{{ 'مصر' | t: 'Egypt' }}</button>
          <button class="chip" disabled [title]="'ليس بعد' | t: 'Not yet'">{{ 'السعودية' | t: 'Saudi Arabia' }}</button>
          <button class="chip" disabled [title]="'ليس بعد' | t: 'Not yet'">{{ 'الإمارات' | t: 'UAE' }}</button>
        </div>
      </header>

      @if (pack.error(); as e) {
        <div class="alert danger" role="alert">{{ message(e) }}</div>
      }
      @if (actionError()) {
        <div class="alert danger" role="alert">{{ actionError() }}</div>
      }

      @for (e of scheduled(); track e.kind + e.from) {
        <div class="alert info scheduled">
          <div>
            <strong>{{ 'تغيير مجدول:' | t: 'Scheduled change:' }} {{ label(e.kind) }} @for (p of split(sum(e)); track $index) { <span [attr.dir]="p.ltr ? 'ltr' : null">{{ p.text }}</span> } {{ 'من' | t: 'from' }} {{ e.from | d: 'date' }}</strong>
            <span class="small">{{ 'المصدر:' | t: 'Source:' }} {{ e.source }}</span>
          </div>
          <div class="row-actions">
            @if (e.needsReview) {
              <button class="btn sm" type="button" (click)="review(e)">{{ 'تمت مراجعتها' | t: 'Mark reviewed' }}</button>
            }
            <button class="btn sm danger-text" type="button" (click)="remove(e)">{{ 'حذف' | t: 'Remove' }}</button>
          </div>
        </div>
      }

      <section class="card">
        <div class="card-head">
          <h2 class="h3">{{ 'القيم الأساسية' | t: 'Core figures' }}</h2>
          <div class="head-actions">
            <label class="check small"><input type="checkbox" [checked]="showOld()" (change)="showOld.set(!showOld())" />{{ 'عرض القيم القديمة' | t: 'Show replaced entries' }}</label>
            <button class="btn primary sm" type="button" (click)="openAdd()">{{ 'إضافة قيمة بتاريخ' | t: 'Add a dated value' }}</button>
          </div>
        </div>
        @if (pack.isLoading() && !pack.hasValue()) {
          <div class="skeleton" style="height: 220px"></div>
        } @else {
          <div class="table-wrap">
            <table class="table">
              <thead>
                <tr>
                  <th>{{ 'القاعدة' | t: 'Rule' }}</th>
                  <th>{{ 'القيمة' | t: 'Value' }}</th>
                  <th>{{ 'من تاريخ' | t: 'From' }}</th>
                  <th>{{ 'الحالة' | t: 'Status' }}</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                @for (e of rows(); track e.kind + e.from) {
                  <tr [class.old]="e.status === 'superseded'">
                    <td>
                      <div class="rule">{{ label(e.kind) }}</div>
                      <div class="muted small src" [title]="e.source">{{ e.source }}</div>
                    </td>
                    <td class="val">@for (p of split(sum(e)); track $index) { <span [attr.dir]="p.ltr ? 'ltr' : null">{{ p.text }}</span> }</td>
                    <td>{{ e.from | d: 'date' }}</td>
                    <td>
                      <div class="badges">
                        @switch (e.status) {
                          @case ('in_force') { <span class="badge success">{{ 'سارية' | t: 'In force' }}</span> }
                          @case ('scheduled') { <span class="badge accent">{{ 'مجدولة' | t: 'Scheduled' }}</span> }
                          @default { <span class="badge plain">{{ 'استُبدلت' | t: 'Replaced' }}</span> }
                        }
                        @if (e.needsReview) { <span class="badge warning">{{ 'تحتاج مراجعة قانونية' | t: 'Needs legal review' }}</span> }
                      </div>
                    </td>
                    <td class="end">
                      @if (e.needsReview) {
                        <button class="btn sm" type="button" (click)="review(e)">{{ 'تمت مراجعتها' | t: 'Mark reviewed' }}</button>
                      }
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        }
      </section>

      <div class="grid-2">
        <section class="card">
          <div class="card-head"><h2 class="h3">{{ 'شرائح ضريبة كسب العمل (سنوي)' | t: 'Salary tax brackets (annual)' }}</h2></div>
          @if (tax(); as t) {
            <table class="brackets">
              <tbody>
                @for (b of bracketRows(t); track $index) {
                  <tr><td>@for (p of split(b.range); track $index) { <span [attr.dir]="p.ltr ? 'ltr' : null">{{ p.text }}</span> }</td><td class="num">{{ b.rate }}</td></tr>
                }
              </tbody>
            </table>
            <p class="muted small">
              {{ 'الإعفاء الشخصي' | t: 'Personal exemption' }} {{ fmt(t.data['personalExemption']) }} {{ 'ج سنويًا. سارية من' | t: 'EGP a year. In force from' }} {{ t.from | d: 'date' }}.
            </p>
          }
        </section>

        <section class="card">
          <div class="card-head"><h2 class="h3">{{ 'سجل التعديلات' | t: 'Change log' }}</h2></div>
          <ol class="log">
            @for (c of changes(); track c.id) {
              <li>
                <span class="dot" [class]="c.action"></span>
                <div>
                  <div><strong>{{ c.by ?? ('تم حذف حساب' | t: 'Removed account') }}</strong> · {{ verb(c) }} {{ label(c.kind) }} @if (c.data) { <span class="val">@for (p of split(sumChange(c)); track $index) { <span [attr.dir]="p.ltr ? 'ltr' : null">{{ p.text }}</span> }</span> }</div>
                  <div class="muted small">{{ c.at | d: 'date' }} · {{ 'من' | t: 'from' }} {{ c.from | d }} @if (c.note) { · {{ c.note }} }</div>
                </div>
              </li>
            } @empty {
              <li class="muted">{{ 'لا توجد تعديلات من اللوحة حتى الآن.' | t: 'No changes from the panel yet.' }}</li>
            }
          </ol>
        </section>
      </div>
    </div>

    <dialog #addDialog class="card dialog" (close)="preview.set(null)">
      <form #form (ngSubmit)="save()" (input)="stale()" (change)="stale()">
        <h2 class="h3">{{ 'إضافة قيمة بتاريخ' | t: 'Add a dated value' }}</h2>
        <p class="muted small">{{ 'تبقى القيمة القديمة كما هي حتى هذا التاريخ. قسائم الرواتب التي صدرت قبل ذلك لا تتغير.' | t: 'The old value stays until this date. Payslips already made do not change.' }}</p>
        <div class="form-grid">
          <label class="field">
            <span class="label">{{ 'القاعدة' | t: 'Rule' }}</span>
            <select class="input" name="kind" [ngModel]="d.kind" (ngModelChange)="setKind($event)">
              @for (k of kinds; track k) { <option [value]="k">{{ label(k) }}</option> }
            </select>
          </label>
          <label class="field">
            <span class="label">{{ 'سارية من' | t: 'Applies from' }}</span>
            <input class="input" type="date" name="from" required [(ngModel)]="d.from" />
          </label>
          @for (f of fields(); track f.key) {
            <label class="field">
              <span class="label">{{ i18n.t(f.ar, f.en) }} <span class="muted">{{ unit(f) }}</span></span>
              <input class="input ltr" type="number" [name]="f.key" required [step]="f.unit === 'int' ? 1 : 'any'" min="0" [(ngModel)]="d.values[f.key]" />
            </label>
          }
        </div>

        @if (d.kind === 'incomeTax') {
          <div class="bracket-edit">
            <div class="bh muted small"><span>{{ 'حتى (ج سنويًا)' | t: 'Up to (EGP a year)' }}</span><span>{{ 'النسبة %' | t: 'Rate %' }}</span><span></span></div>
            @for (b of d.brackets; track $index; let last = $last) {
              <div class="br">
                @if (last) {
                  <span class="muted">{{ 'أكثر من ذلك' | t: 'Above that' }}</span>
                } @else {
                  <input class="input ltr" type="number" min="1" required [name]="'up' + $index" [(ngModel)]="b.upTo" [attr.aria-label]="'حتى' | t: 'Up to'" />
                }
                <input class="input ltr" type="number" min="0" step="any" required [name]="'rate' + $index" [(ngModel)]="b.rate" [attr.aria-label]="'النسبة' | t: 'Rate'" />
                @if (!last && d.brackets.length > 2) {
                  <button class="btn sm" type="button" (click)="dropBracket($index)" [attr.aria-label]="'حذف الشريحة' | t: 'Remove bracket'">×</button>
                } @else { <span></span> }
              </div>
            }
            <button class="btn sm" type="button" (click)="addBracket()">{{ '+ شريحة' | t: '+ Bracket' }}</button>
          </div>
        }

        <label class="field">
          <span class="label">{{ 'المصدر (القانون أو القرار أو بيان الهيئة)' | t: 'Source (law, decree or authority statement)' }}</span>
          <textarea class="input" name="source" required minlength="5" maxlength="500" rows="2" [(ngModel)]="d.source"></textarea>
        </label>
        <label class="field">
          <span class="label">{{ 'ملاحظة للسجل' | t: 'Note for the log' }}</span>
          <input class="input" name="note" maxlength="1000" [(ngModel)]="d.note" />
        </label>
        <label class="check"><input type="checkbox" name="needsReview" [(ngModel)]="d.needsReview" />{{ 'ما زالت تحتاج مراجعة محامٍ أو محاسب' | t: 'Still needs a lawyer or accountant to confirm' }}</label>

        @if (formError()) {
          <div class="alert danger" role="alert">{{ formError() }}</div>
        }

        @if (preview(); as p) {
          <div class="preview">
            <div class="alert success">{{ 'تمت تجربتها على' | t: 'Ran through' }} {{ p.checked }} {{ 'حساب راتب بدون أخطاء. أثرها على صافي الراتب يوم' | t: 'payroll calculations without errors. Effect on net pay on' }} {{ d.from | d: 'date' }}:</div>
            @if (p.retroactive) {
              <div class="alert warning">{{ 'هذا التاريخ مضى. مسودات الرواتب التي يُعاد حسابها ستستخدم هذه القيمة. الرواتب المعتمدة لن تتغير.' | t: 'This date has passed. Draft payroll runs recalculated from now on will use it. Approved runs do not change.' }}</div>
            }
            <table class="table compact">
              <thead>
                <tr>
                  <th>{{ 'الإجمالي' | t: 'Gross' }}</th>
                  <th class="num">{{ 'الصافي قبل' | t: 'Net before' }}</th>
                  <th class="num">{{ 'الصافي بعد' | t: 'Net after' }}</th>
                  <th class="num">{{ 'الفرق' | t: 'Change' }}</th>
                </tr>
              </thead>
              <tbody>
                @for (c of p.cases; track c.gross) {
                  <tr>
                    <td>{{ fmt(c.gross) }}</td>
                    <td class="num">{{ fmt(c.before.net) }}</td>
                    <td class="num">{{ fmt(c.after.net) }}</td>
                    <td class="num" [class.down]="c.after.net < c.before.net" [class.up]="c.after.net > c.before.net">{{ diff(c.after.net - c.before.net) }}</td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        }

        <div class="form-actions">
          <button class="btn" type="button" (click)="addDialog.close()">{{ 'إلغاء' | t: 'Cancel' }}</button>
          @if (preview()) {
            <button class="btn primary" type="submit" [class.busy]="busy()" [disabled]="busy()">{{ 'احفظ وطبّقها على الشركات' | t: 'Save for every company' }}</button>
          } @else {
            <button class="btn primary" type="button" [class.busy]="busy()" [disabled]="busy()" (click)="runPreview()">{{ 'جرّبها على رواتب نموذجية' | t: 'Try it on sample salaries' }}</button>
          }
        </div>
      </form>
    </dialog>
  `,
  styles: `
    .scheduled { flex-direction: row; justify-content: space-between; align-items: center; gap: 16px; flex-wrap: wrap; }
    .scheduled > div:first-child { display: flex; flex-direction: column; gap: 2px; }
    .row-actions, .head-actions { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
    .card-head { display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap; }
    .small { font-size: 12px; }
    .rule { font-weight: 600; }
    .src { max-width: 340px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .val { unicode-bidi: isolate; font-variant-numeric: tabular-nums; white-space: nowrap; }
    tr.old { opacity: 0.55; }
    .badges { display: flex; gap: 6px; flex-wrap: wrap; }
    .end { text-align: end; }
    .danger-text { color: var(--danger); }
    .brackets { width: 100%; border-collapse: collapse; font-size: 14px; }
    .brackets td { padding: 8px 4px; border-bottom: 1px solid var(--line); }
    .brackets .num, .num { text-align: end; font-variant-numeric: tabular-nums; }
    .log { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 14px; font-size: 14px; }
    .log li { display: flex; gap: 10px; align-items: flex-start; }
    .dot { width: 10px; height: 10px; border-radius: 50%; margin-top: 5px; flex-shrink: 0; background: var(--accent); }
    .dot.remove { background: var(--danger); }
    .dot.review { background: var(--success); }
    .dialog { border: 1px solid var(--line); box-shadow: var(--shadow-pop); color: var(--ink); width: min(720px, calc(100vw - 32px)); padding: 20px; }
    .dialog::backdrop { background: rgba(14, 22, 38, 0.5); }
    form { display: flex; flex-direction: column; gap: 14px; }
    .bracket-edit { display: flex; flex-direction: column; gap: 8px; align-items: stretch; }
    .bracket-edit > .btn { align-self: flex-start; }
    .bh, .br { display: grid; grid-template-columns: 1fr 120px 40px; gap: 8px; align-items: center; }
    .preview { display: flex; flex-direction: column; gap: 10px; }
    table.compact { min-width: 0; }
    .down { color: var(--danger); }
    .up { color: var(--success); }
  `,
})
export class AdminRules {
  private readonly api = inject(Api);
  protected readonly i18n = inject(I18n);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('addDialog');

  protected readonly kinds = KIND_ORDER;
  protected readonly fmt = fmt;
  protected readonly split = parts;
  protected readonly pack = resource({ loader: () => this.api.get<RulePackView>('/admin/rules/EG') });
  protected readonly showOld = signal(false);
  protected readonly actionError = signal<string | null>(null);

  protected readonly entries = computed(() => {
    const all = this.pack.value()?.entries ?? [];
    return [...all].sort((a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind) || a.from.localeCompare(b.from));
  });
  protected readonly rows = computed(() => this.entries().filter((e) => this.showOld() || e.status !== 'superseded'));
  protected readonly scheduled = computed(() => this.entries().filter((e) => e.status === 'scheduled'));
  protected readonly changes = computed(() => this.pack.value()?.changes ?? []);
  protected readonly tax = computed(() => this.entries().find((e) => e.kind === 'incomeTax' && e.status === 'in_force'));

  // ── The add dialog ───────────────────────────────────────────────────────
  protected d: Draft = this.blank('minimumWage');
  protected readonly fields = signal<FieldDef[]>(KINDS.minimumWage.fields);
  protected readonly preview = signal<RulePreview | null>(null);
  protected readonly busy = signal(false);
  protected readonly formError = signal<string | null>(null);

  protected label(k: RuleKind): string {
    return this.i18n.t(KINDS[k].ar, KINDS[k].en);
  }

  protected sum(e: AdminRuleEntry): string {
    return summary(e.kind, e.data, this.i18n.lang() === 'ar');
  }

  protected sumChange(c: RuleChange): string {
    return c.data ? summary(c.kind, c.data, this.i18n.lang() === 'ar') : '';
  }

  protected verb(c: RuleChange): string {
    if (c.action === 'add') return this.i18n.t('إضافة', 'Added');
    if (c.action === 'remove') return this.i18n.t('حذف', 'Removed');
    return this.i18n.t('مراجعة', 'Reviewed');
  }

  protected bracketRows(t: AdminRuleEntry): { range: string; rate: string }[] {
    const list = (t.data['brackets'] as { upTo: number | null; rate: number }[]) ?? [];
    let prev = 0;
    return list.map((b) => {
      const range = b.upTo === null ? this.i18n.t(`أكثر من ${fmt(prev)}`, `Above ${fmt(prev)}`) : prev === 0 ? this.i18n.t(`حتى ${fmt(b.upTo)}`, `Up to ${fmt(b.upTo)}`) : ltr(`${fmt(prev)} – ${fmt(b.upTo)}`);
      if (b.upTo !== null) prev = b.upTo;
      return { range, rate: `${fmt(toPct(b.rate))}%` };
    });
  }

  protected unit(f: FieldDef): string {
    if (f.unit === 'egp') return this.i18n.t('(ج)', '(EGP)');
    if (f.unit === 'pct') return '(%)';
    return '';
  }

  protected diff(n: number): string {
    const r = Math.round(n * 100) / 100;
    return r === 0 ? '—' : `${r > 0 ? '+' : ''}${fmt(r)}`;
  }

  protected openAdd(): void {
    this.d = this.blank('minimumWage');
    this.fields.set(KINDS.minimumWage.fields);
    this.preview.set(null);
    this.formError.set(null);
    this.dialog().nativeElement.showModal();
  }

  protected setKind(k: RuleKind): void {
    this.d = { ...this.blank(k), from: this.d.from, note: this.d.note };
    this.fields.set(KINDS[k].fields);
    this.stale();
  }

  protected addBracket(): void {
    const b = this.d.brackets;
    b.splice(b.length - 1, 0, { upTo: null, rate: null });
    this.stale();
  }

  protected dropBracket(i: number): void {
    this.d.brackets.splice(i, 1);
    this.stale();
  }

  /** Any edit after a preview means it has to be tried again before saving. */
  protected stale(): void {
    if (this.preview()) this.preview.set(null);
    this.formError.set(null);
  }

  protected async runPreview(): Promise<void> {
    const body = this.build();
    if (!body) return;
    this.busy.set(true);
    try {
      this.preview.set(await this.api.post<RulePreview>('/admin/rules/EG/preview', { kind: body.kind, from: body.from, data: body.data }));
    } catch (err) {
      this.formError.set(errorMessage(err));
    } finally {
      this.busy.set(false);
    }
  }

  protected async save(): Promise<void> {
    const body = this.build();
    if (!body || !this.preview()) return;
    if (body.source.length < 5) {
      this.formError.set(this.i18n.t('اكتب المصدر: رقم القانون أو القرار أو بيان الهيئة', 'Enter the source: the law, decree or authority statement'));
      return;
    }
    this.busy.set(true);
    try {
      await this.api.post('/admin/rules/EG', body);
      this.dialog().nativeElement.close();
      this.pack.reload();
    } catch (err) {
      this.formError.set(errorMessage(err));
    } finally {
      this.busy.set(false);
    }
  }

  protected async review(e: AdminRuleEntry): Promise<void> {
    const note = prompt(this.i18n.t(`من راجع ${this.label(e.kind)}؟ (اسم المحامي أو المحاسب، أو رقم المرجع)`, `Who confirmed ${this.label(e.kind)}? (lawyer or accountant, or a reference)`));
    if (note === null) return;
    await this.act(() => this.api.post(`/admin/rules/EG/${e.kind}/${e.from}/review`, { note }));
  }

  protected async remove(e: AdminRuleEntry): Promise<void> {
    if (!confirm(this.i18n.t(`حذف ${this.label(e.kind)} المجدولة من ${e.from}؟ ستبقى القيمة الحالية سارية.`, `Remove the scheduled ${this.label(e.kind)} from ${e.from}? The current value stays in force.`))) return;
    await this.act(() => this.api.delete(`/admin/rules/EG/${e.kind}/${e.from}`));
  }

  protected message(e: unknown): string {
    return errorMessage(e);
  }

  private async act(fn: () => Promise<unknown>): Promise<void> {
    this.actionError.set(null);
    try {
      await fn();
      this.pack.reload();
    } catch (err) {
      this.actionError.set(errorMessage(err));
    }
  }

  /** A new draft, prefilled from the newest entry of that kind so only the changed figure needs typing. */
  private blank(kind: RuleKind): Draft {
    const latest = (this.pack.value()?.entries ?? []).filter((e) => e.kind === kind).at(-1);
    const values: Record<string, number | null> = {};
    for (const f of KINDS[kind].fields) {
      const v = latest?.data[f.key];
      values[f.key] = v === undefined ? null : f.unit === 'pct' ? toPct(v) : Number(v);
    }
    const brackets = ((latest?.data['brackets'] as { upTo: number | null; rate: number }[] | undefined) ?? [
      { upTo: 40000, rate: 0 },
      { upTo: null, rate: 0.1 },
    ]).map((b) => ({ upTo: b.upTo, rate: toPct(b.rate) }));
    return { kind, from: nextMonth(), values, brackets, source: '', needsReview: false, note: '' };
  }

  /** The request body, with percentages turned back into shares. */
  private build(): { kind: RuleKind; from: string; data: Record<string, unknown>; source: string; needsReview: boolean; note?: string } | null {
    const d = this.d;
    const data: Record<string, unknown> = {};
    for (const f of KINDS[d.kind].fields) {
      const v = d.values[f.key];
      if (v === null || v === undefined || Number.isNaN(Number(v))) {
        this.formError.set(this.i18n.t(`اكتب ${f.ar}`, `Enter ${f.en}`));
        return null;
      }
      data[f.key] = f.unit === 'pct' ? fromPct(Number(v)) : Number(v);
    }
    if (d.kind === 'incomeTax') {
      if (d.brackets.some((b, i) => b.rate === null || (i < d.brackets.length - 1 && b.upTo === null))) {
        this.formError.set(this.i18n.t('أكمل كل الشرائح', 'Fill in every bracket'));
        return null;
      }
      data['brackets'] = d.brackets.map((b, i) => ({ upTo: i === d.brackets.length - 1 ? null : Number(b.upTo), rate: fromPct(Number(b.rate)) }));
    }
    if (!d.from) {
      this.formError.set(this.i18n.t('اختر التاريخ', 'Pick the date'));
      return null;
    }
    return { kind: d.kind, from: d.from, data, source: d.source.trim(), needsReview: d.needsReview, ...(d.note.trim() ? { note: d.note.trim() } : {}) };
  }
}
