import { Injectable, computed, inject, signal } from '@angular/core';
import { Router, type CanActivateFn } from '@angular/router';
import { Api } from './api';

/** Basma staff account (the internal admin panel). Not a company user. */
export interface AdminProfile {
  id: string;
  email: string;
  fullName: string;
}

// Kept for this browser tab only: admin tokens change figures every company uses.
const KEY = 'basma.admin.token';

function read(): string | null {
  try {
    return sessionStorage.getItem(KEY);
  } catch {
    return null;
  }
}

function write(token: string | null): void {
  try {
    if (token) sessionStorage.setItem(KEY, token);
    else sessionStorage.removeItem(KEY);
  } catch {
    /* storage unavailable */
  }
}

/** True for requests to the admin panel's API, which take the admin token instead of a company one. */
export function isAdminRequest(url: string): boolean {
  return url.startsWith('/api/v1/admin/');
}

@Injectable({ providedIn: 'root' })
export class AdminAuth {
  private readonly api = inject(Api);
  private readonly router = inject(Router);

  readonly token = signal<string | null>(read());
  readonly admin = signal<AdminProfile | null>(null);
  readonly signedIn = computed(() => !!this.token());
  private restoring: Promise<boolean> | null = null;

  restore(): Promise<boolean> {
    if (!this.token()) return Promise.resolve(false);
    if (this.admin()) return Promise.resolve(true);
    this.restoring ??= this.api
      .get<AdminProfile>('/admin/auth/me')
      .then((a) => {
        this.admin.set(a);
        return true;
      })
      .catch(() => {
        this.clear();
        return false;
      })
      .finally(() => (this.restoring = null));
    return this.restoring;
  }

  async login(email: string, password: string, totpCode: string): Promise<void> {
    const r = await this.api.post<{ accessToken: string; admin: AdminProfile }>('/admin/auth/login', { email, password, totpCode });
    this.token.set(r.accessToken);
    write(r.accessToken);
    this.admin.set(r.admin);
  }

  logout(): void {
    this.clear();
    void this.router.navigateByUrl('/admin/login');
  }

  private clear(): void {
    this.token.set(null);
    this.admin.set(null);
    write(null);
  }
}

export const adminGuard: CanActivateFn = async () => {
  const auth = inject(AdminAuth);
  const router = inject(Router);
  return (await auth.restore()) || router.parseUrl('/admin/login');
};

export const adminGuestGuard: CanActivateFn = async () => {
  const auth = inject(AdminAuth);
  const router = inject(Router);
  return !(await auth.restore()) || router.parseUrl('/admin');
};
