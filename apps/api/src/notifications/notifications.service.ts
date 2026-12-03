import { Injectable, NotFoundException } from '@nestjs/common';
import { DbService, type Tx } from '../db/db.service.js';
import type { AuthUser } from '../common/auth-user.js';

export type NotificationCategory = 'requests' | 'pay' | 'onboarding' | 'documents' | 'people';

export interface NewNotification {
  category: NotificationCategory;
  titleAr: string;
  titleEn: string;
  bodyAr?: string | null;
  bodyEn?: string | null;
  link?: string | null;
}

export interface Notification extends NewNotification {
  id: string;
  createdAt: string;
  read: boolean;
}

/** In-app notifications. Other modules call notify() inside their own transaction. */
@Injectable()
export class NotificationsService {
  constructor(private readonly db: DbService) {}

  /** Sends one notification to each user (duplicates and the person who acted are skipped). */
  async notify(tx: Tx, companyId: string, userIds: Array<string | null | undefined>, n: NewNotification, actorId?: string): Promise<void> {
    const ids = [...new Set(userIds.filter((x): x is string => !!x && x !== actorId))];
    for (const userId of ids) {
      await tx.query(
        `insert into notifications (company_id, user_id, category, title_ar, title_en, body_ar, body_en, link)
         values ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [companyId, userId, n.category, n.titleAr, n.titleEn, n.bodyAr ?? null, n.bodyEn ?? null, n.link ?? null],
      );
    }
  }

  /** The sign-in linked to an employee record, if any. */
  async userOf(tx: Tx, employeeId: string): Promise<string | null> {
    const r = await tx.query(`select e.user_id from employees e join users u on u.id = e.user_id where e.id = $1 and u.is_active`, [employeeId]);
    return r.rows[0]?.user_id ?? null;
  }

  /** The direct manager's sign-in, if the employee has a manager with one. */
  async managerOf(tx: Tx, employeeId: string): Promise<string | null> {
    const r = await tx.query(
      `select m.user_id from employees e join employees m on m.id = e.manager_id join users u on u.id = m.user_id where e.id = $1 and u.is_active`,
      [employeeId],
    );
    return r.rows[0]?.user_id ?? null;
  }

  /** Owners and HR. */
  async hrUsers(tx: Tx): Promise<string[]> {
    const r = await tx.query(`select id from users where role in ('owner', 'hr') and is_active`);
    return r.rows.map((x) => x.id);
  }

  list(user: AuthUser, category?: string): Promise<{ unread: number; items: Notification[] }> {
    return this.db.tenant(user.companyId, async (tx) => {
      const r = await tx.query(
        `select * from notifications where user_id = $1 and ($2::text is null or category = $2) order by created_at desc limit 100`,
        [user.userId, category ?? null],
      );
      const u = await tx.query(`select count(*)::int as n from notifications where user_id = $1 and read_at is null`, [user.userId]);
      return {
        unread: u.rows[0].n,
        items: r.rows.map((x) => ({
          id: x.id,
          category: x.category,
          titleAr: x.title_ar,
          titleEn: x.title_en,
          bodyAr: x.body_ar,
          bodyEn: x.body_en,
          link: x.link,
          createdAt: x.created_at,
          read: !!x.read_at,
        })),
      };
    });
  }

  unread(user: AuthUser): Promise<{ unread: number }> {
    return this.db.tenant(user.companyId, async (tx) => {
      const u = await tx.query(`select count(*)::int as n from notifications where user_id = $1 and read_at is null`, [user.userId]);
      return { unread: u.rows[0].n };
    });
  }

  markRead(user: AuthUser, id: string): Promise<void> {
    return this.db.tenant(user.companyId, async (tx) => {
      const r = await tx.query(`update notifications set read_at = coalesce(read_at, now()) where id = $1 and user_id = $2`, [id, user.userId]);
      if (!r.rowCount) throw new NotFoundException('Notification not found.');
    });
  }

  markAllRead(user: AuthUser): Promise<void> {
    return this.db.tenant(user.companyId, async (tx) => {
      await tx.query(`update notifications set read_at = now() where user_id = $1 and read_at is null`, [user.userId]);
    });
  }
}
