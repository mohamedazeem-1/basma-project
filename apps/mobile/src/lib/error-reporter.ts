import Constants from 'expo-constants';
import { API_URL } from './api';

/**
 * Crashes and unexpected errors in the app go to the API (/client-errors), which logs them and
 * passes them to Sentry. Only in store builds, at most a few per run, each one once.
 */
const seen = new Set<string>();

export function report(error: unknown): void {
  if (__DEV__ || seen.size >= 5) return;
  const err = error instanceof Error ? error : new Error(String(error));
  const message = `${err.name}: ${err.message}`.slice(0, 500);
  if (seen.has(message)) return;
  seen.add(message);
  fetch(`${API_URL}/client-errors`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ source: 'mobile', message, stack: err.stack?.slice(0, 4000), release: Constants.expoConfig?.version?.slice(0, 60) }),
  }).catch(() => undefined);
}

let installed = false;

/** Reports uncaught errors, then lets React Native handle them as before. */
export function installErrorReporter(): void {
  if (installed || typeof ErrorUtils === 'undefined') return;
  installed = true;
  const previous = ErrorUtils.getGlobalHandler();
  ErrorUtils.setGlobalHandler((error, isFatal) => {
    report(error);
    previous(error, isFatal);
  });
}
