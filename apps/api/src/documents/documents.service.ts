import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { DbService, type Tx } from '../db/db.service.js';
import { isHr, type AuthUser } from '../common/auth-user.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { FilesService } from '../files/files.service.js';

export const DOCUMENT_KINDS = ['national_id', 'qualification', 'criminal_record', 'military', 'birth', 'photos', 'bank', 'contract', 'other'] as const;
export type DocumentKind = (typeof DOCUMENT_KINDS)[number];
export const DOC_MAX_BYTES = 8 * 1024 * 1024;

const KIND_AR: Record<DocumentKind, string> = {
  national_id: 'البطاقة',
  qualification: 'المؤهل الدراسي',
  criminal_record: 'الفيش والتشبيه',
  military: 'شهادة التجنيد',
  birth: 'شهادة الميلاد',
  photos: 'الصور الشخصية',
  bank: 'بيانات الحساب البنكي',
  contract: 'العقد',
  other: 'مستند',
};
const KIND_EN: Record<DocumentKind, string> = {
  national_id: 'National ID',
  qualification: 'Education certificate',
  criminal_record: 'Criminal record certificate',
  military: 'Military service certificate',
  birth: 'Birth certificate',
  photos: 'Personal photos',
  bank: 'Bank account details',
  contract: 'Contract',
  other: 'Document',
};

export interface EmployeeDocument {
  id: string;
  employeeId: string;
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

export interface UploadedFile {
  buffer: Buffer;
  originalname: string;
  size: number;
}

/** Checks the first bytes, not the name or the declared type. */
export function sniff(buf: Buffer): 'application/pdf' | 'image/jpeg' | 'image/png' | null {
  if (buf.subarray(0, 5).toString('latin1') === '%PDF-') return 'application/pdf';
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  return null;
}

const COLS = `d.id, d.employee_id, d.kind, d.file_name, d.mime, d.size_bytes, d.status, d.review_note, d.reviewed_at, d.created_at, u.full_name as uploaded_by_name`;

function toDoc(r: Record<string, any>): EmployeeDocument {
  return {
    id: r.id,
    employeeId: r.employee_id,
    kind: r.kind,
    fileName: r.file_name,
    mime: r.mime,
    size: r.size_bytes,
    status: r.status,
    reviewNote: r.review_note,
    uploadedByName: r.uploaded_by_name ?? null,
    reviewedAt: r.reviewed_at,
    createdAt: r.created_at,
  };
}

/** Personal documents (ID copy, certificates, contract). Employees upload their own; HR reviews. */
@Injectable()
export class DocumentsService {
  constructor(
    private readonly db: DbService,
    private readonly notifications: NotificationsService,
    private readonly files: FilesService,
  ) {}

  list(user: AuthUser, employeeId: string): Promise<EmployeeDocument[]> {
    this.assertAccess(user, employeeId);
    return this.db.tenant(user.companyId, async (tx) => {
      const r = await tx.query(`select ${COLS} from employee_documents d left join users u on u.id = d.uploaded_by where d.employee_id = $1 order by d.created_at desc`, [employeeId]);
      return r.rows.map(toDoc);
    });
  }

  /** Documents waiting for HR. */
  pending(user: AuthUser): Promise<Array<EmployeeDocument & { employeeName: string }>> {
    return this.db.tenant(user.companyId, async (tx) => {
      const r = await tx.query(
        `select ${COLS}, e.full_name as employee_name from employee_documents d
         join employees e on e.id = d.employee_id left join users u on u.id = d.uploaded_by
         where d.status = 'pending' order by d.created_at`,
      );
      return r.rows.map((x) => ({ ...toDoc(x), employeeName: x.employee_name }));
    });
  }

  async upload(user: AuthUser, employeeId: string, kind: DocumentKind, file: UploadedFile | undefined): Promise<EmployeeDocument> {
    this.assertAccess(user, employeeId);
    if (!file?.buffer?.length) throw new BadRequestException('Attach the file (PDF, JPG or PNG).');
    if (file.size > DOC_MAX_BYTES) throw new BadRequestException('The file is larger than 8 MB.');
    const mime = sniff(file.buffer);
    if (!mime) throw new BadRequestException('Only PDF, JPG or PNG files.');
    const name = (file.originalname || 'document').replace(/[\\/\r\n"]/g, '_').slice(0, 150);
    // Documents HR adds count as checked; the employee's own wait for review.
    const byHr = isHr(user) && user.employeeId !== employeeId;
    const key = await this.files.save(user.companyId, 'documents', file.buffer);

    return this.db.tenant(user.companyId, async (tx) => {
      const emp = await tx.query(`select id, full_name, status from employees where id = $1`, [employeeId]);
      if (!emp.rows[0]) throw new NotFoundException('Employee not found.');
      const r = await tx.query(
        `insert into employee_documents (company_id, employee_id, kind, file_name, mime, size_bytes, storage_key, status, uploaded_by, reviewed_by, reviewed_at)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) returning id`,
        [user.companyId, employeeId, kind, name, mime, file.size, key, byHr ? 'approved' : 'pending', user.userId, byHr ? user.userId : null, byHr ? new Date() : null],
      );
      if (byHr) {
        await this.completeOnboardingTask(tx, employeeId, kind, user.userId);
        await this.notifications.notify(tx, user.companyId, [await this.notifications.userOf(tx, employeeId)], {
          category: 'documents',
          titleAr: `أضافت الموارد البشرية ${KIND_AR[kind]} إلى ملفك`,
          titleEn: `HR added your ${KIND_EN[kind].toLowerCase()}`,
          link: 'documents',
        }, user.userId);
      } else {
        await this.notifications.notify(tx, user.companyId, await this.notifications.hrUsers(tx), {
          category: 'documents',
          titleAr: `${emp.rows[0].full_name} رفع ${KIND_AR[kind]}`,
          titleEn: `${emp.rows[0].full_name} uploaded a ${KIND_EN[kind].toLowerCase()}`,
          bodyAr: 'يحتاج مراجعة',
          bodyEn: 'Waiting for review',
          link: `employee:${employeeId}`,
        }, user.userId);
      }
      return this.one(tx, r.rows[0].id);
    }).catch((err) => {
      this.files.discard(key);
      throw err;
    });
  }

  file(user: AuthUser, id: string): Promise<{ data: Buffer; name: string; type: string }> {
    return this.db.tenant(user.companyId, async (tx) => {
      const r = await tx.query(`select employee_id, content, storage_key, file_name, mime from employee_documents where id = $1`, [id]);
      const d = r.rows[0];
      if (!d) throw new NotFoundException('Document not found.');
      this.assertAccess(user, d.employee_id);
      const data = await this.files.read(d.content, d.storage_key);
      if (!data) throw new NotFoundException('The file is missing.');
      return { data, name: d.file_name, type: d.mime };
    });
  }

  review(user: AuthUser, id: string, status: 'approved' | 'rejected', note?: string): Promise<EmployeeDocument> {
    return this.db.tenant(user.companyId, async (tx) => {
      const r = await tx.query(`select employee_id, kind, status from employee_documents where id = $1 for update`, [id]);
      const d = r.rows[0];
      if (!d) throw new NotFoundException('Document not found.');
      if (status === 'rejected' && !note?.trim()) throw new BadRequestException('Say what is wrong so the employee can fix it.');
      await tx.query(`update employee_documents set status = $2, review_note = $3, reviewed_by = $4, reviewed_at = now() where id = $1`, [
        id,
        status,
        note?.trim() || null,
        user.userId,
      ]);
      const kind = d.kind as DocumentKind;
      if (status === 'approved') await this.completeOnboardingTask(tx, d.employee_id, kind, user.userId);
      await this.notifications.notify(tx, user.companyId, [await this.notifications.userOf(tx, d.employee_id)], {
        category: 'documents',
        titleAr: status === 'approved' ? `تمت مراجعة ${KIND_AR[kind]} وقبوله` : `${KIND_AR[kind]} يحتاج إلى إعادة رفع`,
        titleEn: status === 'approved' ? `Your ${KIND_EN[kind].toLowerCase()} was accepted` : `Please upload your ${KIND_EN[kind].toLowerCase()} again`,
        bodyAr: note?.trim() || null,
        bodyEn: note?.trim() || null,
        link: 'documents',
      }, user.userId);
      return this.one(tx, id);
    });
  }

  remove(user: AuthUser, id: string): Promise<void> {
    return this.db.tenant(user.companyId, async (tx) => {
      const r = await tx.query(`select employee_id, status from employee_documents where id = $1`, [id]);
      const d = r.rows[0];
      if (!d) throw new NotFoundException('Document not found.');
      this.assertAccess(user, d.employee_id);
      if (!isHr(user) && d.status !== 'pending') throw new ConflictException('A reviewed document can only be removed by HR.');
      await tx.query(`delete from employee_documents where id = $1`, [id]);
    });
  }

  /** HR sees everyone's documents; anyone else only their own. Managers do not see their team's. */
  private assertAccess(user: AuthUser, employeeId: string): void {
    if (isHr(user)) return;
    if (user.employeeId && user.employeeId === employeeId) return;
    throw new ForbiddenException('You cannot see these documents.');
  }

  private async completeOnboardingTask(tx: Tx, employeeId: string, kind: DocumentKind, by: string): Promise<void> {
    await tx.query(`update onboarding_tasks set done_at = now(), done_by = $3 where employee_id = $1 and code = $2 and done_at is null`, [employeeId, `doc_${kind}`, by]);
  }

  private async one(tx: Tx, id: string): Promise<EmployeeDocument> {
    const r = await tx.query(`select ${COLS} from employee_documents d left join users u on u.id = d.uploaded_by where d.id = $1`, [id]);
    return toDoc(r.rows[0]);
  }
}
