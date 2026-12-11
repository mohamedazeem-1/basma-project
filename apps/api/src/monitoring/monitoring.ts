import * as Sentry from '@sentry/node';
import { Logger } from '@nestjs/common';

/**
 * Error reports. With SENTRY_DSN set, unexpected errors (500s, crashes, and errors the website
 * and phone app send to /client-errors) go to Sentry; without it they only go to the log.
 * Reports carry no request bodies, headers, cookies or query strings, and identify a user only
 * by id: payroll data must not leave the server inside an error report.
 */
let enabled = false;

export function initMonitoring(env: NodeJS.ProcessEnv = process.env): void {
  if (!env.SENTRY_DSN || enabled) return;
  Sentry.init({
    dsn: env.SENTRY_DSN,
    environment: env.SENTRY_ENVIRONMENT ?? env.NODE_ENV ?? 'development',
    release: env.APP_RELEASE,
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
      databaseQueryData: false,
      stackFrameVariables: false,
    },
    tracesSampleRate: 0,
    beforeSend(event) {
      if (event.request) {
        delete event.request.data;
        delete event.request.cookies;
        delete event.request.headers;
        delete event.request.query_string;
        if (event.request.url) event.request.url = stripQuery(event.request.url);
      }
      return event;
    },
  });
  enabled = true;
  new Logger('Monitoring').log('Error reports go to Sentry');
}

export function monitoringEnabled(): boolean {
  return enabled;
}

export function stripQuery(url: string): string {
  return url.split(/[?#]/)[0]!.slice(0, 300);
}

export interface ErrorContext {
  source?: 'api' | 'web' | 'mobile';
  method?: string;
  path?: string;
  userId?: string;
  companyId?: string;
}

export function reportError(error: unknown, ctx: ErrorContext = {}): void {
  if (!enabled) return;
  Sentry.withScope((scope) => {
    scope.setTag('source', ctx.source ?? 'api');
    if (ctx.method) scope.setTag('method', ctx.method);
    if (ctx.path) scope.setTag('path', stripQuery(ctx.path));
    if (ctx.companyId) scope.setTag('company', ctx.companyId);
    if (ctx.userId) scope.setUser({ id: ctx.userId });
    Sentry.captureException(error);
  });
}

/** Lets pending reports go out before the process exits. */
export async function flushMonitoring(): Promise<void> {
  if (enabled) await Sentry.flush(2000);
}
