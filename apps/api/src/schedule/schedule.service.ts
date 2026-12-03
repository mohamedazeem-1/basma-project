import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DbService, type Tx } from '../db/db.service.js';
import { CompaniesService } from '../companies/companies.service.js';
import { AuditService } from '../audit/audit.module.js';
import type { AuthUser } from '../common/auth-user.js';
import { addDays, cairoParts, eachDay, weekday } from '../common/dates.js';
import type { CompanySettings } from '../companies/company-settings.js';
import { suggestedHolidays, SUGGESTED_YEARS } from './egypt-holidays.js';
import { dayFigures, longestWorkRun, shiftLength, shiftWarnings, type DayFigures, type DayPlan, type ShiftShape, type ShiftWarning } from './schedule-rules.js';
import type { CreateShiftDto, HolidayDto, RotaCellDto, UpdateHolidayDto, UpdateShiftDto } from './schedule.dto.js';

export interface Shift {
  id: string;
  name: string;
  startTime: string;
  endTime: string;
  breakMinutes: number;
  graceMinutes: number;
  workDays: number[];
  isActive: boolean;
  /** Hours of work a day (length − break). */
  workHours: number;
  employees: number;
  warnings: ShiftWarning[];
}

export interface Holiday {
  id: string;
  date: string;
  nameAr: string;
  nameEn: string;
  tentative: boolean;
}

/** Plans per employee per date. */
export type Plans = Map<string, Map<string, DayPlan>>;

const ROTA_MAX_DAYS = 62;

function toShift(r: Record<string, any>): Shift {
  const shape: ShiftShape = { startTime: r.start_time, endTime: r.end_time, breakMinutes: r.break_minutes, workDays: r.work_days };
  return {
    id: r.id,
    name: r.name,
    startTime: r.start_time,
    endTime: r.end_time,
    breakMinutes: r.break_minutes,
    graceMinutes: r.grace_minutes,
    workDays: r.work_days,
    isActive: r.is_active,
    workHours: Math.round(((shiftLength(r.start_time, r.end_time) - r.break_minutes) / 60) * 100) / 100,
    employees: r.employees ?? 0,
    warnings: shiftWarnings(shape),
  };
}

function toHoliday(r: Record<string, any>): Holiday {
  return { id: r.id, date: r.date, nameAr: r.name_ar, nameEn: r.name_en, tentative: r.tentative };
}

/** The company's working hours from settings, used for employees with no shift. */
function defaultShift(s: CompanySettings): Omit<DayPlan, 'dayType'> {
  const length = shiftLength(s.workStart, s.workEnd);
  return { shiftId: null, startTime: s.workStart, endTime: s.workEnd, breakMinutes: Math.max(0, length - s.hoursPerDay * 60), graceMinutes: s.graceMinutes };
}

/** Minutes from the local midnight of `workDate` to an instant (past 1440 for the next day). */
function minutesFrom(workDate: string, at: Date | null): number | null {
  if (!at) return null;
  const p = cairoParts(at);
  const days = Math.round((Date.parse(`${p.date}T00:00:00Z`) - Date.parse(`${workDate}T00:00:00Z`)) / 86_400_000);
  return days * 1440 + p.minutes;
}

/**
 * Shifts, the rota and official holidays, and what they mean for each attendance day: which
 * days are working days, when the shift starts and ends, and the lateness and overtime that
 * follow from the punches.
 */
@Injectable()
export class ScheduleService {
  constructor(
    private readonly db: DbService,
    private readonly companies: CompaniesService,
    private readonly audit: AuditService,
  ) {}

  // ── Plans ─────────────────────────────────────────────────────────────────

  /**
   * The plan for each employee and day in [from, to]: a holiday, a rest day, or a working day
   * on a given shift. Rota entries come first, then the employee's shift, then company hours.
   */
  async plans(tx: Tx, from: string, to: string, employeeIds?: string[]): Promise<Plans> {
    const settings = await this.companies.settings(tx);
    const emps = (
      await tx.query<{ id: string; shift_id: string | null }>(
        `select id, shift_id from employees ${employeeIds ? 'where id = any($1)' : ''}`,
        employeeIds ? [employeeIds] : [],
      )
    ).rows;
    const shifts = new Map((await tx.query('select * from shifts')).rows.map((s) => [s.id as string, s]));
    const holidays = new Set((await tx.query<{ date: string }>('select date from public_holidays where date between $1 and $2', [from, to])).rows.map((h) => h.date));
    const rota = new Map<string, string | null>();
    for (const a of (await tx.query('select employee_id, work_date, shift_id from shift_assignments where work_date between $1 and $2', [from, to])).rows) {
      rota.set(`${a.employee_id}|${a.work_date}`, a.shift_id);
    }
    const fallback = defaultShift(settings);
    const fromShift = (s: Record<string, any>): Omit<DayPlan, 'dayType'> => ({
      shiftId: s.id,
      startTime: s.start_time,
      endTime: s.end_time,
      breakMinutes: s.break_minutes,
      graceMinutes: s.grace_minutes,
    });

    const days = eachDay(from, to);
    const out: Plans = new Map();
    for (const e of emps) {
      const own = e.shift_id ? shifts.get(e.shift_id) : undefined;
      const m = new Map<string, DayPlan>();
      for (const d of days) {
        const key = `${e.id}|${d}`;
        let plan: DayPlan;
        if (rota.has(key)) {
          const s = rota.get(key) ? shifts.get(rota.get(key)!) : undefined;
          plan = s ? { dayType: 'work', ...fromShift(s) } : { dayType: 'rest', shiftId: null };
        } else if (own) {
          plan = own.work_days.includes(weekday(d)) ? { dayType: 'work', ...fromShift(own) } : { dayType: 'rest', shiftId: own.id };
        } else {
          plan = settings.weekendDays.includes(weekday(d)) ? { dayType: 'rest', shiftId: null } : { dayType: 'work', ...fallback };
        }
        // A holiday stays a holiday whatever the shift; work on it is paid as rest-day overtime.
        if (holidays.has(d)) plan = { ...plan, dayType: 'holiday' };
        m.set(d, plan);
      }
      out.set(e.id, m);
    }
    return out;
  }

  async plan(tx: Tx, employeeId: string, date: string): Promise<DayPlan> {
    return (await this.plans(tx, date, date, [employeeId])).get(employeeId)?.get(date) ?? { dayType: 'work', shiftId: null };
  }

  /** Working days for one employee in [from, to] (for leave requests). */
  async workingDays(tx: Tx, employeeId: string, from: string, to: string): Promise<number> {
    const m = (await this.plans(tx, from, to, [employeeId])).get(employeeId);
    return m ? [...m.values()].filter((p) => p.dayType === 'work').length : 0;
  }

  // ── Attendance figures ───────────────────────────────────────────────────

  figures(row: Record<string, any>, plan: DayPlan, settings: CompanySettings): DayFigures {
    return dayFigures(plan, minutesFrom(row.work_date, row.check_in), minutesFrom(row.work_date, row.check_out), settings);
  }

  /** Works out one attendance row against its plan and saves the figures. */
  async apply(tx: Tx, row: Record<string, any>, plan?: DayPlan, settings?: CompanySettings): Promise<Record<string, any>> {
    plan ??= await this.plan(tx, row.employee_id, row.work_date);
    settings ??= await this.companies.settings(tx);
    const f = this.figures(row, plan, settings);
    const r = await tx.query(
      `update attendance_records set late_minutes = $2, worked_minutes = $3, scheduled_minutes = $4, overtime_day_minutes = $5,
         overtime_night_minutes = $6, overtime_rest_minutes = $7, day_type = $8, shift_id = $9
       where id = $1 returning *`,
      [row.id, f.lateMinutes, f.workedMinutes, f.scheduledMinutes, f.overtimeDayMinutes, f.overtimeNightMinutes, f.overtimeRestMinutes, plan.dayType, plan.shiftId],
    );
    return r.rows[0];
  }

  /** Recalculates the attendance days in a range, after a shift, rota or holiday change, or before payroll. */
  async recompute(tx: Tx, from: string, to: string, employeeIds?: string[]): Promise<void> {
    const rows = (
      await tx.query(`select * from attendance_records where work_date between $1 and $2 ${employeeIds ? 'and employee_id = any($3)' : ''}`, employeeIds ? [from, to, employeeIds] : [from, to])
    ).rows;
    if (!rows.length) return;
    const plans = await this.plans(tx, from, to, employeeIds);
    const settings = await this.companies.settings(tx);
    for (const row of rows) {
      const plan = plans.get(row.employee_id)?.get(row.work_date);
      if (!plan) continue;
      const f = this.figures(row, plan, settings);
      const same =
        row.late_minutes === f.lateMinutes && row.worked_minutes === f.workedMinutes && row.scheduled_minutes === f.scheduledMinutes &&
        row.overtime_day_minutes === f.overtimeDayMinutes && row.overtime_night_minutes === f.overtimeNightMinutes &&
        row.overtime_rest_minutes === f.overtimeRestMinutes && row.day_type === plan.dayType && row.shift_id === plan.shiftId;
      if (!same) await this.apply(tx, row, plan, settings);
    }
  }

  // ── Shifts ───────────────────────────────────────────────────────────────

  shifts(user: AuthUser): Promise<Shift[]> {
    return this.db.tenant(user.companyId, async (tx) =>
      (
        await tx.query(
          `select s.*, (select count(*)::int from employees e where e.shift_id = s.id and e.status = 'active') as employees
           from shifts s order by s.is_active desc, s.start_time, s.name`,
        )
      ).rows.map(toShift),
    );
  }

  check(shape: ShiftShape): { warnings: ShiftWarning[]; workHours: number } {
    return { warnings: shiftWarnings(shape), workHours: Math.round(((shiftLength(shape.startTime, shape.endTime) - shape.breakMinutes) / 60) * 100) / 100 };
  }

  createShift(user: AuthUser, dto: CreateShiftDto): Promise<Shift> {
    this.assertBreak(dto.startTime, dto.endTime, dto.breakMinutes);
    return this.db.tenant(user.companyId, async (tx) => {
      const r = await tx.query(
        `insert into shifts (company_id, name, start_time, end_time, break_minutes, grace_minutes, work_days) values ($1, $2, $3, $4, $5, $6, $7) returning *`,
        [user.companyId, dto.name.trim(), dto.startTime, dto.endTime, dto.breakMinutes, dto.graceMinutes, dto.workDays.sort()],
      );
      const s = toShift(r.rows[0]);
      await this.audit.record(tx, user, { action: 'shift.create', entity: 'shift', entityId: s.id, entityLabel: s.name, changes: { startTime: s.startTime, endTime: s.endTime, breakMinutes: s.breakMinutes, workDays: s.workDays } });
      return s;
    });
  }

  updateShift(user: AuthUser, id: string, dto: UpdateShiftDto): Promise<Shift> {
    return this.db.tenant(user.companyId, async (tx) => {
      const cur = (await tx.query('select * from shifts where id = $1 for update', [id])).rows[0];
      if (!cur) throw new NotFoundException('Shift not found.');
      const next = {
        name: dto.name?.trim() ?? cur.name,
        start_time: dto.startTime ?? cur.start_time,
        end_time: dto.endTime ?? cur.end_time,
        break_minutes: dto.breakMinutes ?? cur.break_minutes,
        grace_minutes: dto.graceMinutes ?? cur.grace_minutes,
        work_days: dto.workDays ? [...dto.workDays].sort() : cur.work_days,
        is_active: dto.isActive ?? cur.is_active,
      };
      this.assertBreak(next.start_time, next.end_time, next.break_minutes);
      const r = await tx.query(
        `update shifts set name = $2, start_time = $3, end_time = $4, break_minutes = $5, grace_minutes = $6, work_days = $7, is_active = $8 where id = $1 returning *`,
        [id, next.name, next.start_time, next.end_time, next.break_minutes, next.grace_minutes, next.work_days, next.is_active],
      );
      const changes: Record<string, unknown> = {};
      for (const [k, col] of [['name', 'name'], ['startTime', 'start_time'], ['endTime', 'end_time'], ['breakMinutes', 'break_minutes'], ['graceMinutes', 'grace_minutes'], ['workDays', 'work_days'], ['isActive', 'is_active']] as const) {
        if (JSON.stringify(cur[col]) !== JSON.stringify(r.rows[0][col])) changes[k] = { from: cur[col], to: r.rows[0][col] };
      }
      if (Object.keys(changes).length) {
        await this.audit.record(tx, user, { action: 'shift.update', entity: 'shift', entityId: id, entityLabel: next.name, changes });
        // Days already worked on this shift in open months are measured again.
        await this.recompute(tx, this.openFrom(), this.today());
      }
      return toShift(r.rows[0]);
    });
  }

  deleteShift(user: AuthUser, id: string): Promise<void> {
    return this.db.tenant(user.companyId, async (tx) => {
      const cur = (await tx.query('select name from shifts where id = $1', [id])).rows[0];
      if (!cur) throw new NotFoundException('Shift not found.');
      const used = (await tx.query(`select count(*)::int as n from attendance_records where shift_id = $1`, [id])).rows[0].n as number;
      // A shift days were measured against is kept for the record: switch it off instead.
      if (used) throw new BadRequestException('Attendance was recorded on this shift. Turn it off instead of deleting it.');
      await tx.query('delete from shifts where id = $1', [id]);
      await this.audit.record(tx, user, { action: 'shift.delete', entity: 'shift', entityId: id, entityLabel: cur.name });
    });
  }

  // ── Rota ─────────────────────────────────────────────────────────────────

  rota(user: AuthUser, from: string, to: string) {
    this.assertRange(from, to);
    return this.db.tenant(user.companyId, async (tx) => {
      const emps = (
        await tx.query(
          `select e.id, e.code, e.full_name, e.shift_id from employees e
           where e.status = 'active' and e.hire_date <= $1 ${user.role === 'manager' ? 'and e.manager_id = $2' : ''} order by e.full_name`,
          user.role === 'manager' ? [to, user.employeeId] : [to],
        )
      ).rows;
      const ids = emps.map((e) => e.id as string);
      const plans = await this.plans(tx, from, to, ids);
      const overrides = new Set(
        (await tx.query('select employee_id, work_date from shift_assignments where work_date between $1 and $2', [from, to])).rows.map((a) => `${a.employee_id}|${a.work_date}`),
      );
      const holidays = (await tx.query('select * from public_holidays where date between $1 and $2 order by date', [from, to])).rows.map(toHoliday);
      return {
        from,
        to,
        holidays,
        employees: emps.map((e) => {
          const days = eachDay(from, to).map((d) => {
            const p = plans.get(e.id)!.get(d)!;
            return { date: d, dayType: p.dayType, shiftId: p.shiftId, startTime: p.startTime ?? null, endTime: p.endTime ?? null, override: overrides.has(`${e.id}|${d}`) };
          });
          return {
            id: e.id as string,
            code: e.code as string,
            fullName: e.full_name as string,
            shiftId: e.shift_id as string | null,
            days,
            warnings: this.runWarnings(days.map((d) => ({ date: d.date, works: d.dayType === 'work' }))),
          };
        }),
      };
    });
  }

  saveRota(user: AuthUser, cells: RotaCellDto[]) {
    if (!cells.length) return Promise.resolve({ saved: 0, warnings: [] as Array<{ employeeId: string; warnings: ShiftWarning[] }> });
    const dates = cells.map((c) => c.date).sort();
    const from = dates[0]!;
    const to = dates[dates.length - 1]!;
    this.assertRange(from, to);
    return this.db.tenant(user.companyId, async (tx) => {
      const empIds = [...new Set(cells.map((c) => c.employeeId))];
      const scope = user.role === 'manager' ? 'and manager_id = $2' : '';
      const ok = (await tx.query(`select id from employees where id = any($1) ${scope}`, user.role === 'manager' ? [empIds, user.employeeId] : [empIds])).rows;
      if (ok.length !== empIds.length) throw new NotFoundException('Employee not found.');
      const shiftIds = [...new Set(cells.map((c) => c.shiftId).filter(Boolean))] as string[];
      if (shiftIds.length) {
        const found = (await tx.query('select id from shifts where id = any($1) and is_active', [shiftIds])).rowCount;
        if (found !== shiftIds.length) throw new BadRequestException('Unknown or switched-off shift.');
      }
      for (const c of cells) {
        if (c.shiftId || c.off) {
          await tx.query(
            `insert into shift_assignments (company_id, employee_id, work_date, shift_id) values ($1, $2, $3, $4)
             on conflict (employee_id, work_date) do update set shift_id = excluded.shift_id`,
            [user.companyId, c.employeeId, c.date, c.off ? null : c.shiftId],
          );
        } else {
          await tx.query('delete from shift_assignments where employee_id = $1 and work_date = $2', [c.employeeId, c.date]);
        }
      }
      await this.recompute(tx, from, to, empIds);
      // Seven working days in a row anywhere around the change breaks the weekly rest rule.
      const plans = await this.plans(tx, addDays(from, -6), addDays(to, 6), empIds);
      const warnings = empIds
        .map((id) => ({ employeeId: id, warnings: this.runWarnings([...plans.get(id)!.entries()].map(([date, p]) => ({ date, works: p.dayType === 'work' }))) }))
        .filter((w) => w.warnings.length);
      return { saved: cells.length, warnings };
    });
  }

  private runWarnings(days: Array<{ date: string; works: boolean }>): ShiftWarning[] {
    return longestWorkRun(days) >= 7 ? [{ code: 'SEVEN_DAYS_IN_A_ROW', message: 'Seven working days in a row: the law needs a paid rest day after six.' }] : [];
  }

  // ── Holidays ─────────────────────────────────────────────────────────────

  holidays(user: AuthUser, year: number): Promise<Holiday[]> {
    return this.db.tenant(user.companyId, async (tx) =>
      (await tx.query(`select * from public_holidays where date between $1 and $2 order by date`, [`${year}-01-01`, `${year}-12-31`])).rows.map(toHoliday),
    );
  }

  /** Basma's suggested list for a year, marking the dates the company already has. */
  suggestions(user: AuthUser, year: number) {
    return this.db.tenant(user.companyId, async (tx) => {
      const have = new Set((await tx.query<{ date: string }>(`select date from public_holidays where date between $1 and $2`, [`${year}-01-01`, `${year}-12-31`])).rows.map((r) => r.date));
      return { year, available: SUGGESTED_YEARS, holidays: suggestedHolidays(year).map((h) => ({ ...h, added: have.has(h.date) })) };
    });
  }

  /** Copies the suggested holidays for a year; dates the company already has are left alone. */
  importHolidays(user: AuthUser, year: number): Promise<{ added: number; holidays: Holiday[] }> {
    return this.db.tenant(user.companyId, async (tx) => {
      let added = 0;
      for (const h of suggestedHolidays(year)) {
        const r = await tx.query(
          `insert into public_holidays (company_id, date, name_ar, name_en, tentative) values ($1, $2, $3, $4, $5) on conflict (company_id, date) do nothing`,
          [user.companyId, h.date, h.nameAr, h.nameEn, h.tentative],
        );
        added += r.rowCount ?? 0;
      }
      if (added) {
        await this.audit.record(tx, user, { action: 'holiday.import', entity: 'holiday', entityLabel: String(year), changes: { added } });
        await this.recompute(tx, `${year}-01-01`, `${year}-12-31`);
      }
      const list = (await tx.query(`select * from public_holidays where date between $1 and $2 order by date`, [`${year}-01-01`, `${year}-12-31`])).rows.map(toHoliday);
      return { added, holidays: list };
    });
  }

  addHoliday(user: AuthUser, dto: HolidayDto): Promise<Holiday> {
    return this.db.tenant(user.companyId, async (tx) => {
      const r = await tx.query(
        `insert into public_holidays (company_id, date, name_ar, name_en, tentative) values ($1, $2, $3, $4, $5) returning *`,
        [user.companyId, dto.date, dto.nameAr.trim(), dto.nameEn.trim(), dto.tentative ?? false],
      );
      await this.audit.record(tx, user, { action: 'holiday.create', entity: 'holiday', entityId: r.rows[0].id, entityLabel: `${dto.date} · ${dto.nameAr}` });
      await this.recompute(tx, dto.date, dto.date);
      return toHoliday(r.rows[0]);
    });
  }

  updateHoliday(user: AuthUser, id: string, dto: UpdateHolidayDto): Promise<Holiday> {
    return this.db.tenant(user.companyId, async (tx) => {
      const cur = (await tx.query('select * from public_holidays where id = $1 for update', [id])).rows[0];
      if (!cur) throw new NotFoundException('Holiday not found.');
      const r = await tx.query(
        `update public_holidays set date = $2, name_ar = $3, name_en = $4, tentative = $5 where id = $1 returning *`,
        [id, dto.date ?? cur.date, dto.nameAr?.trim() ?? cur.name_ar, dto.nameEn?.trim() ?? cur.name_en, dto.tentative ?? cur.tentative],
      );
      const h = toHoliday(r.rows[0]);
      const changes: Record<string, unknown> = {};
      if (h.date !== cur.date) changes.date = { from: cur.date, to: h.date };
      if (h.nameAr !== cur.name_ar) changes.nameAr = { from: cur.name_ar, to: h.nameAr };
      if (h.tentative !== cur.tentative) changes.tentative = { from: cur.tentative, to: h.tentative };
      if (Object.keys(changes).length) {
        await this.audit.record(tx, user, { action: 'holiday.update', entity: 'holiday', entityId: id, entityLabel: `${h.date} · ${h.nameAr}`, changes });
      }
      await this.recompute(tx, cur.date, cur.date);
      await this.recompute(tx, h.date, h.date);
      return h;
    });
  }

  deleteHoliday(user: AuthUser, id: string): Promise<void> {
    return this.db.tenant(user.companyId, async (tx) => {
      const cur = (await tx.query('delete from public_holidays where id = $1 returning *', [id])).rows[0];
      if (!cur) throw new NotFoundException('Holiday not found.');
      await this.audit.record(tx, user, { action: 'holiday.delete', entity: 'holiday', entityId: id, entityLabel: `${cur.date} · ${cur.name_ar}` });
      await this.recompute(tx, cur.date, cur.date);
    });
  }

  // ── Helpers ──────────────────────────────────────────────────────────────

  private today(): string {
    return cairoParts(new Date()).date;
  }

  /** Start of last month: earlier months are normally paid and approved already. */
  private openFrom(): string {
    const t = this.today();
    const d = new Date(`${t.slice(0, 7)}-01T00:00:00Z`);
    d.setUTCMonth(d.getUTCMonth() - 1);
    return d.toISOString().slice(0, 10);
  }

  private assertBreak(start: string, end: string, breakMinutes: number): void {
    if (breakMinutes >= shiftLength(start, end)) throw new BadRequestException('The break is as long as the shift.');
  }

  private assertRange(from: string, to: string): void {
    if (to < from) throw new BadRequestException('"to" is before "from".');
    if (eachDay(from, to).length > ROTA_MAX_DAYS) throw new BadRequestException(`At most ${ROTA_MAX_DAYS} days at a time.`);
  }
}
