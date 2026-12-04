/** Job roles the company defines (developer, content writer…) and the daily reports. */

export type FieldType = 'text' | 'number' | 'link';

export interface ReportField {
  key?: string;
  label: string;
  labelEn: string | null;
  type: FieldType;
  required: boolean;
}

export interface JobRole {
  id: string;
  name: string;
  nameEn: string | null;
  description: string | null;
  color: string;
  reportFields: ReportField[];
  members: Array<{ id: string; fullName: string; jobTitle: string | null }>;
}

export interface RoleChip {
  id: string;
  name: string;
  nameEn: string | null;
  color: string;
}

export interface TemplateField extends ReportField {
  id: string;
  roleId: string;
  roleName: string;
}

export interface ReportAnswer {
  roleId: string;
  roleName: string;
  key: string;
  label: string;
  type: FieldType;
  value: string | number;
}

export interface DailyReport {
  id: string;
  employeeId: string;
  employeeName: string;
  jobTitle: string | null;
  roles: string[];
  date: string;
  summary: string;
  answers: ReportAnswer[];
  blockers: string | null;
  tomorrow: string | null;
  hours: number | null;
  reviewedByName: string | null;
  reviewedAt: string | null;
  reviewNote: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface MyReports {
  today: string;
  earliest: string;
  template: TemplateField[];
  reports: DailyReport[];
}

export interface TeamDay {
  date: string;
  weekend: boolean;
  reports: DailyReport[];
  missing: Array<{ employeeId: string; fullName: string; jobTitle: string | null; roles: string[]; onLeave: boolean }>;
}

export const ROLE_COLORS: Record<string, { bg: string; fg: string }> = {
  teal: { bg: '#ccfbf1', fg: '#0f766e' },
  blue: { bg: '#dbeafe', fg: '#1d4ed8' },
  violet: { bg: '#ede9fe', fg: '#6d28d9' },
  amber: { bg: '#fef3c7', fg: '#b45309' },
  rose: { bg: '#ffe4e6', fg: '#be123c' },
  green: { bg: '#dcfce7', fg: '#15803d' },
  slate: { bg: '#e2e8f0', fg: '#334155' },
};

export const FIELD_TYPES: Array<[FieldType, string, string]> = [
  ['text', 'نص', 'Text'],
  ['number', 'رقم', 'Number'],
  ['link', 'رابط', 'Link'],
];

/** "2026-12-04" ± days, as a calendar date. */
export function shiftDate(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
