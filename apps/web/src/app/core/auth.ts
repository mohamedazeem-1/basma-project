import { HttpErrorResponse, type HttpInterceptorFn } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Router, type CanActivateFn } from '@angular/router';
import { catchError, throwError } from 'rxjs';
import { Api } from './api';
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
  async restore(): Promise<boolean> {
    if (!this.token()) return false;
    if (this.user()) return true;
    try {
      const [user, company] = await Promise.all([this.api.get<SessionUser>('/auth/me'), this.api.get<Company>('/company')]);
      this.user.set(user);
      this.company.set(company);
      return true;
    } catch {
      this.clear();
      return false;
    }
  }

  async login(email: string, password: string, totpCode?: string): Promise<'ok' | 'totp'> {
    const res = await this.api.post<LoginResponse>('/auth/login', { email, password, ...(totpCode ? { totpCode } : {}) });
    if ('twoFactorRequired' in res) return 'totp';
    await this.start(res.accessToken, res.user);
    return 'ok';
  }

  async register(body: { companyName: string; companyNameEn?: string; ownerName: string; email: string; password: string; locale: 'ar' | 'en' }): Promise<void> {
    const res = await this.api.post<{ accessToken: string; user: SessionUser }>('/auth/register', body);
    await this.start(res.accessToken, res.user);
  }

  async refreshCompany(): Promise<void> {
    this.company.set(await this.api.get<Company>('/company'));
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
  const auth = inject(Auth);
  return (await auth.restore()) || inject(Router).parseUrl('/login');
};

export const guestGuard: CanActivateFn = async () => {
  const auth = inject(Auth);
  return !(await auth.restore()) || inject(Router).parseUrl('/app');
};

export function roleGuard(...roles: Role[]): CanActivateFn {
  return () => inject(Auth).hasRole(...roles) || inject(Router).parseUrl('/app');
}
