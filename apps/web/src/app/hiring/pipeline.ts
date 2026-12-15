import { ChangeDetectionStrategy, Component, ElementRef, computed, inject, input, resource, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Api, errorMessage } from '../core/api';
import { DatePipe, I18n, InitialsPipe, TPipe } from '../core/i18n';
import { CONTRACT, JOB_STATUS, PIPELINE, SOURCE, STAGE } from '../core/labels';
import type { Candidate, CandidateSource, Job, Stage } from '../core/models';

/** Screen 01-web-hr-egypt-new/02-pipeline. Drag a card to another column, or use its menu. */
@Component({
  selector: 'app-pipeline',
  imports: [FormsModule, RouterLink, TPipe, DatePipe, InitialsPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <header class="page-header">
        <div class="titles">
          <span class="breadcrumb"><a routerLink="/app/hiring">{{ 'التوظيف' | t: 'Hiring' }}</a></span>
          <h1 class="h1">{{ job.value()?.title ?? '…' }}</h1>
          @if (job.value(); as j) {
            <span class="caption">
              {{ j.departmentName ?? '—' }} · {{ j.location || '—' }} · {{ i18n.t(contract[j.contractType][0], contract[j.contractType][1]) }} ·
              {{ j.total }} {{ 'متقدم' | t: 'applicants' }}
              <span [class]="'badge ' + jobStatus[j.status][2]">{{ i18n.t(jobStatus[j.status][0], jobStatus[j.status][1]) }}</span>
            </span>
          }
        </div>
        <div class="actions">
          @if (job.value()?.status === 'open') {
            <button class="btn" (click)="setStatus('closed')">{{ 'أغلق الوظيفة' | t: 'Close job' }}</button>
          } @else if (job.value()) {
            <button class="btn" (click)="setStatus('open')">{{ job.value()!.status === 'draft' ? ('انشر الوظيفة' | t: 'Publish') : ('إعادة فتحها' | t: 'Reopen') }}</button>
          }
          <button class="btn primary" (click)="openAdd()">{{ '+ إضافة متقدم يدويًا' | t: '+ Add applicant' }}</button>
        </div>
      </header>

      @if (error()) {
        <div class="alert danger" role="alert">{{ error() }}</div>
      }

      <div class="board" role="list">
        @for (stage of pipeline; track stage) {
          <section
            class="column"
            role="listitem"
            [class.over]="dragOver() === stage"
            (dragover)="$event.preventDefault(); dragOver.set(stage)"
            (dragleave)="dragOver.set(null)"
            (drop)="drop($event, stage)"
          >
            <div class="col-head">
              <span>{{ i18n.t(stageLabel[stage][0], stageLabel[stage][1]) }}</span>
              <span class="count">{{ byStage()[stage].length }}</span>
            </div>
            @for (c of byStage()[stage]; track c.id) {
              <article
                class="cand"
                [class.moving]="moving() === c.id"
                [attr.draggable]="c.stage !== 'hired'"
                (dragstart)="dragging = c"
                (dragend)="dragging = null; dragOver.set(null)"
              >
                <a class="who" [routerLink]="['/app/hiring/candidates', c.id]">
                  <span class="avatar">{{ c.fullName | initials }}</span>
                  <span class="name">{{ c.fullName }}</span>
                </a>
                <div class="meta">
                  @if (c.yearsExperience !== null) {
                    {{ c.yearsExperience }} {{ 'سنوات خبرة' | t: 'yrs experience' }}
                  }
                  @if (c.skills) { · {{ c.skills }} }
                </div>
                <div class="meta">{{ 'المصدر:' | t: 'Source:' }} {{ sourceLabel(c.source) }}</div>
                @if (c.nextInterview) {
                  <div class="tag warn">{{ 'مقابلة' | t: 'Interview' }} · {{ c.nextInterview | d: 'day' }} {{ c.nextInterview | d: 'time' }}</div>
                }
                @if (c.rating) {
                  <div class="tag">★ {{ c.rating }}</div>
                }
                @if (c.offer && c.stage === 'offer') {
                  <div class="tag" [class.ok]="c.offer.status === 'accepted'">
                    {{ c.offer.status === 'accepted' ? ('قبِل العرض، حوّله إلى موظف' | t: 'Accepted: hire now') : c.offer.status === 'sent' ? ('تم إرسال العرض، بانتظار الرد' | t: 'Offer sent, waiting') : ('العرض مسودة' | t: 'Offer draft') }}
                  </div>
                }
                @if (c.stage !== 'hired') {
                  <label class="move">
                    <span class="sr-only">{{ 'انقل لـ' | t: 'Move to' }}</span>
                    <select [value]="''" (change)="moveFromMenu(c, $any($event.target))">
                      <option value="" disabled>{{ 'انقل لـ…' | t: 'Move to…' }}</option>
                      @for (s of moveTargets(c); track s) {
                        <option [value]="s">{{ i18n.t(stageLabel[s][0], stageLabel[s][1]) }}</option>
                      }
                    </select>
                  </label>
                }
                <div class="since">{{ ago(c.stageChangedAt) }}</div>
              </article>
            } @empty {
              <div class="drop-hint">
                @if (stage === 'hired') {
                  {{ 'عندما يقبل المرشح العرض، افتح ملفه واضغط "تحويل إلى موظف".' | t: 'When a candidate accepts the offer, open their file and press "Hire".' }}
                } @else {
                  {{ 'لا يوجد أحد هنا' | t: 'Nobody here' }}
                }
              </div>
            }
          </section>
        }
      </div>

      <div class="footer caption">
        <button class="btn ghost" (click)="showOut.set(!showOut())">
          {{ 'مرفوض:' | t: 'Rejected:' }} {{ byStage().rejected.length }} · {{ 'انسحب:' | t: 'Withdrawn:' }} {{ byStage().withdrawn.length }}
        </button>
      </div>
      @if (showOut()) {
        <section class="card">
          @for (c of out(); track c.id) {
            <div class="out-row">
              <a [routerLink]="['/app/hiring/candidates', c.id]">{{ c.fullName }}</a>
              <span [class]="'badge ' + stageLabel[c.stage][2]">{{ i18n.t(stageLabel[c.stage][0], stageLabel[c.stage][1]) }}</span>
              <button class="btn ghost" (click)="move(c, 'screening')">{{ 'أعده للفرز' | t: 'Back to screening' }}</button>
            </div>
          } @empty {
            <div class="empty">{{ 'لا يوجد' | t: 'None' }}</div>
          }
        </section>
      }
    </div>

    <dialog #addDialog class="card dialog">
      <form (submit)="$event.preventDefault(); add()">
        <h2 class="h3">{{ 'إضافة متقدم' | t: 'Add applicant' }}</h2>
        <div class="form-grid">
          <label class="field">
            <span class="label">{{ 'الاسم بالكامل' | t: 'Full name' }}</span>
            <input class="input" name="fullName" required minlength="2" [(ngModel)]="form.fullName" />
          </label>
          <label class="field">
            <span class="label">{{ 'الموبايل' | t: 'Mobile' }}</span>
            <input class="input ltr" name="phone" inputmode="tel" pattern="01[0125][0-9]{8}" placeholder="01xxxxxxxxx" [(ngModel)]="form.phone" />
          </label>
          <label class="field">
            <span class="label">{{ 'البريد الإلكتروني' | t: 'Email' }}</span>
            <input class="input ltr" type="email" name="email" [(ngModel)]="form.email" />
          </label>
          <label class="field">
            <span class="label">{{ 'المصدر' | t: 'Source' }}</span>
            <select class="input" name="source" [(ngModel)]="form.source">
              @for (s of sources; track s) {
                <option [value]="s">{{ sourceLabel(s) }}</option>
              }
            </select>
          </label>
          <label class="field">
            <span class="label">{{ 'سنوات الخبرة' | t: 'Years of experience' }}</span>
            <input class="input" type="number" min="0" max="60" step="0.5" name="years" [(ngModel)]="form.yearsExperience" />
          </label>
          <label class="field">
            <span class="label">{{ 'المهارات' | t: 'Skills' }}</span>
            <input class="input" name="skills" maxlength="500" [(ngModel)]="form.skills" />
          </label>
        </div>
        @if (addError()) {
          <div class="alert danger" role="alert">{{ addError() }}</div>
        }
        <div class="form-actions">
          <button class="btn primary" type="submit" [class.busy]="saving()" [disabled]="saving()">{{ 'إضافة' | t: 'Add' }}</button>
          <button class="btn" type="button" (click)="addDialog.close()">{{ 'إلغاء' | t: 'Cancel' }}</button>
        </div>
      </form>
    </dialog>
  `,
  styles: `
    .board { display: grid; grid-template-columns: repeat(5, minmax(220px, 1fr)); gap: 12px; overflow-x: auto; padding-bottom: 4px; align-items: start; }
    .column {
      background: var(--surface-sunken); border-radius: var(--radius-lg); padding: 10px; display: flex; flex-direction: column; gap: 8px; min-height: 160px;
      border: 2px dashed transparent; transition: border-color var(--dur) var(--ease-out), background-color var(--dur) var(--ease-out);
    }
    .column.over { border-color: var(--accent-text); background: var(--accent-soft); }
    .col-head { display: flex; justify-content: space-between; align-items: center; font-weight: 700; font-size: 14px; padding: 2px 4px 6px; }
    .count { background: var(--surface-card); border-radius: var(--radius-full); padding: 0 10px; font-size: 12px; }
    .cand {
      background: var(--surface-card); border: 1px solid var(--line); border-radius: var(--radius-md); padding: 10px; display: flex; flex-direction: column; gap: 4px;
      cursor: grab; animation: pop-in var(--dur) var(--ease-out) both;
      transition: box-shadow var(--dur) var(--ease-out), transform var(--dur) var(--ease-out), opacity var(--dur);
    }
    .cand:hover { box-shadow: var(--shadow-card); transform: translateY(-1px); }
    .cand:active { cursor: grabbing; }
    .cand.moving { opacity: 0.5; }
    .who { display: flex; align-items: center; gap: 8px; text-decoration: none; color: var(--ink); }
    .who .avatar { width: 28px; height: 28px; font-size: 10px; }
    .name { font-weight: 700; font-size: 14px; }
    .meta { font-size: 12px; color: var(--ink-muted); }
    .tag { font-size: 12px; font-weight: 600; color: var(--rating); }
    .tag.warn { color: var(--warning); }
    .tag.ok { color: var(--success); }
    .move select { font: inherit; font-size: 12px; border: 1px solid var(--line); border-radius: var(--radius-sm); background: var(--surface-card); color: var(--ink); padding: 2px 6px; width: 100%; }
    .since { font-size: 11px; color: var(--ink-muted); text-align: end; }
    .drop-hint { font-size: 12px; color: var(--ink-muted); text-align: center; padding: 18px 8px; border: 1px dashed var(--line-strong); border-radius: var(--radius-md); }
    .out-row { display: flex; align-items: center; gap: 12px; padding: 6px 0; border-bottom: 1px solid var(--line); }
    .out-row a { flex: 1; }
    .dialog { border: 1px solid var(--line); box-shadow: var(--shadow-pop); color: var(--ink); width: min(620px, calc(100vw - 32px)); padding: 20px; }
    .dialog::backdrop { background: rgba(14, 22, 38, 0.5); }
    form { display: flex; flex-direction: column; gap: 16px; }
    .caption .badge { margin-inline-start: 6px; }
  `,
})
export class Pipeline {
  readonly id = input.required<string>();
  private readonly api = inject(Api);
  private readonly router = inject(Router);
  protected readonly i18n = inject(I18n);
  protected readonly pipeline = PIPELINE;
  protected readonly stageLabel = STAGE;
  protected readonly contract = CONTRACT;
  protected readonly jobStatus = JOB_STATUS;
  protected readonly sources = Object.keys(SOURCE) as CandidateSource[];
  protected readonly dragOver = signal<Stage | null>(null);
  protected readonly moving = signal<string | null>(null);
  protected readonly showOut = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly addError = signal<string | null>(null);
  protected readonly saving = signal(false);
  protected dragging: Candidate | null = null;
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('addDialog');

  protected readonly job = resource({ params: () => this.id(), loader: ({ params }) => this.api.get<Job>(`/recruiting/jobs/${params}`) });
  protected readonly candidates = resource({
    params: () => this.id(),
    loader: ({ params }) => this.api.get<Candidate[]>(`/recruiting/jobs/${params}/candidates`),
  });

  protected readonly byStage = computed(() => {
    const groups = Object.fromEntries((Object.keys(STAGE) as Stage[]).map((s) => [s, [] as Candidate[]])) as Record<Stage, Candidate[]>;
    for (const c of this.candidates.value() ?? []) groups[c.stage].push(c);
    return groups;
  });
  protected readonly out = computed(() => [...this.byStage().rejected, ...this.byStage().withdrawn]);

  protected form = this.blank();
  private blank() {
    return { fullName: '', phone: '', email: '', source: 'manual' as CandidateSource, yearsExperience: null as number | null, skills: '' };
  }

  protected sourceLabel(s: CandidateSource): string {
    return this.i18n.t(SOURCE[s][0], SOURCE[s][1]);
  }

  protected moveTargets(c: Candidate): Stage[] {
    return (['applied', 'screening', 'interview', 'offer', 'rejected', 'withdrawn'] as Stage[]).filter((s) => s !== c.stage);
  }

  protected ago(iso: string): string {
    const h = Math.floor((Date.now() - new Date(iso).getTime()) / 3_600_000);
    if (h < 1) return this.i18n.t('منذ قليل', 'Just now');
    if (h < 24) return this.i18n.t(`منذ ${h} ساعة`, `${h}h ago`);
    const d = Math.floor(h / 24);
    return d === 1 ? this.i18n.t('أمس', 'Yesterday') : this.i18n.t(`منذ ${d} يوم`, `${d} days ago`);
  }

  protected drop(e: DragEvent, stage: Stage): void {
    e.preventDefault();
    this.dragOver.set(null);
    const c = this.dragging;
    this.dragging = null;
    if (!c || c.stage === stage) return;
    if (stage === 'hired') {
      // Hiring needs the accepted offer and the employee details: done from the candidate file.
      void this.router.navigate(['/app/hiring/candidates', c.id], { fragment: 'hire' });
      return;
    }
    void this.move(c, stage);
  }

  protected moveFromMenu(c: Candidate, select: HTMLSelectElement): void {
    const stage = select.value as Stage;
    select.value = '';
    if (stage) void this.move(c, stage);
  }

  protected async move(c: Candidate, stage: Stage): Promise<void> {
    this.error.set(null);
    this.moving.set(c.id);
    // Move it on screen right away; put it back if the server says no.
    this.candidates.update((list) => list?.map((x) => (x.id === c.id ? { ...x, stage, stageChangedAt: new Date().toISOString() } : x)));
    try {
      await this.api.post(`/recruiting/candidates/${c.id}/stage`, { stage });
      if (stage === 'offer') void this.router.navigate(['/app/hiring/candidates', c.id], { fragment: 'offer' });
    } catch (err) {
      this.error.set(errorMessage(err));
      this.candidates.reload();
    } finally {
      this.moving.set(null);
    }
  }

  protected async setStatus(status: 'open' | 'closed'): Promise<void> {
    try {
      await this.api.patch(`/recruiting/jobs/${this.id()}`, { status });
      this.job.reload();
    } catch (err) {
      this.error.set(errorMessage(err));
    }
  }

  protected openAdd(): void {
    this.form = this.blank();
    this.addError.set(null);
    this.dialog().nativeElement.showModal();
  }

  protected async add(): Promise<void> {
    const f = this.form;
    this.saving.set(true);
    this.addError.set(null);
    try {
      await this.api.post(`/recruiting/jobs/${this.id()}/candidates`, {
        fullName: f.fullName.trim(),
        ...(f.phone.trim() ? { phone: f.phone.trim() } : {}),
        ...(f.email.trim() ? { email: f.email.trim() } : {}),
        source: f.source,
        ...(f.yearsExperience !== null && `${f.yearsExperience}` !== '' ? { yearsExperience: Number(f.yearsExperience) } : {}),
        ...(f.skills.trim() ? { skills: f.skills.trim() } : {}),
      });
      this.dialog().nativeElement.close();
      this.candidates.reload();
      this.job.reload();
    } catch (err) {
      this.addError.set(errorMessage(err));
    } finally {
      this.saving.set(false);
    }
  }
}
