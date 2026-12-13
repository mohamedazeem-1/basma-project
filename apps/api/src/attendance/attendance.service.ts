import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException, UnprocessableEntityException, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { sniff, type UploadedFile } from '../documents/documents.service.js';
import { createHmac } from 'node:crypto';
import { DbService, type Tx } from '../db/db.service.js';
import { CompaniesService } from '../companies/companies.service.js';
import { EmployeesService } from '../employees/employees.service.js';
import { isHr, type AuthUser } from '../common/auth-user.js';
import { config } from '../config.js';
import { ScheduleService } from '../schedule/schedule.service.js';
import { addDays, cairoParts, hhmmToMinutes, todayInCairo, weekday } from '../common/dates.js';
import type { CompanySettings } from '../companies/company-settings.js';
import { distanceMeters } from './geo.js';
import { issueQrToken, verifyQrToken } from './qr.js';
import type { AttendanceQuery, ManualAttendanceDto, PunchDto, SyncEventDto } from './attendance.dto.js';
import { FilesService } from '../files/files.service.js';

/** Offline punches older than this are refused (HR can add them manually). */
const MAX_OFFLINE_DAYS = 7;
const MAX_CLOCK_SKEW_MS = 2 * 60 * 1000;

/** The wording of the consent screen. Changing it asks every employee again. */
export const CONSENT_VERSION = '2026-12';
export const SELFIE_MAX_BYTES = 2 * 1024 * 1024;
/** A selfie is sent right after its check-in; later than this it is refused. */
const SELFIE_WINDOW = '15 minutes';

export interface AttendanceConsent {
  granted: boolean;
  decidedAt: string;
  /** False when the employee answered an older wording and should be asked again. */
  current: boolean;
}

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
  /** Working day, weekly rest day or official holiday, and the shift it was measured against. */
  dayType: 'work' | 'rest' | 'holiday';
  shiftId: string | null;
  scheduledMinutes: number;
  overtimeDayMinutes: number;
  overtimeNightMinutes: number;
  /** Work on a rest day or holiday. */
  overtimeRestMinutes: number;
  /** The check-in selfie, if one was taken and not yet deleted. */
  selfieId: string | null;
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
    dayType: r.day_type,
    shiftId: r.shift_id,
    scheduledMinutes: r.scheduled_minutes,
    overtimeDayMinutes: r.overtime_day_minutes,
    overtimeNightMinutes: r.overtime_night_minutes,
    overtimeRestMinutes: r.overtime_rest_minutes,
    selfieId: r.selfie_id ?? null,
  };
}

@Injectable()
export class AttendanceService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger('Attendance');
  private purgeTimer: NodeJS.Timeout | undefined;
  /** QR codes are signed with a key derived from the JWT secret. */
  private readonly qrSecret = createHmac('sha256', config.jwtSecret).update('attendance-qr').digest('base64url');

  constructor(
    private readonly db: DbService,
    private readonly companies: CompaniesService,
    private readonly employees: EmployeesService,
    private readonly schedule: ScheduleService,
    private readonly files: FilesService,
  ) {}

  /** Selfies older than 90 days are deleted: once at start-up, then every hour. */
  onModuleInit(): void {
    const purge = () =>
      this.db
        .transaction((tx) => tx.query('select purge_expired_selfies() as n'))
        .then((r) => r.rows[0].n > 0 && this.log.log(`Deleted ${r.rows[0].n} expired selfie(s)`))
        .catch((err) => this.log.warn(`Selfie purge failed: ${err.message}`));
    void purge();
    this.purgeTimer = setInterval(purge, 60 * 60 * 1000);
    this.purgeTimer.unref();
  }

  onModuleDestroy(): void {
    clearInterval(this.purgeTimer);
  }

  /** The employee's answer, and whether they are asked at all: remote staff check in with one tap. */
  consent(user: AuthUser): Promise<{ consent: AttendanceConsent | null; version: string; remote: boolean }> {
    const employeeId = this.ownEmployee(user);
    return this.db.tenant(user.companyId, async (tx) => {
      const r = await tx.query('select granted, policy_version, decided_at from attendance_consents where employee_id = $1', [employeeId]);
      const row = r.rows[0];
      return {
        version: CONSENT_VERSION,
        remote: await this.worksRemotely(tx, employeeId, await this.companies.settings(tx)),
        consent: row ? { granted: row.granted, decidedAt: row.decided_at.toISOString(), current: row.policy_version === CONSENT_VERSION } : null,
      };
    });
  }

  /** Agree to location + selfie at check-in, or decline and use the office QR code only. */
  setConsent(user: AuthUser, granted: boolean): Promise<{ consent: AttendanceConsent; version: string }> {
    const employeeId = this.ownEmployee(user);
    return this.db.tenant(user.companyId, async (tx) => {
      const r = await tx.query(
        `insert into attendance_consents (employee_id, company_id, granted, policy_version) values ($1, $2, $3, $4)
         on conflict (employee_id) do update set granted = excluded.granted, policy_version = excluded.policy_version, decided_at = now()
         returning granted, decided_at`,
        [employeeId, user.companyId, granted, CONSENT_VERSION],
      );
      return { version: CONSENT_VERSION, consent: { granted: r.rows[0].granted, decidedAt: r.rows[0].decided_at.toISOString(), current: true } };
    });
  }

  /** The selfie for a check-in the phone just sent (matched by its clientRef). */
  async uploadSelfie(user: AuthUser, clientRef: string, file: UploadedFile | undefined): Promise<{ id: string }> {
    const employeeId = this.ownEmployee(user);
    if (!file?.buffer?.length) throw new BadRequestException('Attach the photo.');
    if (file.size > SELFIE_MAX_BYTES) throw new BadRequestException('The photo is larger than 2 MB.');
    const mime = sniff(file.buffer);
    if (mime !== 'image/jpeg' && mime !== 'image/png') throw new BadRequestException('Only JPG or PNG photos.');
    const key = await this.files.save(user.companyId, 'selfies', file.buffer);
    return this.db.tenant(user.companyId, async (tx) => {
      await this.assertConsent(tx, employeeId);
      const ev = await tx.query(
        `select id from attendance_events where employee_id = $1 and client_ref = $2 and kind = 'in' and received_at > now() - interval '${SELFIE_WINDOW}'`,
        [employeeId, clientRef],
      );
      if (!ev.rows[0]) throw new NotFoundException('No recent check-in matches this photo.');
      const r = await tx.query(
        `insert into attendance_selfies (company_id, employee_id, event_id, mime, size_bytes, storage_key) values ($1, $2, $3, $4, $5, $6)
         on conflict (event_id) do update set mime = excluded.mime, size_bytes = excluded.size_bytes, content = null, storage_key = excluded.storage_key, created_at = now()
         returning id`,
        [user.companyId, employeeId, ev.rows[0].id, mime, file.size, key],
      );
      return { id: r.rows[0].id };
    }).catch((err) => {
      this.files.discard(key);
      throw err;
    });
  }

  /** The photo itself: for HR, the employee's manager, or the employee. */
  selfie(user: AuthUser, id: string): Promise<{ mime: string; content: Buffer }> {
    return this.db.tenant(user.companyId, async (tx) => {
      const r = await tx.query(
        'select s.mime, s.content, s.storage_key, s.employee_id, e.manager_id from attendance_selfies s join employees e on e.id = s.employee_id where s.id = $1',
        [id],
      );
      const row = r.rows[0];
      const allowed = row && (isHr(user) || row.employee_id === user.employeeId || (user.role === 'manager' && row.manager_id === user.employeeId));
      // The same answer whether it is missing or not yours, so ids can't be probed.
      if (!allowed) throw new NotFoundException('Photo not found.');
      const content = await this.files.read(row.content, row.storage_key);
      if (!content) throw new NotFoundException('Photo not found.');
      return { mime: row.mime, content };
    });
  }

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
        `select a.*, e.full_name as employee_name, sf.id as selfie_id
         from attendance_records a join employees e on e.id = a.employee_id
         left join lateral (
           select s.id from attendance_events ev join attendance_selfies s on s.event_id = ev.id
           where ev.employee_id = a.employee_id and ev.kind = 'in' and ev.at = a.check_in limit 1
         ) sf on true
         where ${where.join(' and ')} order by a.work_date desc, e.code`,
        params,
      );
      return r.rows.map(toRecord);
    });
  }

  /**
   * Everyone the user leads (a manager's direct reports; HR and owners: all active staff)
   * with their day: screen 05-mobile-manager/06-team-attendance.
   */
  team(user: AuthUser, date = todayInCairo()) {
    return this.db.tenant(user.companyId, async (tx) => {
      const params: unknown[] = [date];
      let scope = '';
      if (!isHr(user)) {
        if (user.role !== 'manager' || !user.employeeId) throw new ForbiddenException();
        scope = `and e.manager_id = $${params.push(user.employeeId)}`;
      }
      const r = await tx.query(
        `select e.id, e.full_name, e.job_title, e.phone, a.check_in, a.check_out, a.check_in_method, a.within_geofence, a.late_minutes, sf.id as selfie_id,
                exists (select 1 from leave_requests l where l.employee_id = e.id and l.status = 'approved' and $1 between l.start_date and l.end_date) as on_leave
         from employees e
         left join attendance_records a on a.employee_id = e.id and a.work_date = $1
         left join lateral (
           select s.id from attendance_events ev join attendance_selfies s on s.event_id = ev.id
           where ev.employee_id = e.id and ev.kind = 'in' and ev.at = a.check_in limit 1
         ) sf on true
         where e.status = 'active' and e.hire_date <= $1 ${scope}
         order by e.full_name`,
        params,
      );
      const plans = await this.schedule.plans(tx, date, date, r.rows.map((x) => x.id));
      const dayOf = (id: string) => plans.get(id)?.get(date)?.dayType ?? 'work';
      const members = r.rows.map((x) => ({
        employeeId: x.id as string,
        fullName: x.full_name as string,
        jobTitle: x.job_title as string | null,
        phone: x.phone as string | null,
        checkIn: x.check_in?.toISOString() ?? null,
        checkOut: x.check_out?.toISOString() ?? null,
        method: x.check_in_method as string | null,
        withinGeofence: x.within_geofence as boolean | null,
        lateMinutes: (x.late_minutes as number | null) ?? 0,
        selfieId: x.selfie_id as string | null,
        status: (x.check_in
          ? x.late_minutes > 0 ? 'late' : 'onTime'
          : x.on_leave ? 'leave'
          : dayOf(x.id) === 'holiday' ? 'holiday'
          : dayOf(x.id) === 'rest' ? 'off'
          : 'absent') as 'onTime' | 'late' | 'leave' | 'absent' | 'off' | 'holiday',
      }));
      const count = (s: string) => members.filter((m) => m.status === s).length;
      const holiday = (await tx.query('select name_ar, name_en from public_holidays where date = $1', [date])).rows[0];
      return {
        date,
        // Nobody is due in (rest day or holiday for everyone in the list).
        restDay: members.length > 0 && members.every((m) => dayOf(m.employeeId) !== 'work'),
        holiday: holiday ? { nameAr: holiday.name_ar as string, nameEn: holiday.name_en as string } : null,
        present: count('onTime') + count('late'),
        late: count('late'),
        onLeave: count('leave'),
        absent: count('absent'),
        total: members.length,
        members,
      };
    });
  }

  /** Dashboard numbers for one day. */
  today(user: AuthUser, date = todayInCairo()) {
    return this.db.tenant(user.companyId, async (tx) => {
      const params: unknown[] = [date];
      let scope = '';
      if (user.role === 'manager') scope = `and (e.manager_id = $${params.push(user.employeeId)} or e.id = $${params.length})`;
      // An employee sees only their own day, never the company's numbers.
      else if (!isHr(user) && user.role !== 'accountant') scope = `and e.id = $${params.push(user.employeeId)}`;
      const r = await tx.query(
        `select e.id, a.check_in, a.check_out, coalesce(a.late_minutes, 0) as late_minutes,
                exists (select 1 from leave_requests l where l.employee_id = e.id and l.status = 'approved' and $1 between l.start_date and l.end_date) as on_leave
         from employees e left join attendance_records a on a.employee_id = e.id and a.work_date = $1
         where e.status = 'active' and e.hire_date <= $1 ${scope}`,
        params,
      );
      const plans = await this.schedule.plans(tx, date, date, r.rows.map((x) => x.id));
      const due = (id: string) => (plans.get(id)?.get(date)?.dayType ?? 'work') === 'work';
      const rows = r.rows;
      const present = rows.filter((x) => x.check_in).length;
      const onLeave = rows.filter((x) => !x.check_in && x.on_leave).length;
      return {
        date,
        total: rows.length,
        present,
        late: rows.filter((x) => x.late_minutes > 0).length,
        stillIn: rows.filter((x) => x.check_in && !x.check_out).length,
        onLeave,
        // Absent: due in today (not a rest day or holiday for them), no check-in, not on leave.
        absent: rows.filter((x) => !x.check_in && !x.on_leave && due(x.id)).length,
        off: rows.filter((x) => !x.check_in && !x.on_leave && !due(x.id)).length,
      };
    });
  }

  /**
   * The last `days` full days, ending yesterday (today is still going on): who was due in and
   * what they did. Today's staff only; a manager sees the same people as in today().
   */
  trend(user: AuthUser, days = 14): Promise<Array<{ date: string; onTime: number; late: number; absent: number; onLeave: number }>> {
    const to = addDays(todayInCairo(), -1);
    const from = addDays(to, 1 - days);
    return this.db.tenant(user.companyId, async (tx) => {
      const params: unknown[] = [to];
      const scope = user.role === 'manager' ? `and (manager_id = $${params.push(user.employeeId)} or id = $${params.length})` : '';
      const staff = (await tx.query<{ id: string; hire_date: string }>(`select id, hire_date from employees where status = 'active' and hire_date <= $1 ${scope}`, params)).rows;
      const ids = staff.map((e) => e.id);
      const records = await tx.query('select employee_id, work_date, late_minutes from attendance_records where work_date between $1 and $2 and check_in is not null and employee_id = any($3)', [from, to, ids]);
      const leaves = await tx.query("select employee_id, start_date, end_date from leave_requests where status = 'approved' and start_date <= $2 and end_date >= $1 and employee_id = any($3)", [from, to, ids]);
      const late = new Map<string, boolean>(records.rows.map((r) => [`${r.employee_id}|${r.work_date}`, r.late_minutes > 0]));
      const plans = await this.schedule.plans(tx, from, to, ids);
      return Array.from({ length: days }, (_, i) => {
        const date = addDays(from, i);
        const day = { date, onTime: 0, late: 0, absent: 0, onLeave: 0 };
        for (const e of staff) {
          if (e.hire_date > date) continue;
          const came = late.get(`${e.id}|${date}`);
          if (came !== undefined) day[came ? 'late' : 'onTime']++;
          else if ((plans.get(e.id)?.get(date)?.dayType ?? 'work') !== 'work') continue;
          else if (leaves.rows.some((l) => l.employee_id === e.id && l.start_date <= date && l.end_date >= date)) day.onLeave++;
          else day.absent++;
        }
        return day;
      });
    });
  }

  /** The whole company works remotely, or this employee's contract says so. */
  private async worksRemotely(tx: Tx, employeeId: string, settings: CompanySettings): Promise<boolean> {
    if (settings.remoteWork) return true;
    return (await tx.query('select work_mode from employees where id = $1', [employeeId])).rows[0]?.work_mode === 'remote';
  }

  private async assertConsent(tx: Tx, employeeId: string): Promise<void> {
    const r = await tx.query('select granted from attendance_consents where employee_id = $1', [employeeId]);
    if (!r.rows[0]?.granted) {
      throw new ForbiddenException('Agree to location and selfie at check-in first, or check in with the office QR code.');
    }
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
    // GPS punches need the employee's consent to location; the QR code does not take any.
    const settings = await this.companies.settings(tx);
    const remote = await this.worksRemotely(tx, employeeId, settings);
    if (!trusted && ev.method === 'gps' && !(remote && ev.lat === undefined)) await this.assertConsent(tx, employeeId);
    const withinGeofence = remote && ev.method === 'gps' ? null : this.checkLocation(companyId, settings, ev);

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

    let { date: workDate } = cairoParts(ev.at);
    // A night shift's check-out after midnight belongs to the day it started: yesterday's
    // record is still open, today has no check-in, and the shift is under 16 hours long.
    if (ev.kind === 'out') {
      const prev = addDays(workDate, -1);
      const open = await tx.query(
        `select y.check_in from attendance_records y
         where y.employee_id = $1 and y.work_date = $2 and y.check_in is not null and y.check_out is null
           and not exists (select 1 from attendance_records t where t.employee_id = $1 and t.work_date = $3 and t.check_in is not null)`,
        [employeeId, prev, workDate],
      );
      if (open.rows[0] && ev.at.getTime() - open.rows[0].check_in.getTime() < 16 * 3_600_000) workDate = prev;
    }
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

    // Lateness and overtime against the employee's shift that day (or rest day / holiday).
    const updated = await this.schedule.apply(tx, row, undefined, settings);
    return { record: toRecord(updated), created: true };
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
