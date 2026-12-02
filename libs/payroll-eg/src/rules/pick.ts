import type { Dated, ISODate } from '../types.ts';

/** Returns the newest entry whose `from` date is on or before `date`. Throws if none applies. */
export function pick<T extends Dated>(entries: readonly T[], date: ISODate, name: string): T {
  let best: T | undefined;
  for (const e of entries) {
    if (e.from <= date && (!best || e.from > best.from)) best = e;
  }
  if (!best) throw new Error(`No ${name} rule applies on ${date}`);
  return best;
}
