/** Per-company settings stored in companies.settings (jsonb). Missing keys fall back to these defaults. */
export interface CompanySettings {
  /** Monthly wage ÷ divisor = daily wage. 30 by default; some companies use 26. */
  dailyDivisor: number;
  hoursPerDay: number;
  /** Start and end of the normal working day, Cairo time ('HH:mm'). */
  workStart: string;
  workEnd: string;
  /** Minutes after workStart before a check-in counts as late. */
  graceMinutes: number;
  /** Weekly rest days, 0 = Sunday … 6 = Saturday. Friday and Saturday by default. */
  weekendDays: number[];
  /** Nobody works from an office: everyone checks in with one tap, with no location, selfie or code. */
  remoteWork: boolean;
  /** Office location for GPS check-in. */
  geofence: { lat: number; lng: number; radiusM: number } | null;
  /** Reject GPS check-ins outside the geofence (otherwise they are accepted and flagged). */
  requireGeofence: boolean;
  /**
   * Casual leave days per year, taken from the annual balance.
   * Company setting until the legal review confirms the figure (see docs/legal-review.md).
   */
  casualLeaveDaysPerYear: number;
  /** Overtime hours in payroll come from attendance (hand-entered hours still override them). */
  overtimeFromAttendance: boolean;
  /** Staying less than this after the shift ends is not overtime. */
  overtimeMinMinutes: number;
  /** Night overtime window, Cairo time ('HH:mm'); it may wrap past midnight. */
  nightStart: string;
  nightEnd: string;
  /** Deduct a day's wage for each working day with no check-in, no leave and no holiday. */
  deductAbsence: boolean;
  /** Two-level leave approval: after the direct manager approves, HR approves too. */
  leaveHrApproval: boolean;
  /** Text for the public careers page (shown only when the company has a slug). */
  careers: { aboutAr: string; aboutEn: string };
}

export const DEFAULT_SETTINGS: CompanySettings = {
  dailyDivisor: 30,
  hoursPerDay: 8,
  workStart: '09:00',
  workEnd: '17:00',
  graceMinutes: 15,
  weekendDays: [5, 6],
  remoteWork: false,
  geofence: null,
  requireGeofence: false,
  casualLeaveDaysPerYear: 6,
  overtimeFromAttendance: true,
  overtimeMinMinutes: 30,
  nightStart: '19:00',
  nightEnd: '07:00',
  deductAbsence: false,
  leaveHrApproval: false,
  careers: { aboutAr: '', aboutEn: '' },
};

export function withDefaults(stored: Partial<CompanySettings> | null | undefined): CompanySettings {
  return { ...DEFAULT_SETTINGS, ...(stored ?? {}) };
}
