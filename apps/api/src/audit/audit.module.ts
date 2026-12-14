import { Controller, Get, Global, Injectable, Module, Query } from '@nestjs/common';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsISO8601, IsOptional, IsString, IsUUID, Max, Min } from 'class-validator';
import { DbService, type Tx } from '../db/db.service.js';
import { CurrentUser, Roles, type AuthUser } from '../common/auth-user.js';

export const AUDIT_ENTITIES = ['employee', 'payroll', 'company', 'shift', 'holiday', 'loan', 'penalty', 'asset', 'requisition', 'subscription', 'job_role', 'review', 'task'] as const;
export type AuditEntity = (typeof AUDIT_ENTITIES)[number];

export interface AuditEntry {
  action: string;
  entity: AuditEntity;
  entityId?: string | null;
  /** A name to show even after the record is gone, e.g. the employee's name or the payroll month. */
  entityLabel?: string | null;
  changes?: Record<string, unknown> | null;
}

export interface AuditRow {
  seq: number;
  at: string;
  actorName: string | null;
  actorRole: string | null;
  action: string;
  entity: string;
  entityId: string | null;
  entityLabel: string | null;
  changes: Record<string, unknown> | null;
}

/** Field changes as { field: { from, to } }, only for the fields that changed. */
export function diff(before: Record<string, unknown>, after: Record<string, unknown>, fields: string[], hidden: string[] = []): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const f of fields) {
    const a = before[f] ?? null;
    const b = after[f] ?? null;
    if (JSON.stringify(a) === JSON.stringify(b)) continue;
    // Sensitive values: the log says it changed, not what it was or became.
    out[f] = hidden.includes(f) ? { changed: true } : { from: a, to: b };
  }
  return out;
}

export class AuditQuery {
  @IsOptional() @IsIn(AUDIT_ENTITIES) entity?: AuditEntity;
  @IsOptional() @IsUUID() entityId?: string;
  @IsOptional() @IsString() action?: string;
  @IsOptional() @IsISO8601({ strict: true }) from?: string;
  @IsOptional() @IsISO8601({ strict: true }) to?: string;
  /** Rows older than this seq (paging back). */
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) before?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(200) limit?: number;
}

@Injectable()
export class AuditService {
  constructor(private readonly db: DbService) {}

  /** Writes one entry inside the caller's tenant transaction, so it commits or rolls back with the change. */
  async record(tx: Tx, user: AuthUser, e: AuditEntry): Promise<void> {
    await tx.query(
      `insert into audit_log (company_id, actor_user_id, actor_role, action, entity, entity_id, entity_label, changes)
       values ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [user.companyId, user.userId, user.role, e.action, e.entity, e.entityId ?? null, e.entityLabel ?? null, e.changes ? JSON.stringify(e.changes) : null],
    );
  }

  list(user: AuthUser, q: AuditQuery): Promise<{ items: AuditRow[]; nextBefore: number | null }> {
    return this.db.tenant(user.companyId, async (tx) => {
      const where: string[] = [];
      const params: unknown[] = [];
      if (q.entity) where.push(`entity = $${params.push(q.entity)}`);
      if (q.entityId) where.push(`entity_id = $${params.push(q.entityId)}`);
      if (q.action) where.push(`action = $${params.push(q.action)}`);
      if (q.from) where.push(`at >= $${params.push(q.from)}::date`);
      if (q.to) where.push(`at < $${params.push(q.to)}::date + 1`);
      if (q.before) where.push(`seq < $${params.push(q.before)}`);
      const limit = q.limit ?? 50;
      const r = await tx.query(
        `select seq, at, actor_name, actor_role, action, entity, entity_id, entity_label, changes from audit_log
         ${where.length ? 'where ' + where.join(' and ') : ''} order by seq desc limit ${limit + 1}`,
        params,
      );
      const rows = r.rows.slice(0, limit).map(
        (x): AuditRow => ({
          seq: x.seq,
          at: x.at.toISOString(),
          actorName: x.actor_name,
          actorRole: x.actor_role,
          action: x.action,
          entity: x.entity,
          entityId: x.entity_id,
          entityLabel: x.entity_label,
          changes: x.changes,
        }),
      );
      return { items: rows, nextBefore: r.rows.length > limit ? rows[rows.length - 1]!.seq : null };
    });
  }

  verify(user: AuthUser): Promise<{ ok: boolean; checked: number; brokenAt: number | null }> {
    return this.db.tenant(user.companyId, async (tx) => {
      const r = (await tx.query('select checked, broken_seq from audit_verify()')).rows[0];
      return { ok: r.broken_seq === null, checked: r.checked, brokenAt: r.broken_seq };
    });
  }
}

/** Screen: Settings → audit log. Owners and HR read it; nobody can change it. */
@Controller('audit')
export class AuditController {
  constructor(private readonly audit: AuditService) {}

  @Roles('owner', 'hr')
  @Get()
  list(@CurrentUser() user: AuthUser, @Query() q: AuditQuery) {
    return this.audit.list(user, q);
  }

  @Roles('owner', 'hr')
  @Get('verify')
  verify(@CurrentUser() user: AuthUser) {
    return this.audit.verify(user);
  }
}

@Global()
@Module({ controllers: [AuditController], providers: [AuditService], exports: [AuditService] })
export class AuditModule {}
