/** Performance reviews: a cycle opened by HR, one review per employee. */

export interface Criterion {
  key: string;
  label: string;
  labelEn: string | null;
  description: string | null;
  weight: number;
}

export type ReviewStatus = 'self' | 'manager' | 'hr' | 'shared' | 'acknowledged';

export interface ReviewCycle {
  id: string;
  name: string;
  periodStart: string;
  periodEnd: string;
  dueDate: string;
  selfReview: boolean;
  criteria: Criterion[];
  status: 'open' | 'closed';
  createdAt: string;
  closedAt: string | null;
  counts?: Record<ReviewStatus, number> & { total: number };
}

export interface PerformanceReview {
  id: string;
  cycleId: string;
  cycleName: string;
  cycleStatus: 'open' | 'closed';
  periodStart: string;
  periodEnd: string;
  dueDate: string;
  selfReview: boolean;
  criteria: Criterion[];
  employeeId: string;
  employeeName: string;
  employeeCode: string;
  jobTitle: string | null;
  reviewerId: string | null;
  reviewerName: string | null;
  status: ReviewStatus;
  selfRatings: Record<string, number>;
  selfComment: string | null;
  selfSubmittedAt: string | null;
  /** null for the employee until HR shares the review. */
  ratings: Record<string, { score: number; note?: string }> | null;
  strengths: string | null;
  improvements: string | null;
  goals: string | null;
  managerComment: string | null;
  overall: number | null;
  managerSubmittedAt: string | null;
  sharedAt: string | null;
  employeeComment: string | null;
  acknowledgedAt: string | null;
  updatedAt: string;
}

/** The 1-5 scale. */
export const SCALE: Array<[number, string, string]> = [
  [1, 'ضعيف', 'Poor'],
  [2, 'يحتاج تحسين', 'Needs improvement'],
  [3, 'جيد', 'Meets expectations'],
  [4, 'جيد جدًا', 'Very good'],
  [5, 'ممتاز', 'Excellent'],
];

/** Status as the person looking at it would say it. */
export const REVIEW_STATUS: Record<ReviewStatus, [string, string, 'warning' | 'accent' | 'success' | 'plain']> = {
  self: ['بانتظار تقييم الموظف لنفسه', 'Waiting for self review', 'warning'],
  manager: ['بانتظار تقييم المدير', 'Waiting for the manager', 'warning'],
  hr: ['بانتظار مشاركة الموارد البشرية', 'Waiting for HR to share', 'accent'],
  shared: ['تمت مشاركته مع الموظف', 'Shared with the employee', 'success'],
  acknowledged: ['اطّلع عليه الموظف', 'Acknowledged', 'success'],
};

/** Weighted average, same as the API. */
export function overallScore(criteria: Criterion[], scores: Record<string, number | undefined>): number | null {
  if (!criteria.length || criteria.some((c) => !scores[c.key])) return null;
  const total = criteria.reduce((n, c) => n + c.weight, 0);
  return Math.round((criteria.reduce((n, c) => n + c.weight * (scores[c.key] ?? 0), 0) / total) * 100) / 100;
}

export function scoreLabel(score: number | null | undefined): [string, string] {
  if (score == null) return ['—', '—'];
  const s = SCALE[Math.min(4, Math.max(0, Math.round(score) - 1))]!;
  return [s[1], s[2]];
}
