import { ErrorHandler, Injectable, isDevMode } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { API_BASE } from './api';

/**
 * Unexpected errors in the browser go to the API (/client-errors), which logs them and passes
 * them to Sentry. API errors are not sent: the API already reports its own. At most a few
 * reports per page load, each one once, and never the page's query string (reset links carry
 * tokens).
 */
@Injectable()
export class ReportingErrorHandler implements ErrorHandler {
  private readonly seen = new Set<string>();

  handleError(error: unknown): void {
    console.error(error);
    if (isDevMode() || error instanceof HttpErrorResponse || this.seen.size >= 5) return;
    const err = error instanceof Error ? error : new Error(String(error));
    const message = `${err.name}: ${err.message}`.slice(0, 500);
    if (this.seen.has(message)) return;
    this.seen.add(message);
    try {
      void fetch(`${API_BASE}/client-errors`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ source: 'web', message, stack: err.stack?.slice(0, 4000), url: location.origin + location.pathname }),
        keepalive: true,
      }).catch(() => undefined);
    } catch {
      /* reporting must never throw */
    }
  }
}
