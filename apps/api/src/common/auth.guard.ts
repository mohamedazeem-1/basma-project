import { ForbiddenException, Injectable, UnauthorizedException, type CanActivate, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { DbService } from '../db/db.service.js';
import { IS_PUBLIC, PLATFORM_ADMIN_KEY, ROLES_KEY, type AdminUser, type AuthUser, type Role } from './auth-user.js';

export interface AccessTokenPayload {
  sub: string;
  cid: string;
  role: Role;
  eid: string | null;
  typ: 'access';
  /** users.session_version when the token was made; older tokens are signed out. Missing = 0. */
  ver?: number;
}

export interface AdminTokenPayload {
  sub: string;
  typ: 'platform-admin';
}

/** Global guard: every route needs a valid access token unless marked @Public(); then @Roles() is checked. */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtService,
    private readonly reflector: Reflector,
    private readonly db: DbService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const targets = [ctx.getHandler(), ctx.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets)) return true;

    const req = ctx.switchToHttp().getRequest<{ headers: Record<string, string | undefined>; user?: AuthUser; admin?: AdminUser }>();
    const [scheme, token] = (req.headers.authorization ?? '').split(' ');
    if (scheme !== 'Bearer' || !token) throw new UnauthorizedException();

    let verified: AccessTokenPayload | AdminTokenPayload;
    try {
      verified = await this.jwt.verifyAsync<AccessTokenPayload | AdminTokenPayload>(token);
    } catch {
      throw new UnauthorizedException();
    }

    // Admin-panel routes and company routes never accept each other's tokens.
    if (this.reflector.getAllAndOverride<boolean>(PLATFORM_ADMIN_KEY, targets)) {
      if (verified.typ !== 'platform-admin') throw new ForbiddenException('Basma staff only.');
      req.admin = { adminId: verified.sub };
      return true;
    }
    if (verified.typ !== 'access') throw new UnauthorizedException();
    const payload = verified;
    // The token is checked against the account on every request: a deactivated user, a new
    // password or "sign out everywhere" ends older sessions at once, and the role is current.
    const r = await this.db.pool.query<{ company_id: string; role: Role; is_active: boolean; session_version: number; employee_id: string | null }>(
      'select * from auth_session($1)',
      [payload.sub],
    );
    const account = r.rows[0];
    if (!account || !account.is_active || account.company_id !== payload.cid || account.session_version !== (payload.ver ?? 0)) {
      throw new UnauthorizedException('Your session has ended. Sign in again.');
    }
    req.user = { userId: payload.sub, companyId: account.company_id, role: account.role, employeeId: account.employee_id };

    const roles = this.reflector.getAllAndOverride<Role[] | undefined>(ROLES_KEY, targets);
    if (roles && !roles.includes(account.role)) throw new ForbiddenException('Your role cannot do this.');
    return true;
  }
}
