/** Work given to an employee, as the API returns it. */

export type TaskStatus = 'todo' | 'doing' | 'review' | 'done';
export type TaskPriority = 'low' | 'normal' | 'high';

export interface Task {
  id: string;
  title: string;
  details: string | null;
  project: string | null;
  link: string | null;
  priority: TaskPriority;
  dueDate: string | null;
  status: TaskStatus;
  employeeId: string;
  employeeName: string;
  createdByName: string | null;
  comments: number;
  /** The signed-in user may edit, delete and accept it. */
  canManage: boolean;
  createdAt: string;
  finishedAt: string | null;
}

export interface TaskDetail extends Task {
  events: Array<{ id: string; kind: 'comment' | TaskStatus; body: string | null; by: string | null; at: string }>;
}

export interface TaskOptions {
  people: Array<{ id: string; fullName: string; jobTitle: string | null }>;
  projects: string[];
}

export const TASK_STATUS: Array<[TaskStatus, string, string]> = [
  ['todo', 'جديد', 'New'],
  ['doing', 'قيد التنفيذ', 'In progress'],
  ['review', 'في المراجعة', 'In review'],
  ['done', 'تم', 'Done'],
];

/** Where the task can go next for this user: [status, Arabic, English, main button]. */
export function nextMoves(t: Task): Array<[TaskStatus, string, string, boolean]> {
  switch (t.status) {
    case 'todo':
      return [['doing', 'ابدأ العمل', 'Start', true]];
    case 'doing':
      return t.canManage
        ? [['done', 'انتهى', 'Mark done', true], ['review', 'سلّمها للمراجعة', 'Hand in for review', false]]
        : [['review', 'أنهيتها، سلّمها للمراجعة', 'Hand in for review', true]];
    case 'review':
      return t.canManage
        ? [['done', 'اقبل التسليم', 'Accept', true], ['doing', 'أعدها للتعديل', 'Send back', false]]
        : [['doing', 'أعدها لأكمل العمل عليها', 'Keep working on it', false]];
    case 'done':
      return t.canManage ? [['doing', 'إعادة الفتح', 'Reopen', false]] : [];
  }
}
