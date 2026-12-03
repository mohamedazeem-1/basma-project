import { ForbiddenException, Injectable, UnauthorizedException, type CanActivate, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { IS_PUBLIC, PLATFORM_ADMIN_KEY, ROLES_KEY, type AdminUser, type AuthUser, type Role } from './auth-user.js';

export interface AccessTokenPayload {
  sub: string;
  cid: string;
  role: Role;
  eid: string | null;
  typ: 'access';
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
    req.user = { userId: payload.sub, companyId: payload.cid, role: payload.role, employeeId: payload.eid };

    const roles = this.reflector.getAllAndOverride<Role[] | undefined>(ROLES_KEY, targets);
    if (roles && !roles.includes(payload.role)) throw new ForbiddenException('Your role cannot do this.');
    return true;
  }
}
