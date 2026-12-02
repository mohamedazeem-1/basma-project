import { BadRequestException, ForbiddenException, Injectable, UnprocessableEntityException } from '@nestjs/common';
import { createHmac } from 'node:crypto';
import { DbService, type Tx } from '../db/db.service.js';
import { CompaniesService } from '../companies/companies.service.js';
import { EmployeesService } from '../employees/employees.service.js';
import { isHr, type AuthUser } from '../common/auth-user.js';
import { config } from '../config.js';
import { addDays, cairoParts, hhmmToMinutes, todayInCairo } from '../common/dates.js';
import type { CompanySettings } from '../companies/company-settings.js';
import { distanceMeters } from './geo.js';
import { issueQrToken, verifyQrToken } from './qr.js';
import type { AttendanceQuery, ManualAttendanceDto, PunchDto, SyncEventDto } from './attendance.dto.js';

/** Offline punches older than this are refused (HR can add them manually). */
const MAX_OFFLINE_DAYS = 7;
const MAX_CLOCK_SKEW_MS = 2 * 60 * 1000;

export interface AttendanceRecord {
  id: string;
  employeeId: string;
  employeeName?: string;
  workDate: string;
  checkIn: string | null;
  checkOut: string | null;
  method: string | null;
  withinGeofence: boolean | null;
  lateMinutes: number;
  workedMinutes: number;
}

export interface PunchResult {
  record: AttendanceRecord;
  /** False when the same clientRef was already received. */
  created: boolean;
}

interface PunchEvent {
  kind: 'in' | 'out';
  at: Date;
  method: 'gps' | 'qr' | 'manual';
  lat?: number | undefined;
  lng?: number | undefined;
  qrToken?: string | undefined;
  clientRef?: string | undefined;
}

function toRecord(r: Record<string, any>): AttendanceRecord {
  return {
    id: r.id,
    employeeId: r.employee_id,
    ...(r.employee_name ? { employeeName: r.employee_name } : {}),
    workDate: r.work_date,
    checkIn: r.check_in?.toISOString() ?? null,
    checkOut: r.check_out?.toISOString() ?? null,
    method: r.check_in_method,
    withinGeofence: r.within_geofence,
    lateMinutes: r.late_minutes,
    workedMinutes: r.worked_minutes,
  };
}

@Injectable()
export class AttendanceService {
  /** QR codes are signed with a key derived from the JWT secret. */
  private readonly qrSecret = createHmac('sha256', config.jwtSecret).update('attendance-qr').digest('base64url');

  constructor(
    private readonly db: DbService,
    private readonly companies: CompaniesService,
    private readonly employees: EmployeesService,
  ) {}

  qrCode(user: AuthUser) {
    return issueQrToken(this.qrSecret, user.companyId);
  }

  punch(user: AuthUser, kind: 'in' | 'out', dto: PunchDto): Promise<PunchResult> {
    const employeeId = this.ownEmployee(user);
    return this.db.tenant(user.companyId, (tx) => this.record(tx, user.companyId, employeeId, { ...dto, kind, at: new Date() }));
  }

  /** Punches collected by the phone while offline, applied in time order. */
  sync(user: AuthUser, events: SyncEventDto[]): Promise<{ results: Array<{ clientRef: string; status: 'created' | 'duplicate' | 'rejected'; error?: string }> }> {
    const employeeId = this.ownEmployee(user);
    const sorted = [...events].sort((a, b) => a.at.localeCompare(b.at));
    return this.db.tenant(user.companyId, async (tx) => {
      const results = [];
      for (const ev of sorted) {
        await tx.query('savepoint punch');
        try {
          const r = await this.record(tx, user.companyId, employeeId, { ...ev, at: new Date(ev.at) });
          await tx.query('release savepoint punch');
          results.push({ clientRef: ev.clientRef, status: r.created ? ('created' as const) : ('duplicate' as const) });
        } catch (err) {
          await tx.query('rollback to savepoint punch');
          if (!(err instanceof BadRequestException || err instanceof UnprocessableEntityException)) throw err;
          results.push({ clientRef: ev.clientRef, status: 'rejected' as const, error: err.message });
        }
      }
      return { results };
    });
  }

  /** HR correction for a missed punch. */
  manual(user: AuthUser, dto: ManualAttendanceDto): Promise<PunchResult> {
    return this.db.tenant(user.companyId, async (tx) => {
      await this.employees.findRow(tx, dto.employeeId);
      return this.record(tx, user.companyId, dto.employeeId, { kind: dto.kind, at: new Date(dto.at), method: 'manual' }, true);
    });
  }

  list(user: AuthUser, q: AttendanceQuery): Promise<AttendanceRecord[]> {
    const to = q.to ?? todayInCairo();
    const from = q.from ?? addDays(to, -30);
    return this.db.tenant(user.companyId, async (tx) => {
      const params: unknown[] = [from, to];
      const where = ['a.work_date between $1 and $2'];
      if (q.employeeId) where.push(`a.employee_id = $${params.push(q.employeeId)}`);
      if (user.role === 'manager') where.push(`(e.manager_id = $${params.push(user.employeeId)} or e.id = $${params.length})`);
      else if (!isHr(user) && user.role !== 'accountant') where.push(`e.id = $${params.push(user.employeeId)}`);
      const r = await tx.query(
        `select a.*, e.full_name as employee_name from attendance_records a join employees e on e.id = a.employee_id
         where ${where.join(' and ')} order by a.work_date desc, e.code`,
        params,
      );
      return r.rows.map(toRecord);
    });
  }

  /** Dashboard numbers for one day. */
  today(user: AuthUser, date = todayInCairo()) {
    return this.db.tenant(user.companyId, async (tx) => {
      const params: unknown[] = [date];
      let scope = '';
      if (user.role === 'manager') scope = `and (e.manager_id = $${params.push(user.employeeId)} or e.id = $${params.length})`;
      const r = await tx.query(
        `select count(*)::int as total,
                count(a.check_in)::int as present,
                count(*) filter (where a.late_minutes > 0)::int as late,
                count(*) filter (where a.check_in is not null and a.check_out is null)::int as "stillIn"
         from employees e left join attendance_records a on a.employee_id = e.id and a.work_date = $1
         where e.status = 'active' and e.hire_date <= $1 ${scope}`,
        params,
      );
      const s = r.rows[0];
      const onLeave = await tx.query(
        `select count(distinct l.employee_id)::int as n from leave_requests l join employees e on e.id = l.employee_id
         where l.status = 'approved' and $1 between l.start_date and l.end_date ${scope}`,
        params,
      );
      const leave = onLeave.rows[0].n as number;
      return { date, ...s, onLeave: leave, absent: Math.max(0, s.total - s.present - leave) };
    });
  }

  private ownEmployee(user: AuthUser): string {
    if (!user.employeeId) throw new ForbiddenException('Your account is not linked to an employee record.');
    return user.employeeId;
  }

  private async record(tx: Tx, companyId: string, employeeId: string, ev: PunchEvent, trusted = false): Promise<PunchResult> {
    const now = Date.now();
    const at = ev.at.getTime();
    if (Number.isNaN(at)) throw new BadRequestException('Invalid punch time.');
    if (!trusted) {
      if (at > now + MAX_CLOCK_SKEW_MS) throw new BadRequestException('Punch time is in the future.');
      if (at < now - MAX_OFFLINE_DAYS * 86_400_000) throw new BadRequestException(`Punches older than ${MAX_OFFLINE_DAYS} days must be added by HR.`);
    }
    const settings = await this.companies.settings(tx);
    const withinGeofence = this.checkLocation(companyId, settings, ev);

    if (ev.clientRef) {
      const dup = await tx.query('select at from attendance_events where client_ref = $1 and employee_id = $2', [ev.clientRef, employeeId]);
      if (dup.rows[0]) {
        const day = cairoParts(dup.rows[0].at).date;
        const rec = await tx.query('select * from attendance_records where employee_id = $1 and work_date = $2', [employeeId, day]);
        return { record: toRecord(rec.rows[0]), created: false };
      }
    }
    await tx.query(
      `insert into attendance_events (company_id, employee_id, kind, at, method, lat, lng, within_geofence, client_ref)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [companyId, employeeId, ev.kind, ev.at, ev.method, ev.lat ?? null, ev.lng ?? null, withinGeofence, ev.clientRef ?? null],
    );

    const { date: workDate } = cairoParts(ev.at);
    // Earliest check-in and latest check-out of the day win.
    const upsert =
      ev.kind === 'in'
        ? `insert into attendance_records (company_id, employee_id, work_date, check_in, check_in_method, within_geofence)
           values ($1, $2, $3, $4, $5, $6)
           on conflict (company_id, employee_id, work_date) do update set
             check_in_method = case when attendance_records.check_in is null or excluded.check_in < attendance_records.check_in
                                    then excluded.check_in_method else attendance_records.check_in_method end,
             within_geofence = case when attendance_records.check_in is null or excluded.check_in < attendance_records.check_in
                                    then excluded.within_geofence else attendance_records.within_geofence end,
             check_in = least(attendance_records.check_in, excluded.check_in)
           returning *`
        : `insert into attendance_records (company_id, employee_id, work_date, check_out)
           values ($1, $2, $3, $4)
           on conflict (company_id, employee_id, work_date) do update set
             check_out = greatest(attendance_records.check_out, excluded.check_out)
           returning *`;
    const params = ev.kind === 'in' ? [companyId, employeeId, workDate, ev.at, ev.method, withinGeofence] : [companyId, employeeId, workDate, ev.at];
    const row = (await tx.query(upsert, params)).rows[0];

    const late = row.check_in ? Math.max(0, cairoParts(row.check_in).minutes - hhmmToMinutes(settings.workStart)) : 0;
    const lateMinutes = late > settings.graceMinutes ? late : 0;
    const workedMinutes = row.check_in && row.check_out && row.check_out > row.check_in ? Math.floor((row.check_out - row.check_in) / 60_000) : 0;
    const updated = await tx.query('update attendance_records set late_minutes = $2, worked_minutes = $3 where id = $1 returning *', [
      row.id,
      lateMinutes,
      workedMinutes,
    ]);
    return { record: toRecord(updated.rows[0]), created: true };
  }

  /** Returns whether the punch is inside the office geofence (null when it cannot be told). */
  private checkLocation(companyId: string, settings: CompanySettings, ev: PunchEvent): boolean | null {
    if (ev.method === 'manual') return null;
    if (ev.method === 'qr') {
      if (!ev.qrToken || !verifyQrToken(this.qrSecret, companyId, ev.qrToken, ev.at.getTime())) {
        throw new UnprocessableEntityException('The QR code is not valid or has expired. Scan it again.');
      }
      // The QR screen is in the office, so a valid scan places the employee there.
      return true;
    }
    if (ev.lat === undefined || ev.lng === undefined) throw new BadRequestException('Location is required for GPS check-in.');
    if (!settings.geofence) return null;
    const inside = distanceMeters(settings.geofence, { lat: ev.lat, lng: ev.lng }) <= settings.geofence.radiusM;
    if (!inside && settings.requireGeofence) throw new UnprocessableEntityException('You are outside the office area.');
    return inside;
  }
}
