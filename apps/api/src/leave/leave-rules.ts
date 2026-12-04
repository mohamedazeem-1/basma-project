/**
 * Leave types with their own limits (Labour Law 14/2025, carried from Law 12/2003 where the new
 * law is silent; listed in docs/legal-review.md to confirm).
 */

/** Maternity: calendar days per birth, and how many times in the employee's service. */
export const MATERNITY_DAYS = 120;
export const MATERNITY_MAX_TIMES = 3;

/** Hajj (or visiting Jerusalem): paid, once in service, after this many years with the employer. */
export const HAJJ_DAYS = 30;
export const HAJJ_MIN_SERVICE_YEARS = 5;

/** Counted in calendar days (rest days and holidays inside them are part of the leave). */
export const CALENDAR_DAY_TYPES = ['maternity', 'hajj'];

/** Taken from the annual balance. */
export const BALANCE_TYPES = ['annual', 'casual'];
