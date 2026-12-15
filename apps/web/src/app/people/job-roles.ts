import { ChangeDetectionStrategy, Component, ElementRef, computed, inject, resource, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api, errorMessage } from '../core/api';
import { I18n, TPipe } from '../core/i18n';
import type { Employee } from '../core/models';
import { FIELD_TYPES, ROLE_COLORS, type FieldType, type JobRole, type ReportField } from '../core/reports';

interface Draft {
  id: string | null;
  name: string;
  nameEn: string;
  description: string;
  color: string;
  fields: ReportField[];
}

const empty = (): Draft => ({ id: null, name: '', nameEn: '', description: '', color: 'teal', fields: [] });

/** The company's job roles (developer, content writer…): who has them and what their daily report asks. */
@Component({
  selector: 'app-job-roles',
  imports: [FormsModule, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <header class="page-header">
        <div>
          <h1 class="h1">{{ 'الأدوار الوظيفية' | t: 'Job roles' }}</h1>
          <p class="muted">
            {{ 'مثل مطوّر أو كاتب محتوى. يمكن لكل دور إضافة أسئلة لتقرير الموظف اليومي. الدور هنا ليس صلاحية دخول.' | t: 'Such as developer or content writer. Each role can add questions to its people’s daily report. A job role is not a sign-in permission.' }}
          </p>
        </div>
        <button class="btn primary" type="button" (click)="openEdit()">{{ '+ دور جديد' | t: '+ New role' }}</button>
      </header>

      @if (error()) { <div class="alert danger" role="alert">{{ error() }}</div> }

      @if (roles.error(); as e) {
        <div class="alert danger" role="alert">{{ message(e) }}</div>
      } @else if (!roles.hasValue()) {
        <div class="skeleton" style="height: 160px"></div>
      } @else {
        <div class="grid">
          @for (r of roles.value(); track r.id) {
            <section class="card role">
              <div class="role-head">
                <span class="dot" [style.background]="color(r.color).fg"></span>
                <h2 class="h3">{{ i18n.lang() === 'en' && r.nameEn ? r.nameEn : r.name }}</h2>
                <span class="grow"></span>
                <button class="btn sm" type="button" (click)="openEdit(r)">{{ 'تعديل' | t: 'Edit' }}</button>
              </div>
              @if (r.description) { <p class="muted small">{{ r.description }}</p> }

              <div class="label">{{ 'أسئلة التقرير اليومي' | t: 'Daily report questions' }}</div>
              @if (r.reportFields.length) {
                <ul class="fields">
                  @for (f of r.reportFields; track f.key) {
                    <li>{{ i18n.lang() === 'en' && f.labelEn ? f.labelEn : f.label }} <span class="muted small">· {{ typeLabel(f.type) }}@if (f.required) { · {{ 'إجباري' | t: 'required' }} }</span></li>
                  }
                </ul>
              } @else {
                <p class="muted small">{{ 'الملخص العادي فقط.' | t: 'Just the usual summary.' }}</p>
              }

              <div class="label">{{ i18n.t('الموظفين (' + r.members.length + ')', 'People (' + r.members.length + ')') }}</div>
              <div class="chips">
                @for (m of r.members; track m.id) {
                  <span class="chip-static" [style.background]="color(r.color).bg" [style.color]="color(r.color).fg">{{ m.fullName }}</span>
                } @empty {
                  <span class="muted small">{{ 'لا يوجد أحد بعد' | t: 'Nobody yet' }}</span>
                }
              </div>
              <button class="btn sm" type="button" (click)="openMembers(r)">{{ 'اختر الموظفين' | t: 'Choose people' }}</button>
            </section>
          } @empty {
            <div class="card empty">{{ 'لا توجد أدوار. ابدأ بدور مثل «مطوّر» أو «كاتب محتوى».' | t: 'No roles yet. Start with one like “Developer” or “Content writer”.' }}</div>
          }
        </div>
      }
    </div>

    <dialog #editDialog class="card dialog">
      <form (ngSubmit)="save()" class="form">
        <h2 class="h3">{{ (draft().id ? 'تعديل الدور' : 'دور جديد') | t: (draft().id ? 'Edit role' : 'New role') }}</h2>
        <div class="form-grid">
          <label class="field"><span class="label">{{ 'الاسم' | t: 'Name' }}</span><input class="input" name="name" required minlength="2" [(ngModel)]="draft().name" /></label>
          <label class="field"><span class="label">{{ 'الاسم بالإنجليزية' | t: 'English name' }}</span><input class="input ltr" name="nameEn" [(ngModel)]="draft().nameEn" /></label>
        </div>
        <label class="field"><span class="label">{{ 'وصف' | t: 'Description' }}</span><input class="input" name="description" [(ngModel)]="draft().description" /></label>
        <div class="field">
          <span class="label">{{ 'اللون' | t: 'Colour' }}</span>
          <div class="colors">
            @for (c of colors; track c) {
              <button type="button" class="swatch" [style.background]="color(c).fg" [attr.aria-pressed]="draft().color === c" [attr.aria-label]="c" (click)="draft().color = c"></button>
            }
          </div>
        </div>

        <div class="field">
          <span class="label">{{ 'أسئلة إضافية في التقرير اليومي' | t: 'Extra questions in the daily report' }}</span>
          @for (f of draft().fields; track $index; let i = $index) {
            <div class="field-row">
              <input class="input" [name]="'fl' + i" required [(ngModel)]="f.label" [placeholder]="'مثلًا: المقالات المكتوبة' | t: 'e.g. Articles written'" />
              <select class="input" [name]="'ft' + i" [(ngModel)]="f.type">
                @for (t of types; track t[0]) { <option [value]="t[0]">{{ i18n.t(t[1], t[2]) }}</option> }
              </select>
              <label class="check"><input type="checkbox" [name]="'fr' + i" [(ngModel)]="f.required" />{{ 'إجباري' | t: 'Required' }}</label>
              <button type="button" class="btn sm" (click)="removeField(i)" [attr.aria-label]="'حذف' | t: 'Remove'">✕</button>
            </div>
          }
          @if (draft().fields.length < 10) {
            <button type="button" class="btn sm" (click)="addField()">{{ '+ سؤال' | t: '+ Question' }}</button>
          }
        </div>

        <div class="form-actions">
          <button class="btn primary" type="submit" [disabled]="busy()">{{ 'حفظ' | t: 'Save' }}</button>
          <button class="btn" type="button" (click)="editDialog.close()">{{ 'إلغاء' | t: 'Cancel' }}</button>
          @if (draft().id) {
            <span class="grow"></span>
            <button class="btn ghost-danger" type="button" (click)="remove()" [disabled]="busy()">{{ 'حذف الدور' | t: 'Delete role' }}</button>
          }
        </div>
      </form>
    </dialog>

    <dialog #membersDialog class="card dialog">
      <h2 class="h3">{{ i18n.t('من يعمل في «' + (membersRole()?.name ?? '') + '»؟', 'Who works as “' + (membersRole()?.name ?? '') + '”?') }}</h2>
      <input class="input" type="search" [placeholder]="'ابحث بالاسم' | t: 'Search by name'" [value]="q()" (input)="q.set($any($event.target).value)" />
      <div class="people">
        @for (e of filteredEmployees(); track e.id) {
          <label class="check person-row">
            <input type="checkbox" [checked]="picked().has(e.id)" (change)="toggle(e.id)" />
            <span>{{ e.fullName }}</span>
            <span class="muted small">{{ e.jobTitle ?? '' }}</span>
          </label>
        }
      </div>
      <div class="form-actions">
        <button class="btn primary" type="button" (click)="saveMembers()" [disabled]="busy()">{{ i18n.t('حفظ (' + picked().size + ')', 'Save (' + picked().size + ')') }}</button>
        <button class="btn" type="button" (click)="membersDialog.close()">{{ 'إلغاء' | t: 'Cancel' }}</button>
      </div>
    </dialog>
  `,
  styles: `
    .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: 16px; }
    .role { display: flex; flex-direction: column; gap: 8px; }
    .role-head { display: flex; align-items: center; gap: 10px; }
    .dot { width: 12px; height: 12px; border-radius: 50%; }
    .grow { flex-grow: 1; }
    .label { font-size: 12px; color: var(--ink-muted); font-weight: 600; margin-top: 6px; }
    .fields { margin: 0; padding-inline-start: 18px; font-size: 14px; }
    .small { font-size: 12px; }
    .chip-static { display: inline-flex; padding: 3px 10px; border-radius: 999px; font-size: 13px; font-weight: 600; }
    .empty { text-align: center; color: var(--ink-muted); padding: 32px; }
    .dialog { border: 1px solid var(--line); box-shadow: var(--shadow-pop); color: var(--ink); width: min(640px, calc(100vw - 32px)); padding: 20px; }
    .dialog::backdrop { background: rgba(14, 22, 38, 0.5); }
    .form { display: flex; flex-direction: column; gap: 12px; }
    .colors { display: flex; gap: 8px; }
    .swatch { width: 28px; height: 28px; border-radius: 50%; border: 3px solid transparent; cursor: pointer; }
    .swatch[aria-pressed='true'] { border-color: var(--ink); }
    .field-row { display: grid; grid-template-columns: 1fr 110px auto auto; gap: 8px; align-items: center; margin-bottom: 8px; }
    .people { max-height: 340px; overflow-y: auto; display: flex; flex-direction: column; gap: 2px; margin: 12px 0; }
    .person-row { display: flex; gap: 10px; align-items: center; padding: 6px 4px; border-radius: 8px; }
    .person-row:hover { background: var(--surface-sunken); }
    .form-actions { display: flex; gap: 8px; align-items: center; }
    .ltr { direction: ltr; }
  `,
})
export class JobRoles {
  private readonly api = inject(Api);
  protected readonly i18n = inject(I18n);
  protected readonly editDialog = viewChild.required<ElementRef<HTMLDialogElement>>('editDialog');
  protected readonly membersDialog = viewChild.required<ElementRef<HTMLDialogElement>>('membersDialog');

  protected readonly roles = resource({ loader: () => this.api.get<JobRole[]>('/job-roles') });
  protected readonly employees = resource({ loader: () => this.api.get<Employee[]>('/employees') });
  protected readonly draft = signal<Draft>(empty());
  protected readonly membersRole = signal<JobRole | null>(null);
  protected readonly picked = signal<Set<string>>(new Set());
  protected readonly q = signal('');
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly colors = Object.keys(ROLE_COLORS);
  protected readonly types = FIELD_TYPES;

  protected readonly filteredEmployees = computed(() => {
    const q = this.q().trim().toLowerCase();
    const all = (this.employees.value() ?? []).filter((e) => e.status === 'active');
    return q ? all.filter((e) => e.fullName.toLowerCase().includes(q)) : all;
  });

  protected color(c: string) {
    return ROLE_COLORS[c] ?? ROLE_COLORS['teal']!;
  }

  protected typeLabel(t: FieldType): string {
    const x = FIELD_TYPES.find((f) => f[0] === t)!;
    return this.i18n.t(x[1], x[2]);
  }

  protected openEdit(r?: JobRole): void {
    this.error.set(null);
    this.draft.set(
      r
        ? { id: r.id, name: r.name, nameEn: r.nameEn ?? '', description: r.description ?? '', color: r.color, fields: r.reportFields.map((f) => ({ ...f })) }
        : empty(),
    );
    this.editDialog().nativeElement.showModal();
  }

  protected addField(): void {
    this.draft.update((d) => ({ ...d, fields: [...d.fields, { label: '', labelEn: null, type: 'text', required: false }] }));
  }

  protected removeField(i: number): void {
    this.draft.update((d) => ({ ...d, fields: d.fields.filter((_, j) => j !== i) }));
  }

  private async run(fn: () => Promise<unknown>): Promise<boolean> {
    this.busy.set(true);
    this.error.set(null);
    try {
      await fn();
      this.roles.reload();
      return true;
    } catch (err) {
      this.error.set(errorMessage(err));
      return false;
    } finally {
      this.busy.set(false);
    }
  }

  protected async save(): Promise<void> {
    const d = this.draft();
    const body = {
      name: d.name.trim(),
      nameEn: d.nameEn.trim(),
      description: d.description.trim(),
      color: d.color,
      reportFields: d.fields.map((f) => ({ ...(f.key ? { key: f.key } : {}), label: f.label.trim(), type: f.type, required: !!f.required, ...(f.labelEn ? { labelEn: f.labelEn } : {}) })),
    };
    const ok = await this.run(() => (d.id ? this.api.patch(`/job-roles/${d.id}`, body) : this.api.post('/job-roles', body)));
    if (ok) this.editDialog().nativeElement.close();
  }

  protected async remove(): Promise<void> {
    const d = this.draft();
    if (!d.id || !confirm(this.i18n.t(`حذف دور «${d.name}»؟ تبقى التقارير المكتوبة كما هي.`, `Delete “${d.name}”? Reports already written stay as they are.`))) return;
    const ok = await this.run(() => this.api.delete(`/job-roles/${d.id}`));
    if (ok) this.editDialog().nativeElement.close();
  }

  protected openMembers(r: JobRole): void {
    this.error.set(null);
    this.q.set('');
    this.membersRole.set(r);
    this.picked.set(new Set(r.members.map((m) => m.id)));
    this.membersDialog().nativeElement.showModal();
  }

  protected toggle(id: string): void {
    this.picked.update((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  }

  protected async saveMembers(): Promise<void> {
    const r = this.membersRole();
    if (!r) return;
    const ok = await this.run(() => this.api.put(`/job-roles/${r.id}/members`, { employeeIds: [...this.picked()] }));
    if (ok) this.membersDialog().nativeElement.close();
  }

  protected message(e: unknown): string {
    return errorMessage(e);
  }
}
