/**
 * Pure scheduling maths: Labour Law 14/2025 checks for a shift, and how one attendance day
 * splits into lateness and overtime. No database here, so it is unit tested directly.
 */
import { hhmmToMinutes } from '../common/dates.js';

export interface ShiftShape {
  startTime: string;
  endTime: string;
  breakMinutes: number;
  workDays: number[];
}

export interface ShiftWarning {
  code: 'WORK_OVER_8H' | 'PRESENCE_OVER_10H' | 'BREAK_TOO_SHORT' | 'WEEK_OVER_48H' | 'NO_WEEKLY_REST' | 'SEVEN_DAYS_IN_A_ROW';
  message: string;
}

/** Minutes from start to end, past midnight when end is earlier than start. */
export function shiftLength(startTime: string, endTime: string): number {
  const s = hhmmToMinutes(startTime);
  const e = hhmmToMinutes(endTime);
  return e > s ? e - s : e + 1440 - s;
}

/**
 * Law 14/2025: at most 8 hours' work a day and 48 a week, at most 10 hours on the premises
 * including breaks, a break of at least one hour with no more than 5 hours in a row, and a paid
 * rest day after 6 working days. These are warnings: some categories have ministerial exceptions.
 */
export function shiftWarnings(s: ShiftShape): ShiftWarning[] {
  const out: ShiftWarning[] = [];
  const presence = shiftLength(s.startTime, s.endTime);
  const work = Math.max(0, presence - s.breakMinutes);
  if (work > 8 * 60) out.push({ code: 'WORK_OVER_8H', message: `${(work / 60).toFixed(1)} hours of work a day; the law allows 8.` });
  if (presence > 10 * 60) out.push({ code: 'PRESENCE_OVER_10H', message: `${(presence / 60).toFixed(1)} hours on the premises; the law allows 10 including breaks.` });
  if (work > 5 * 60 && s.breakMinutes < 60) out.push({ code: 'BREAK_TOO_SHORT', message: 'More than 5 hours in a row needs a break of at least one hour.' });
  if (work * s.workDays.length > 48 * 60) out.push({ code: 'WEEK_OVER_48H', message: `${((work * s.workDays.length) / 60).toFixed(1)} hours a week; the law allows 48.` });
  if (s.workDays.length > 6) out.push({ code: 'NO_WEEKLY_REST', message: 'Every week needs a paid rest day of at least 24 hours.' });
  return out;
}

/** Longest run of consecutive working days in a list of (date, works) in date order. */
export function longestWorkRun(days: Array<{ date: string; works: boolean }>): number {
  let best = 0;
  let run = 0;
  for (const d of days) {
    run = d.works ? run + 1 : 0;
    best = Math.max(best, run);
  }
  return best;
}

export type DayType = 'work' | 'rest' | 'holiday';

export interface DayPlan {
  dayType: DayType;
  shiftId: string | null;
  /** Only for work days. */
  startTime?: string;
  endTime?: string;
  breakMinutes?: number;
  graceMinutes?: number;
}

export interface DayFigures {
  lateMinutes: number;
  workedMinutes: number;
  scheduledMinutes: number;
  overtimeDayMinutes: number;
  overtimeNightMinutes: number;
  overtimeRestMinutes: number;
}

export interface OvertimeSettings {
  overtimeMinMinutes: number;
  nightStart: string;
  nightEnd: string;
}

/** Minutes of [from, to) (minutes from the work day's midnight, may pass 1440) inside the night window. */
export function nightMinutes(from: number, to: number, nightStart: string, nightEnd: string): number {
  const ns = hhmmToMinutes(nightStart);
  const ne = hhmmToMinutes(nightEnd);
  // The night windows that can touch the interval: the one starting the evening before, and the
  // following ones, each [ns, ne) and wrapping past midnight when ne <= ns.
  let total = 0;
  for (let day = -1; day <= Math.ceil(to / 1440); day++) {
    const ws = day * 1440 + ns;
    const we = day * 1440 + (ne > ns ? ne : ne + 1440);
    total += Math.max(0, Math.min(to, we) - Math.max(from, ws));
  }
  return total;
}

/**
 * One attendance day.
 *  - Work day: late = check-in after shift start, beyond the grace minutes. Overtime = time after
 *    the shift's end, if at least the company minimum, split into day and night by the night
 *    window. Arriving early is not overtime.
 *  - Rest day or holiday: every minute worked is rest-day overtime.
 * checkIn / checkOut are minutes from the work day's local midnight (checkOut may pass 1440).
 */
export function dayFigures(plan: DayPlan, checkIn: number | null, checkOut: number | null, o: OvertimeSettings): DayFigures {
  const worked = checkIn !== null && checkOut !== null && checkOut > checkIn ? checkOut - checkIn : 0;
  const zero = { lateMinutes: 0, workedMinutes: worked, scheduledMinutes: 0, overtimeDayMinutes: 0, overtimeNightMinutes: 0, overtimeRestMinutes: 0 };
  if (plan.dayType !== 'work') return { ...zero, overtimeRestMinutes: worked };

  const start = hhmmToMinutes(plan.startTime!);
  const end = start + shiftLength(plan.startTime!, plan.endTime!);
  const late = checkIn !== null ? Math.max(0, checkIn - start) : 0;
  const figures = { ...zero, lateMinutes: late > (plan.graceMinutes ?? 0) ? late : 0, scheduledMinutes: Math.max(0, end - start - (plan.breakMinutes ?? 0)) };
  if (checkIn === null || checkOut === null || checkOut - end < o.overtimeMinMinutes) return figures;
  const from = Math.max(end, checkIn);
  const night = nightMinutes(from, checkOut, o.nightStart, o.nightEnd);
  return { ...figures, overtimeNightMinutes: night, overtimeDayMinutes: checkOut - from - night };
}
