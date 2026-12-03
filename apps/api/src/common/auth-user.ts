import { createParamDecorator, SetMetadata, type ExecutionContext } from '@nestjs/common';

export const ROLES = ['owner', 'hr', 'accountant', 'manager', 'employee'] as const;
export type Role = (typeof ROLES)[number];

/** Roles that manage the whole company's people data. */
export const HR_ROLES: Role[] = ['owner', 'hr'];
/** Roles that run and see payroll. */
export const PAYROLL_ROLES: Role[] = ['owner', 'hr', 'accountant'];

/** The signed-in user, taken from the verified JWT. */
export interface AuthUser {
  userId: string;
  companyId: string;
  role: Role;
  /** The employee record linked to this login, if any. */
  employeeId: string | null;
}

export const IS_PUBLIC = 'isPublic';
/** Marks a route that needs no sign-in. */
export const Public = () => SetMetadata(IS_PUBLIC, true);

export const ROLES_KEY = 'roles';
/** Restricts a route to the given roles. */
export const Roles = (...roles: Role[]) => SetMetadata(ROLES_KEY, roles);

export const PLATFORM_ADMIN_KEY = 'platformAdmin';
/**
 * Marks a controller or route of the Basma admin panel. Only platform-admin tokens pass, and
 * company tokens never do (whatever their role).
 */
export const PlatformAdmin = () => SetMetadata(PLATFORM_ADMIN_KEY, true);

/** A signed-in member of Basma's own staff. */
export interface AdminUser {
  adminId: string;
}

export const CurrentAdmin = createParamDecorator((_: unknown, ctx: ExecutionContext): AdminUser => {
  return ctx.switchToHttp().getRequest<{ admin: AdminUser }>().admin;
});

export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext): AuthUser => {
  return ctx.switchToHttp().getRequest<{ user: AuthUser }>().user;
});

export function isHr(user: AuthUser): boolean {
  return HR_ROLES.includes(user.role);
}
