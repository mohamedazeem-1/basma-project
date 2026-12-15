import { ChangeDetectionStrategy, Component, inject, input, resource, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api, errorMessage } from '../core/api';
import { DatePipe, I18n, TPipe } from '../core/i18n';

export type DocumentKind = 'national_id' | 'qualification' | 'criminal_record' | 'military' | 'birth' | 'photos' | 'bank' | 'contract' | 'other';

export interface EmployeeDocument {
  id: string;
  kind: DocumentKind;
  fileName: string;
  mime: string;
  size: number;
  status: 'pending' | 'approved' | 'rejected';
  reviewNote: string | null;
  uploadedByName: string | null;
  reviewedAt: string | null;
  createdAt: string;
}

export const DOC_KIND: Record<DocumentKind, [string, string]> = {
  national_id: ['البطاقة', 'National ID'],
  qualification: ['المؤهل الدراسي', 'Education certificate'],
  criminal_record: ['فيش وتشبيه', 'Criminal record'],
  military: ['شهادة التجنيد', 'Military service'],
  birth: ['شهادة الميلاد', 'Birth certificate'],
  photos: ['صور شخصية', 'Photos'],
  bank: ['الحساب البنكي', 'Bank account'],
  contract: ['العقد', 'Contract'],
  other: ['مستند آخر', 'Other'],
};

/** An employee's documents for HR: open, accept or send back, and add files (the contract, say). */
@Component({
  selector: 'app-employee-documents',
  imports: [FormsModule, TPipe, DatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="card">
      <div class="card-head">
        <h2 class="h3">{{ 'المستندات' | t: 'Documents' }}</h2>
        <form class="add" (ngSubmit)="upload(file)">
          <select class="input" name="kind" [(ngModel)]="kind" [attr.aria-label]="'نوع المستند' | t: 'Document type'">
            @for (k of kinds; track k) { <option [value]="k">{{ label(k) }}</option> }
          </select>
          <input #file class="input" type="file" accept="application/pdf,image/jpeg,image/png" [attr.aria-label]="'الملف' | t: 'File'" />
          <button class="btn sm" type="submit" [class.busy]="busy()" [disabled]="busy()">{{ 'رفع' | t: 'Upload' }}</button>
        </form>
      </div>
      @if (error()) {
        <div class="alert danger" role="alert">{{ error() }}</div>
      }
      <div class="table-wrap">
        <table class="table">
          <thead>
            <tr>
              <th>{{ 'المستند' | t: 'Document' }}</th>
              <th>{{ 'رفعه' | t: 'Uploaded by' }}</th>
              <th>{{ 'الحالة' | t: 'Status' }}</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            @for (d of docs.value(); track d.id) {
              <tr>
                <td>
                  <div class="strong">{{ label(d.kind) }}</div>
                  <button class="link small" type="button" (click)="open(d)">{{ d.fileName }}</button>
                  <span class="muted small"> · {{ kb(d.size) }} KB</span>
                </td>
                <td>
                  <div>{{ d.uploadedByName ?? '—' }}</div>
                  <div class="muted small">{{ d.createdAt | d }}</div>
                </td>
                <td>
                  @switch (d.status) {
                    @case ('approved') { <span class="badge success">{{ 'تم القبول' | t: 'Accepted' }}</span> }
                    @case ('rejected') { <span class="badge danger">{{ 'مرفوض' | t: 'Sent back' }}</span> }
                    @default { <span class="badge warning">{{ 'يحتاج مراجعة' | t: 'To review' }}</span> }
                  }
                  @if (d.reviewNote) { <div class="muted small">{{ d.reviewNote }}</div> }
                </td>
                <td class="end">
                  @if (d.status === 'pending') {
                    @if (rejecting() === d.id) {
                      <form class="reject" (ngSubmit)="review(d, 'rejected')">
                        <input class="input" name="note" required maxlength="500" [(ngModel)]="note" [placeholder]="'ما الذي يحتاج إلى تعديل؟' | t: 'What needs fixing?'" />
                        <button class="btn sm" type="submit" [disabled]="!note.trim()">{{ 'إرسال' | t: 'Send' }}</button>
                        <button class="btn sm" type="button" (click)="rejecting.set(null)">{{ 'إلغاء' | t: 'Cancel' }}</button>
                      </form>
                    } @else {
                      <div class="row-actions">
                        <button class="btn sm primary" type="button" (click)="review(d, 'approved')">{{ 'قبول' | t: 'Accept' }}</button>
                        <button class="btn sm" type="button" (click)="rejecting.set(d.id); note = ''">{{ 'إرجاع' | t: 'Send back' }}</button>
                      </div>
                    }
                  }
                </td>
              </tr>
            } @empty {
              <tr><td colspan="4" class="empty">{{ 'لا توجد مستندات بعد' | t: 'No documents yet' }}</td></tr>
            }
          </tbody>
        </table>
      </div>
    </section>
  `,
  styles: `
    .card-head { display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap; }
    .add { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
    .add .input { width: auto; max-width: 240px; }
    .strong { font-weight: 600; }
    .small { font-size: 12px; }
    .link { background: none; border: 0; padding: 0; color: var(--accent-text); cursor: pointer; font: inherit; text-decoration: underline; }
    .end { text-align: end; }
    .row-actions, .reject { display: flex; gap: 6px; justify-content: flex-end; flex-wrap: wrap; }
    .reject .input { width: 220px; }
  `,
})
export class EmployeeDocuments {
  private readonly api = inject(Api);
  private readonly i18n = inject(I18n);
  readonly employeeId = input.required<string>();

  protected readonly kinds = Object.keys(DOC_KIND) as DocumentKind[];
  protected kind: DocumentKind = 'contract';
  protected note = '';
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly rejecting = signal<string | null>(null);
  protected readonly docs = resource({ params: () => this.employeeId(), loader: ({ params }) => this.api.get<EmployeeDocument[]>(`/documents/employee/${params}`) });

  protected label(k: DocumentKind): string {
    return this.i18n.t(DOC_KIND[k][0], DOC_KIND[k][1]);
  }

  protected kb(size: number): number {
    return Math.max(1, Math.round(size / 1024));
  }

  protected open(d: EmployeeDocument): void {
    void this.api.open(`/documents/${d.id}/file`).catch((e: unknown) => this.error.set(errorMessage(e)));
  }

  protected async upload(input: HTMLInputElement): Promise<void> {
    const file = input.files?.[0];
    if (!file) {
      this.error.set(this.i18n.t('اختر ملف PDF أو صورة', 'Choose a PDF or an image'));
      return;
    }
    const form = new FormData();
    form.append('kind', this.kind);
    form.append('file', file, file.name);
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.api.post(`/documents/employee/${this.employeeId()}`, form);
      input.value = '';
      this.docs.reload();
    } catch (err) {
      this.error.set(errorMessage(err));
    } finally {
      this.busy.set(false);
    }
  }

  protected async review(d: EmployeeDocument, status: 'approved' | 'rejected'): Promise<void> {
    this.error.set(null);
    try {
      await this.api.post(`/documents/${d.id}/review`, status === 'rejected' ? { status, note: this.note.trim() } : { status });
      this.rejecting.set(null);
      this.docs.reload();
    } catch (err) {
      this.error.set(errorMessage(err));
    }
  }
}
