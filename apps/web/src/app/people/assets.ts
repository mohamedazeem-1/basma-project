import { ChangeDetectionStrategy, Component, ElementRef, computed, inject, resource, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Api, errorMessage } from '../core/api';
import { DatePipe, I18n, MoneyPipe, TPipe } from '../core/i18n';
import { ASSET_CATEGORY, RETURN_CONDITION } from '../core/labels';
import type { Asset, AssetCategory, Employee } from '../core/models';

type Filter = 'all' | 'held' | 'free' | 'unconfirmed';

/** Company assets (laptops, phones, cars, keys…) and who holds each one. */
@Component({
  selector: 'app-assets',
  imports: [FormsModule, RouterLink, TPipe, DatePipe, MoneyPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <header class="page-header">
        <div class="titles">
          <h1 class="h1">{{ 'العهد' | t: 'Assets' }}</h1>
          <span class="caption">{{ 'تسليم واستلام العُهد، ويؤكد الموظف الاستلام من التطبيق' | t: 'Hand assets over and take them back; employees confirm receipt in the app' }}</span>
        </div>
        <div class="actions"><button class="btn primary" type="button" (click)="openNew()">{{ '+ عهدة' | t: '+ Asset' }}</button></div>
      </header>

      @if (error()) { <div class="alert danger" role="alert">{{ error() }}</div> }

      <section class="card">
        <div class="toolbar">
          <div class="chips" role="group">
            @for (f of filters; track f[0]) {
              <button class="chip" type="button" [attr.aria-pressed]="filter() === f[0]" (click)="filter.set(f[0])">{{ i18n.t(f[1], f[2]) }}</button>
            }
          </div>
        </div>
        <div class="table-wrap">
          <table class="table">
            <thead><tr>
              <th>{{ 'العهدة' | t: 'Asset' }}</th>
              <th>{{ 'النوع' | t: 'Type' }}</th>
              <th class="end">{{ 'القيمة' | t: 'Value' }}</th>
              <th>{{ 'مع من' | t: 'Held by' }}</th>
              <th></th>
            </tr></thead>
            <tbody>
              @for (a of rows(); track a.id) {
                <tr [class.muted]="a.retired">
                  <td><strong>{{ a.name }}</strong> @if (a.serial) { <div class="caption ltr-inline">{{ a.serial }}</div> }</td>
                  <td>{{ category(a.category) }}</td>
                  <td class="end">{{ a.value === null ? '—' : (a.value | money) }}</td>
                  <td>
                    @if (a.holder; as h) {
                      <a [routerLink]="['/app/employees', h.employeeId]">{{ h.employeeName }}</a>
                      <div class="caption">{{ 'من' | t: 'Since' }} {{ h.assignedOn | d: 'date' }}
                        @if (h.acknowledgedAt) { · <span class="ok">{{ 'أكّد الاستلام' | t: 'Confirmed' }}</span> } @else { · <span class="warn">{{ 'لم يؤكد بعد' | t: 'Not confirmed yet' }}</span> }
                      </div>
                    } @else if (a.retired) {
                      <span class="badge">{{ 'خارج الخدمة' | t: 'Retired' }}</span>
                    } @else {
                      <span class="caption">{{ 'في المخزن' | t: 'In store' }}</span>
                    }
                  </td>
                  <td class="end actions-cell">
                    @if (a.holder) {
                      <button class="btn sm" type="button" (click)="openReturn(a)">{{ 'استلمها' | t: 'Take back' }}</button>
                    } @else if (!a.retired) {
                      <button class="btn sm" type="button" (click)="openAssign(a)">{{ 'سلّمها' | t: 'Hand over' }}</button>
                      <button class="btn ghost sm" type="button" (click)="retire(a)">{{ 'خارج الخدمة' | t: 'Retire' }}</button>
                    }
                  </td>
                </tr>
              } @empty {
                <tr><td colspan="5" class="empty">{{ list.isLoading() ? ('جارٍ التحميل…' | t: 'Loading…') : ('لا توجد عُهد' | t: 'No assets') }}</td></tr>
              }
            </tbody>
          </table>
        </div>
      </section>
    </div>

    <dialog #newDialog class="card dialog">
      <form (ngSubmit)="create()" #nf="ngForm">
        <h2 class="h3">{{ 'عهدة جديدة' | t: 'New asset' }}</h2>
        <label class="field"><span class="label">{{ 'الاسم' | t: 'Name' }}</span><input class="input" name="n" required minlength="2" maxlength="120" [(ngModel)]="draft.name" [placeholder]="'مثلًا: لابتوب Dell Latitude' | t: 'e.g. Dell Latitude laptop'" /></label>
        <div class="form-grid">
          <label class="field"><span class="label">{{ 'النوع' | t: 'Type' }}</span>
            <select class="input" name="c" [(ngModel)]="draft.category">@for (c of categories; track c) { <option [value]="c">{{ category(c) }}</option> }</select>
          </label>
          <label class="field"><span class="label">{{ 'السيريال / اللوحة' | t: 'Serial / plate' }}</span><input class="input ltr" name="s" maxlength="120" [(ngModel)]="draft.serial" /></label>
          <label class="field"><span class="label">{{ 'القيمة (ج.م)' | t: 'Value (EGP)' }}</span><input class="input ltr" type="number" min="0" step="0.01" name="v" [(ngModel)]="draft.value" /></label>
        </div>
        @if (formError()) { <div class="alert danger" role="alert">{{ formError() }}</div> }
        <div class="row-end">
          <button class="btn" type="button" (click)="newDialog.close()">{{ 'إلغاء' | t: 'Cancel' }}</button>
          <button class="btn primary" type="submit" [disabled]="busy() || nf.invalid">{{ 'حفظ' | t: 'Save' }}</button>
        </div>
      </form>
    </dialog>

    <dialog #assignDialog class="card dialog">
      <form (ngSubmit)="assign()" #af="ngForm">
        <h2 class="h3">{{ 'تسليم' | t: 'Hand over' }} {{ current()?.name }}</h2>
        <label class="field"><span class="label">{{ 'الموظف' | t: 'Employee' }}</span>
          <select class="input" name="e" required [(ngModel)]="handover.employeeId">
            <option value="" disabled>{{ 'اختر' | t: 'Choose' }}</option>
            @for (e of active(); track e.id) { <option [value]="e.id">{{ e.fullName }} · {{ e.code }}</option> }
          </select>
        </label>
        <div class="form-grid">
          <label class="field"><span class="label">{{ 'تاريخ التسليم' | t: 'Date' }}</span><input class="input" type="date" name="d" required [(ngModel)]="handover.assignedOn" /></label>
          <label class="field"><span class="label">{{ 'الحالة وقت التسليم' | t: 'Condition' }}</span><input class="input" name="cond" maxlength="300" [(ngModel)]="handover.condition" [placeholder]="'جديدة' | t: 'New'" /></label>
        </div>
        @if (formError()) { <div class="alert danger" role="alert">{{ formError() }}</div> }
        <div class="row-end">
          <button class="btn" type="button" (click)="assignDialog.close()">{{ 'إلغاء' | t: 'Cancel' }}</button>
          <button class="btn primary" type="submit" [disabled]="busy() || af.invalid">{{ 'سلّم' | t: 'Hand over' }}</button>
        </div>
      </form>
    </dialog>

    <dialog #returnDialog class="card dialog">
      <form (ngSubmit)="takeBack()" #rf="ngForm">
        <h2 class="h3">{{ 'استلام' | t: 'Take back' }} {{ current()?.name }} {{ 'من' | t: 'from' }} {{ current()?.holder?.employeeName }}</h2>
        <div class="form-grid">
          <label class="field"><span class="label">{{ 'تاريخ الاستلام' | t: 'Date' }}</span><input class="input" type="date" name="rd" required [(ngModel)]="giveBack.returnedOn" /></label>
          <label class="field"><span class="label">{{ 'الحالة' | t: 'Condition' }}</span>
            <select class="input" name="rc" [(ngModel)]="giveBack.condition">@for (c of conditions; track c) { <option [value]="c">{{ condition(c) }}</option> }</select>
          </label>
        </div>
        <label class="field"><span class="label">{{ 'ملاحظة' | t: 'Note' }}</span><input class="input" name="rn" maxlength="300" [(ngModel)]="giveBack.note" /></label>
        @if (formError()) { <div class="alert danger" role="alert">{{ formError() }}</div> }
        <div class="row-end">
          <button class="btn" type="button" (click)="returnDialog.close()">{{ 'إلغاء' | t: 'Cancel' }}</button>
          <button class="btn primary" type="submit" [disabled]="busy() || rf.invalid">{{ 'استلم' | t: 'Take back' }}</button>
        </div>
      </form>
    </dialog>
  `,
  styles: `
    .muted td { opacity: 0.6; }
    .ok { color: var(--success); }
    .warn { color: var(--warning); }
    .ltr-inline { direction: ltr; unicode-bidi: embed; }
    .actions-cell { white-space: nowrap; }
    .actions-cell .btn + .btn { margin-inline-start: 6px; }
    .dialog { border: 1px solid var(--line); box-shadow: var(--shadow-pop); color: var(--ink); width: min(560px, calc(100vw - 32px)); padding: 20px; }
    .dialog::backdrop { background: rgba(14, 22, 38, 0.5); }
    form { display: flex; flex-direction: column; gap: 14px; }
  `,
})
export class Assets {
  private readonly api = inject(Api);
  protected readonly i18n = inject(I18n);

  protected readonly categories = Object.keys(ASSET_CATEGORY) as AssetCategory[];
  protected readonly conditions = ['good', 'damaged', 'lost'] as const;
  protected readonly filters: Array<[Filter, string, string]> = [
    ['all', 'الكل', 'All'],
    ['held', 'مع موظفين', 'Handed over'],
    ['unconfirmed', 'بانتظار التأكيد', 'Awaiting confirmation'],
    ['free', 'في المخزن', 'In store'],
  ];
  protected readonly filter = signal<Filter>('all');
  protected readonly list = resource({ loader: () => this.api.get<Asset[]>('/assets') });
  protected readonly rows = computed(() =>
    (this.list.value() ?? []).filter((a) => {
      const f = this.filter();
      if (f === 'held') return !!a.holder;
      if (f === 'unconfirmed') return !!a.holder && !a.holder.acknowledgedAt;
      if (f === 'free') return !a.holder && !a.retired;
      return true;
    }),
  );
  private readonly employees = resource({ loader: () => this.api.get<Employee[]>('/employees') });
  protected readonly active = computed(() => (this.employees.value() ?? []).filter((e) => e.status === 'active'));

  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly formError = signal<string | null>(null);
  protected readonly current = signal<Asset | null>(null);
  private readonly newDialog = viewChild.required<ElementRef<HTMLDialogElement>>('newDialog');
  private readonly assignDialog = viewChild.required<ElementRef<HTMLDialogElement>>('assignDialog');
  private readonly returnDialog = viewChild.required<ElementRef<HTMLDialogElement>>('returnDialog');

  private today = () => new Date().toISOString().slice(0, 10);
  protected draft = { name: '', category: 'laptop' as AssetCategory, serial: '', value: null as number | null };
  protected handover = { employeeId: '', assignedOn: this.today(), condition: '' };
  protected giveBack = { returnedOn: this.today(), condition: 'good' as 'good' | 'damaged' | 'lost', note: '' };

  protected category(c: AssetCategory): string {
    return this.i18n.t(...ASSET_CATEGORY[c]);
  }

  protected condition(c: 'good' | 'damaged' | 'lost'): string {
    return this.i18n.t(...RETURN_CONDITION[c]);
  }

  protected openNew(): void {
    this.draft = { name: '', category: 'laptop', serial: '', value: null };
    this.formError.set(null);
    this.newDialog().nativeElement.showModal();
  }

  protected openAssign(a: Asset): void {
    this.current.set(a);
    this.handover = { employeeId: '', assignedOn: this.today(), condition: '' };
    this.formError.set(null);
    this.assignDialog().nativeElement.showModal();
  }

  protected openReturn(a: Asset): void {
    this.current.set(a);
    this.giveBack = { returnedOn: this.today(), condition: 'good', note: '' };
    this.formError.set(null);
    this.returnDialog().nativeElement.showModal();
  }

  protected create(): Promise<void> {
    const d = this.draft;
    return this.save(this.newDialog(), () =>
      this.api.post('/assets', { name: d.name, category: d.category, ...(d.serial ? { serial: d.serial } : {}), ...(d.value !== null && (d.value as unknown) !== '' ? { value: Number(d.value) } : {}) }),
    );
  }

  protected assign(): Promise<void> {
    const h = this.handover;
    return this.save(this.assignDialog(), () =>
      this.api.post(`/assets/${this.current()!.id}/assign`, { employeeId: h.employeeId, assignedOn: h.assignedOn, ...(h.condition ? { condition: h.condition } : {}) }),
    );
  }

  protected takeBack(): Promise<void> {
    const g = this.giveBack;
    return this.save(this.returnDialog(), () =>
      this.api.post(`/assets/${this.current()!.id}/return`, { returnedOn: g.returnedOn, condition: g.condition, ...(g.note ? { note: g.note } : {}) }),
    );
  }

  protected async retire(a: Asset): Promise<void> {
    if (!confirm(this.i18n.t(`إخراج "${a.name}" من الخدمة؟`, `Retire "${a.name}"?`))) return;
    this.error.set(null);
    try {
      await this.api.patch(`/assets/${a.id}`, { retired: true });
      this.list.reload();
    } catch (err) {
      this.error.set(errorMessage(err));
    }
  }

  private async save(dialog: ElementRef<HTMLDialogElement>, fn: () => Promise<unknown>): Promise<void> {
    this.busy.set(true);
    this.formError.set(null);
    try {
      await fn();
      dialog.nativeElement.close();
      this.list.reload();
    } catch (err) {
      this.formError.set(errorMessage(err));
    } finally {
      this.busy.set(false);
    }
  }
}
