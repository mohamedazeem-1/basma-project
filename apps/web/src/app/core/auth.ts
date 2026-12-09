import { HttpErrorResponse, type HttpInterceptorFn } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Router, type CanActivateFn } from '@angular/router';
import { catchError, throwError } from 'rxjs';
import { Api } from './api';
import { AdminAuth, isAdminRequest } from './admin-auth';
import type { Company, LoginResponse, Role, SessionUser } from './models';

const TOKEN_KEY = 'basma.token';

function readToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

function writeToken(token: string | null): void {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    /* storage unavailable: the session lasts for this tab only */
  }
}

@Injectable({ providedIn: 'root' })
export class Auth {
  private readonly api = inject(Api);
  private readonly router = inject(Router);

  readonly token = signal<string | null>(readToken());
  readonly user = signal<SessionUser | null>(null);
  readonly company = signal<Company | null>(null);
  readonly signedIn = computed(() => !!this.token());

  /** Loads the user and company for a stored token. Returns false if the token is no longer valid. */
  private restoring: Promise<boolean> | null = null;

  restore(): Promise<boolean> {
    if (!this.token()) return Promise.resolve(false);
    if (this.user()) return Promise.resolve(true);
    this.restoring ??= (async () => {
      try {
        const [user, company] = await Promise.all([this.api.get<SessionUser>('/auth/me'), this.api.get<Company>('/company')]);
        this.user.set(user);
        this.company.set(company);
        return true;
      } catch {
        this.clear();
        return false;
      } finally {
        this.restoring = null;
      }
    })();
    return this.restoring;
  }

  async login(email: string, password: string, totpCode?: string): Promise<'ok' | 'totp'> {
    const res = await this.api.post<LoginResponse>('/auth/login', { email, password, ...(totpCode ? { totpCode } : {}) });
    if ('twoFactorRequired' in res) return 'totp';
    await this.start(res.accessToken, res.user);
    return 'ok';
  }

  async register(body: { companyName: string; companyNameEn?: string; ownerName: string; email: string; password: string; locale: 'ar' | 'en'; acceptTerms: boolean }): Promise<void> {
    const res = await this.api.post<{ accessToken: string; user: SessionUser }>('/auth/register', body);
    await this.start(res.accessToken, res.user);
  }

  async refreshCompany(): Promise<void> {
    this.company.set(await this.api.get<Company>('/company'));
  }

  /** A fresh token for this session (after a new password or signing out other devices). */
  adopt(token: string): void {
    this.token.set(token);
    writeToken(token);
  }

  logout(): void {
    this.clear();
    void this.router.navigateByUrl('/login');
  }

  hasRole(...roles: Role[]): boolean {
    const r = this.user()?.role;
    return !!r && roles.includes(r);
  }

  private async start(token: string, user: SessionUser): Promise<void> {
    this.token.set(token);
    writeToken(token);
    this.user.set(user);
    this.company.set(await this.api.get<Company>('/company'));
  }

  private clear(): void {
    this.token.set(null);
    this.user.set(null);
    this.company.set(null);
    writeToken(null);
  }
}

/** Adds the bearer token; a 401 from the API ends the session. */
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  if (isAdminRequest(req.url)) {
    const admin = inject(AdminAuth);
    const t = admin.token();
    return next(t ? req.clone({ setHeaders: { Authorization: `Bearer ${t}` } }) : req).pipe(
      catchError((err: unknown) => {
        if (err instanceof HttpErrorResponse && err.status === 401 && t) admin.logout();
        return throwError(() => err);
      }),
    );
  }
  const auth = inject(Auth);
  const token = auth.token();
  const authed = token && req.url.startsWith('/api/') ? req.clone({ setHeaders: { Authorization: `Bearer ${token}` } }) : req;
  return next(authed).pipe(
    catchError((err: unknown) => {
      if (err instanceof HttpErrorResponse && err.status === 401 && token && !req.url.endsWith('/auth/login')) auth.logout();
      return throwError(() => err);
    }),
  );
};

export const authGuard: CanActivateFn = async () => {
  // inject() only works before the first await.
  const auth = inject(Auth);
  const router = inject(Router);
  return (await auth.restore()) || router.parseUrl('/login');
};

export const guestGuard: CanActivateFn = async () => {
  const auth = inject(Auth);
  const router = inject(Router);
  return !(await auth.restore()) || router.parseUrl('/app');
};

/** /app/me → the signed-in employee's own profile. */
export const myProfileGuard: CanActivateFn = async () => {
  const auth = inject(Auth);
  const router = inject(Router);
  await auth.restore();
  const id = auth.user()?.employeeId;
  return router.parseUrl(id ? `/app/employees/${id}` : '/app');
};

/** Waits for the session too, since guards on the same route run side by side. */
export function roleGuard(...roles: Role[]): CanActivateFn {
  return async () => {
    const auth = inject(Auth);
    const router = inject(Router);
    await auth.restore();
    return auth.hasRole(...roles) || router.parseUrl('/app');
  };
}
