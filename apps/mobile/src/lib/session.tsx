import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api, OfflineError, setToken, setUnauthorizedHandler } from './api';
import { unregisterPush } from './push';
import type { Company, Employee, LoginResponse, Role, SessionUser } from './models';
import { prefs, secure } from './storage';

const TOKEN_KEY = 'basma.token';

interface Session {
  status: 'loading' | 'signedOut' | 'signedIn';
  user: SessionUser | null;
  company: Company | null;
  employee: Employee | null;
  /** Returns 'totp' when the account needs a 2FA code. */
  login: (email: string, password: string, totpCode?: string) => Promise<'ok' | 'totp'>;
  /** Sign in with the SMS code sent to `phone`. */
  loginWithPhone: (phone: string, code: string, totpCode?: string) => Promise<'ok' | 'totp'>;
  logout: () => Promise<void>;
  /** A fresh token for this session (after a new password or signing out other devices). */
  adopt: (token: string) => Promise<void>;
  hasRole: (...roles: Role[]) => boolean;
}

const SessionContext = createContext<Session | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Session['status']>('loading');
  const [user, setUser] = useState<SessionUser | null>(null);
  const [company, setCompany] = useState<Company | null>(null);
  const [employee, setEmployee] = useState<Employee | null>(null);

  const clear = useCallback(async () => {
    setToken(null);
    await secure.remove(TOKEN_KEY);
    await prefs.remove('punchQueue');
    await prefs.remove('attendanceConsent');
    setUser(null);
    setCompany(null);
    setEmployee(null);
    setStatus('signedOut');
  }, []);

  const load = useCallback(async () => {
    const [me, co] = await Promise.all([api.get<SessionUser>('/auth/me'), api.get<Company>('/company')]);
    const emp = me.employeeId ? await api.get<Employee>('/employees/me').catch(() => null) : null;
    setUser(me);
    setCompany(co);
    setEmployee(emp);
    setStatus('signedIn');
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => void clear());
    void (async () => {
      const saved = await secure.get(TOKEN_KEY);
      if (!saved) return setStatus('signedOut');
      setToken(saved);
      try {
        await load();
      } catch (err) {
        // Keep the session when offline; only a rejected token signs out (handled by the 401 handler).
        if (err instanceof OfflineError) setStatus('signedIn');
        else await clear();
      }
    })();
  }, [clear, load]);

  const finish = useCallback(
    async (r: LoginResponse) => {
      if ('twoFactorRequired' in r) return 'totp' as const;
      setToken(r.accessToken);
      await secure.set(TOKEN_KEY, r.accessToken);
      await load();
      return 'ok' as const;
    },
    [load],
  );

  const login = useCallback(
    async (email: string, password: string, totpCode?: string) =>
      finish(await api.post<LoginResponse>('/auth/login', { email: email.trim(), password, ...(totpCode ? { totpCode } : {}) })),
    [finish],
  );

  const loginWithPhone = useCallback(
    async (phone: string, code: string, totpCode?: string) =>
      finish(await api.post<LoginResponse>('/auth/phone/verify', { phone, code, ...(totpCode ? { totpCode } : {}) })),
    [finish],
  );

  const adopt = useCallback(async (token: string) => {
    setToken(token);
    await secure.set(TOKEN_KEY, token);
  }, []);

  const value = useMemo<Session>(
    () => ({ status, user, company, employee, login, loginWithPhone, adopt, logout: async () => { await unregisterPush().catch(() => undefined); await clear(); }, hasRole: (...roles) => !!user && roles.includes(user.role) }),
    [status, user, company, employee, login, loginWithPhone, adopt, clear],
  );
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): Session {
  const v = useContext(SessionContext);
  if (!v) throw new Error('useSession outside SessionProvider');
  return v;
}
