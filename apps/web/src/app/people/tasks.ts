import { ChangeDetectionStrategy, Component, computed, ElementRef, inject, resource, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api, errorMessage } from '../core/api';
import { Auth } from '../core/auth';
import { DatePipe, I18n, InitialsPipe, TPipe } from '../core/i18n';
import { nextMoves, TASK_STATUS, type Task, type TaskDetail, type TaskOptions, type TaskPriority, type TaskStatus } from '../core/tasks';

type Scope = 'mine' | 'team';

/** Tasks: managers give work to their people, and it moves across the board until it is accepted. */
@Component({
  selector: 'app-tasks',
  imports: [FormsModule, TPipe, DatePipe, InitialsPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <header class="page-header">
        <div class="titles">
          <h1 class="h1">{{ 'المهام' | t: 'Tasks' }}</h1>
          <span class="caption">{{ summary() }}</span>
        </div>
        @if (lead() || hasOwn()) {
          <div class="actions">
            <button class="btn primary" type="button" (click)="openForm(null)">{{ (lead() ? '+ مهمة جديدة' : '+ مهمة لي') | t: (lead() ? '+ New task' : '+ Task for me') }}</button>
          </div>
        }
      </header>

      @if (lead() && hasOwn()) {
        <nav class="tabs" role="tablist">
          <button role="tab" [attr.aria-selected]="scope() === 'team'" (click)="setScope('team')">{{ (isHr() ? 'كل الموظفين' : 'فريقي') | t: (isHr() ? 'Everyone' : 'My team') }}</button>
          <button role="tab" [attr.aria-selected]="scope() === 'mine'" (click)="setScope('mine')">{{ 'مهامي' | t: 'My tasks' }}</button>
        </nav>
      }

      @if (all().length) {
        <div class="filters">
          @if (scope() === 'team') {
            <select class="input" [attr.aria-label]="'الموظف' | t: 'Employee'" [value]="person()" (change)="person.set($any($event.target).value)">
              <option value="">{{ 'كل الموظفين' | t: 'All employees' }}</option>
              @for (p of people(); track p[0]) { <option [value]="p[0]">{{ p[1] }}</option> }
            </select>
          }
          @if (projects().length) {
            <select class="input" [attr.aria-label]="'المشروع' | t: 'Project'" [value]="project()" (change)="project.set($any($event.target).value)">
              <option value="">{{ 'كل المواقع والمشاريع' | t: 'All projects' }}</option>
              @for (p of projects(); track p) { <option [value]="p">{{ p }}</option> }
            </select>
          }
        </div>
      }

      @if (list.error(); as e) {
        <div class="alert danger" role="alert">{{ message(e) }}</div>
      } @else if (!list.hasValue()) {
        <div class="skeleton" style="height: 260px"></div>
      } @else if (!all().length) {
        <section class="card"><div class="empty">
          {{ lead() && scope() === 'team'
            ? i18n.t('لا توجد مهام بعد. اضغط «مهمة جديدة» واختر الموظف والموقع أو المشروع.', 'No tasks yet. Press “New task” and pick the employee and the project.')
            : i18n.t('لا توجد مهام لديك حاليًا.', 'You have no tasks right now.') }}
        </div></section>
      } @else {
        <div class="board">
          @for (c of columns(); track c.status) {
            <section class="col" [class.blank]="!c.tasks.length" [attr.aria-label]="c.ar | t: c.en">
              <h2><span class="dot" [class]="c.status"></span>{{ c.ar | t: c.en }} <span class="n">{{ c.tasks.length }}</span></h2>
              @for (t of c.tasks; track t.id) {
                <button type="button" class="task" [class.late]="late(t)" (click)="open(t)">
                  @if (t.project) { <span class="project">{{ t.project }}</span> }
                  <span class="title">{{ t.title }}</span>
                  <span class="foot">
                    @if (scope() === 'team') { <span class="avatar sm">{{ t.employeeName | initials }}</span><span>{{ t.employeeName }}</span> }
                    @if (t.priority === 'high' && t.status !== 'done') { <span class="badge danger">{{ 'مستعجل' | t: 'Urgent' }}</span> }
                    @if (t.status === 'done') { <span>{{ t.finishedAt | d: 'day' }}</span> }
                    @else if (t.dueDate) { <span [class.warn]="late(t)">{{ late(t) ? i18n.t('متأخر · ', 'Late · ') : '' }}{{ t.dueDate | d: 'day' }}</span> }
                    @if (t.comments) { <span>{{ i18n.t('تعليقات: ' + t.comments, 'Comments: ' + t.comments) }}</span> }
                  </span>
                </button>
              } @empty {
                <p class="none">{{ 'فارغ' | t: 'Nothing here' }}</p>
              }
            </section>
          }
        </div>
      }
    </div>

    <dialog #detailDialog class="card dialog" (close)="openId.set(null)">
      @if (detail.error(); as e) {
        <div class="alert danger">{{ message(e) }}</div>
        <button class="btn" type="button" (click)="closeDetail()">{{ 'إغلاق' | t: 'Close' }}</button>
      } @else if (detail.value(); as t) {
        <div class="head">
          <h2 class="h3">{{ t.title }}</h2>
          <button class="btn ghost sm" type="button" (click)="closeDetail()">{{ 'إغلاق' | t: 'Close' }}</button>
        </div>
        <dl class="facts">
          <dt>{{ 'الموظف' | t: 'Employee' }}</dt><dd>{{ t.employeeName }}</dd>
          @if (t.createdByName) { <dt>{{ 'طلبه' | t: 'Given by' }}</dt><dd>{{ t.createdByName }}</dd> }
          @if (t.project) { <dt>{{ 'الموقع / المشروع' | t: 'Website / project' }}</dt><dd>{{ t.project }}</dd> }
          @if (t.link) { <dt>{{ 'الرابط' | t: 'Link' }}</dt><dd><a class="ltr" [href]="t.link" target="_blank" rel="noopener noreferrer">{{ t.link }}</a></dd> }
          @if (t.dueDate) { <dt>{{ 'التسليم' | t: 'Due' }}</dt><dd [class.warn]="late(t)">{{ t.dueDate | d: 'long' }}</dd> }
          <dt>{{ 'الأولوية' | t: 'Priority' }}</dt><dd>{{ priority(t.priority) }}</dd>
          <dt>{{ 'الحالة' | t: 'Status' }}</dt><dd><b>{{ status(t.status) }}</b></dd>
        </dl>
        @if (t.details) { <p class="details">{{ t.details }}</p> }
        <div class="log">
          @for (e of t.events; track e.id) {
            <div class="event" [class.said]="e.body">
              <span class="caption">{{ e.by ?? '—' }}{{ e.kind === 'comment' ? '' : ' · ' + status(e.kind) }} · {{ e.at | d: 'day' }} {{ e.at | d: 'time' }}</span>
              @if (e.body) { <p>{{ e.body }}</p> }
            </div>
          }
        </div>
        <label class="field">
          <span class="label">{{ 'اكتب تعليقًا أو ملاحظة' | t: 'Write a comment or a note' }}</span>
          <textarea class="input" rows="2" maxlength="2000" [value]="note()" (input)="note.set($any($event.target).value)"></textarea>
        </label>
        @if (dialogError()) { <div class="alert danger" role="alert">{{ dialogError() }}</div> }
        <div class="form-actions">
          @for (m of moves(t); track m[0]) {
            <button class="btn" [class.primary]="m[3]" type="button" [disabled]="busy()" (click)="move(t, m[0])">{{ i18n.t(m[1], m[2]) }}</button>
          }
          <button class="btn" type="button" [disabled]="busy() || !note().trim()" (click)="comment(t)">{{ 'إرسال تعليق' | t: 'Send comment' }}</button>
          @if (t.canManage) {
            <span class="grow"></span>
            <button class="btn ghost sm" type="button" (click)="openForm(t)">{{ 'عدّل' | t: 'Edit' }}</button>
            <button class="btn ghost sm del" type="button" [disabled]="busy()" (click)="remove(t)">{{ (confirmDelete() ? 'هل أنت متأكد؟ احذفها' : 'حذف') | t: (confirmDelete() ? 'Sure? Delete it' : 'Delete') }}</button>
          }
        </div>
      } @else {
        <div class="skeleton" style="height: 200px"></div>
      }
    </dialog>

    <dialog #formDialog class="card dialog">
      <form (ngSubmit)="save()" #f="ngForm">
        <h2 class="h3">{{ (editing() ? 'تعديل المهمة' : 'مهمة جديدة') | t: (editing() ? 'Edit task' : 'New task') }}</h2>
        @if (lead()) {
          <label class="field"><span class="label">{{ 'لمن؟' | t: 'For whom?' }} *</span>
            <select class="input" name="employeeId" required [(ngModel)]="form.employeeId">
              <option value="" disabled>{{ 'اختر الموظف' | t: 'Pick an employee' }}</option>
              @for (p of options.value()?.people ?? []; track p.id) { <option [value]="p.id">{{ p.fullName }}{{ p.jobTitle ? ' · ' + p.jobTitle : '' }}</option> }
            </select>
          </label>
        }
        <label class="field"><span class="label">{{ 'ما المطلوب؟' | t: 'What needs doing?' }} *</span>
          <input class="input" name="title" required minlength="3" maxlength="200" [placeholder]="'مثلًا: تعديل صفحة الدفع' | t: 'e.g. Fix the checkout page'" [(ngModel)]="form.title" />
        </label>
        <div class="form-grid">
          <label class="field"><span class="label">{{ 'الموقع أو المشروع' | t: 'Website or project' }}</span>
            <input class="input" name="project" maxlength="120" list="task-projects" [(ngModel)]="form.project" />
            <datalist id="task-projects">@for (p of options.value()?.projects ?? []; track p) { <option [value]="p"></option> }</datalist>
          </label>
          <label class="field"><span class="label">{{ 'الرابط' | t: 'Link' }}</span>
            <input class="input ltr" name="link" maxlength="490" placeholder="https://" [(ngModel)]="form.link" />
          </label>
          <label class="field"><span class="label">{{ 'موعد التسليم' | t: 'Due date' }}</span>
            <input class="input" type="date" name="dueDate" [(ngModel)]="form.dueDate" />
          </label>
          <label class="field"><span class="label">{{ 'الأولوية' | t: 'Priority' }}</span>
            <select class="input" name="priority" [(ngModel)]="form.priority">
              @for (p of priorities; track p) { <option [value]="p">{{ priority(p) }}</option> }
            </select>
          </label>
        </div>
        <label class="field"><span class="label">{{ 'التفاصيل' | t: 'Details' }}</span>
          <textarea class="input" name="details" rows="4" maxlength="5000" [(ngModel)]="form.details"></textarea>
        </label>
        @if (dialogError()) { <div class="alert danger" role="alert">{{ dialogError() }}</div> }
        <div class="form-actions">
          <button class="btn primary" type="submit" [disabled]="busy() || f.invalid">{{ (editing() ? 'احفظ' : 'إضافة المهمة') | t: (editing() ? 'Save' : 'Add task') }}</button>
          <button class="btn ghost" type="button" (click)="closeForm()">{{ 'إلغاء' | t: 'Cancel' }}</button>
        </div>
      </form>
    </dialog>
  `,
  styles: `
    .filters { display: flex; gap: 10px; flex-wrap: wrap; .input { width: auto; min-width: 160px; } }
    .board { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 14px; align-items: start; }
    .col { background: var(--surface-sunken); border-radius: 16px; padding: 12px; display: flex; flex-direction: column; gap: 10px; min-width: 0; }
    .col h2 { font-size: 14px; font-weight: 700; margin: 0; display: flex; align-items: center; gap: 8px; }
    .n { color: var(--ink-muted); font-weight: 600; }
    .dot { width: 9px; height: 9px; border-radius: 50%; background: var(--ink-muted); &.doing { background: var(--accent-text); } &.review { background: var(--warning); } &.done { background: var(--success); } }
    .none { margin: 0; font-size: 13px; color: var(--ink-muted); }
    .task { font: inherit; color: inherit; text-align: start; cursor: pointer; background: var(--surface-card); border: 1px solid var(--line); border-radius: 12px; padding: 12px; display: flex; flex-direction: column; gap: 6px; min-width: 0; transition: border-color var(--dur) var(--ease-out); }
    .task:hover { border-color: var(--accent-text); }
    .task.late { border-inline-start: 3px solid var(--danger); }
    .project { font-size: 12px; font-weight: 600; color: var(--accent-text); overflow-wrap: anywhere; }
    .title { font-weight: 600; font-size: 14px; line-height: 1.6; overflow-wrap: anywhere; }
    .foot { display: flex; align-items: center; flex-wrap: wrap; gap: 4px 8px; font-size: 12px; color: var(--ink-muted); }
    .warn { color: var(--danger); font-weight: 600; }
    .dialog { border: 1px solid var(--line); box-shadow: var(--shadow-pop); color: var(--ink); width: min(620px, calc(100vw - 32px)); max-height: calc(100dvh - 32px); overflow: auto; padding: 20px; }
    .dialog[open], form { display: flex; flex-direction: column; gap: 14px; }
    .dialog::backdrop { background: rgba(14, 22, 38, 0.5); }
    .head { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; overflow-wrap: anywhere; }
    .facts { display: grid; grid-template-columns: max-content minmax(0, 1fr); gap: 6px 16px; margin: 0; font-size: 14px; dt { color: var(--ink-muted); } dd { margin: 0; overflow-wrap: anywhere; } }
    .details, .event p { margin: 0; white-space: pre-wrap; line-height: 1.8; overflow-wrap: anywhere; }
    .details, .event.said { background: var(--surface-sunken); border-radius: 10px; padding: 8px 12px; }
    .log { display: flex; flex-direction: column; gap: 8px; }
    .form-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
    .grow { flex-grow: 1; }
    .del { color: var(--danger); }
    .ltr { direction: ltr; unicode-bidi: plaintext; }
    @media (max-width: 1100px) { .board { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
    @media (max-width: 640px) { .board { grid-template-columns: minmax(0, 1fr); } .col.blank { display: none; } }
  `,
})
export class Tasks {
  private readonly api = inject(Api);
  private readonly auth = inject(Auth);
  protected readonly i18n = inject(I18n);

  protected readonly isHr = computed(() => this.auth.hasRole('owner', 'hr'));
  /** Gives work to other people. */
  protected readonly lead = computed(() => this.auth.hasRole('owner', 'hr', 'manager'));
  protected readonly hasOwn = computed(() => !!this.auth.user()?.employeeId);
  protected readonly scope = signal<Scope>(this.auth.hasRole('owner', 'hr', 'manager') ? 'team' : 'mine');
  protected readonly person = signal('');
  protected readonly project = signal('');

  protected readonly list = resource({ params: () => this.scope(), loader: ({ params }) => this.api.get<Task[]>('/tasks', { scope: params }) });
  protected readonly options = resource({ loader: () => this.api.get<TaskOptions>('/tasks/options') });
  protected readonly openId = signal<string | null>(null);
  protected readonly detail = resource({ params: () => this.openId() ?? undefined, loader: ({ params }) => this.api.get<TaskDetail>(`/tasks/${params}`) });

  private readonly today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date());
  protected readonly all = computed<Task[]>(() => (this.list.hasValue() ? this.list.value()! : []));
  protected readonly people = computed(() => [...new Map(this.all().map((t) => [t.employeeId, t.employeeName]))]);
  protected readonly projects = computed(() => [...new Set(this.all().flatMap((t) => (t.project ? [t.project] : [])))]);
  protected readonly columns = computed(() => {
    const shown = this.all().filter((t) => (!this.person() || t.employeeId === this.person()) && (!this.project() || t.project === this.project()));
    return TASK_STATUS.map(([status, ar, en]) => ({ status, ar, en, tasks: shown.filter((t) => t.status === status) }));
  });
  protected readonly summary = computed(() => {
    const open = this.all().filter((t) => t.status !== 'done');
    const late = open.filter((t) => this.late(t)).length;
    return this.i18n.t(`لم تنتهِ بعد: ${open.length}${late ? ` · متأخرة: ${late}` : ''}`, `${open.length} open${late ? ` · ${late} late` : ''}`);
  });

  protected readonly priorities: TaskPriority[] = ['high', 'normal', 'low'];
  protected readonly moves = nextMoves;
  protected readonly busy = signal(false);
  protected readonly dialogError = signal<string | null>(null);
  protected readonly note = signal('');
  protected readonly confirmDelete = signal(false);
  protected readonly editing = signal<Task | null>(null);
  protected form = this.blank();
  private readonly detailDialog = viewChild.required<ElementRef<HTMLDialogElement>>('detailDialog');
  private readonly formDialog = viewChild.required<ElementRef<HTMLDialogElement>>('formDialog');

  private blank() {
    return { employeeId: '', title: '', project: '', link: '', dueDate: '', priority: 'normal' as TaskPriority, details: '' };
  }

  protected setScope(s: Scope): void {
    this.person.set('');
    this.project.set('');
    this.scope.set(s);
  }

  protected late(t: Task): boolean {
    return t.status !== 'done' && !!t.dueDate && t.dueDate < this.today;
  }

  protected status(s: string): string {
    const x = TASK_STATUS.find(([k]) => k === s);
    return x ? this.i18n.t(x[1], x[2]) : s;
  }

  protected priority(p: TaskPriority): string {
    return p === 'high' ? this.i18n.t('مستعجل', 'Urgent') : p === 'low' ? this.i18n.t('غير عاجل', 'Low') : this.i18n.t('عادي', 'Normal');
  }

  protected open(t: Task): void {
    this.note.set('');
    this.dialogError.set(null);
    this.confirmDelete.set(false);
    this.openId.set(t.id);
    this.detailDialog().nativeElement.showModal();
  }

  protected closeDetail(): void {
    this.detailDialog().nativeElement.close();
  }

  protected openForm(t: Task | null): void {
    this.editing.set(t);
    this.dialogError.set(null);
    this.form = t
      ? { employeeId: t.employeeId, title: t.title, project: t.project ?? '', link: t.link ?? '', dueDate: t.dueDate ?? '', priority: t.priority, details: t.details ?? '' }
      : { ...this.blank(), employeeId: this.lead() ? this.person() : (this.auth.user()?.employeeId ?? '') };
    if (t) this.closeDetail();
    this.formDialog().nativeElement.showModal();
  }

  protected closeForm(): void {
    this.formDialog().nativeElement.close();
  }

  protected save(): Promise<void> {
    const f = this.form;
    const link = f.link.trim();
    const values = {
      employeeId: f.employeeId,
      title: f.title.trim(),
      priority: f.priority,
      project: f.project.trim(),
      details: f.details.trim(),
      // "basma.com" is fine to type; the link itself needs the https.
      link: link && !/^https?:\/\//i.test(link) ? `https://${link}` : link,
      dueDate: f.dueDate || '',
    };
    const t = this.editing();
    return this.act(async () => {
      // An empty text clears a field when editing, and is simply left out of a new task.
      if (t) await this.api.patch(`/tasks/${t.id}`, values);
      else await this.api.post('/tasks', Object.fromEntries(Object.entries(values).filter(([, v]) => v !== '')));
      this.closeForm();
      this.options.reload();
    });
  }

  protected move(t: Task, status: TaskStatus): Promise<void> {
    const note = this.note().trim();
    return this.act(async () => {
      await this.api.post(`/tasks/${t.id}/move`, note ? { status, note } : { status });
      this.note.set('');
      this.detail.reload();
    });
  }

  protected comment(t: Task): Promise<void> {
    return this.act(async () => {
      await this.api.post(`/tasks/${t.id}/comments`, { body: this.note().trim() });
      this.note.set('');
      this.detail.reload();
    });
  }

  protected async remove(t: Task): Promise<void> {
    if (!this.confirmDelete()) {
      this.confirmDelete.set(true);
      return;
    }
    await this.act(async () => {
      await this.api.delete(`/tasks/${t.id}`);
      this.closeDetail();
    });
  }

  private async act(fn: () => Promise<unknown>): Promise<void> {
    this.busy.set(true);
    this.dialogError.set(null);
    try {
      await fn();
      this.list.reload();
    } catch (err) {
      this.dialogError.set(errorMessage(err));
    } finally {
      this.busy.set(false);
    }
  }

  protected message(e: unknown): string {
    return errorMessage(e);
  }
}
