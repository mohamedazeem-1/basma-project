import { Inject, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { afterCommit, DbService, type Tx } from '../db/db.service.js';
import { PUSH_PROVIDER, type PushMessage, type PushProvider } from './push.js';
import type { AuthUser } from '../common/auth-user.js';

export type NotificationCategory = 'requests' | 'pay' | 'onboarding' | 'documents' | 'people' | 'billing';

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
  constructor(
    private readonly db: DbService,
    @Optional() @Inject(PUSH_PROVIDER) private readonly push: PushProvider | null = null,
  ) {}

  /**
   * Sends one notification to each user (duplicates and the person who acted are skipped), in the
   * app and, once the transaction commits, as a push to each of their phones in their language.
   */
  async notify(tx: Tx, companyId: string, userIds: Array<string | null | undefined>, n: NewNotification, actorId?: string): Promise<void> {
    const ids = [...new Set(userIds.filter((x): x is string => !!x && x !== actorId))];
    const created = new Map<string, string>();
    for (const userId of ids) {
      const r = await tx.query<{ id: string }>(
        `insert into notifications (company_id, user_id, category, title_ar, title_en, body_ar, body_en, link)
         values ($1, $2, $3, $4, $5, $6, $7, $8) returning id`,
        [companyId, userId, n.category, n.titleAr, n.titleEn, n.bodyAr ?? null, n.bodyEn ?? null, n.link ?? null],
      );
      created.set(userId, r.rows[0]!.id);
    }
    if (!this.push || !ids.length) return;
    const devices = await tx.query<{ user_id: string; token: string; locale: string; unread: number }>(
      `select t.user_id, t.token, u.locale,
              (select count(*)::int from notifications x where x.user_id = t.user_id and x.read_at is null) as unread
       from push_tokens t join users u on u.id = t.user_id
       where t.user_id = any($1) and u.is_active`,
      [ids],
    );
    if (!devices.rows.length) return;
    const messages: PushMessage[] = devices.rows.map((d) => {
      const en = d.locale === 'en';
      const body = en ? n.bodyEn : n.bodyAr;
      return {
        to: d.token,
        title: en ? n.titleEn : n.titleAr,
        ...(body ? { body } : {}),
        data: { link: n.link ?? null, notificationId: created.get(d.user_id) },
        badge: d.unread,
      };
    });
    const push = this.push;
    afterCommit(tx, async () => {
      const { invalidTokens } = await push.send(messages);
      if (invalidTokens.length) {
        await this.db.tenant(companyId, (t) => t.query('delete from push_tokens where token = any($1)', [invalidTokens]));
      }
    });
  }

  /** Registers this phone for push; the app language becomes the language of the pushes. */
  registerDevice(user: AuthUser, token: string, platform: 'ios' | 'android' | 'web', locale?: 'ar' | 'en'): Promise<void> {
    return this.db.tenant(user.companyId, async (tx) => {
      // One phone, one sign-in: a token used by another account of this company moves to this one.
      await tx.query(
        `insert into push_tokens (company_id, user_id, token, platform) values ($1, $2, $3, $4)
         on conflict (company_id, token) do update set user_id = excluded.user_id, platform = excluded.platform, last_seen_at = now()`,
        [user.companyId, user.userId, token, platform],
      );
      if (locale) await tx.query('update users set locale = $2 where id = $1', [user.userId, locale]);
    });
  }

  /** Signing out on a phone stops its pushes. */
  removeDevice(user: AuthUser, token: string): Promise<void> {
    return this.db.tenant(user.companyId, async (tx) => {
      await tx.query('delete from push_tokens where token = $1 and user_id = $2', [token, user.userId]);
    });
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
