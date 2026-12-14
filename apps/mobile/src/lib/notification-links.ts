import type { Href } from 'expo-router';

/** Where a notification's link opens in the app (null: nothing to open on the phone). */
export function notificationHref(link: string | null): Href | null {
  if (!link) return null;
  if (link === 'requests') return '/requests';
  if (link === 'approvals') return '/approvals';
  if (link.startsWith('payslip:')) return { pathname: '/pay', params: { period: link.slice(8) } };
  if (link === 'documents') return '/documents';
  if (link === 'onboarding') return '/onboarding';
  if (link === 'resign') return '/resign';
  if (link === 'letters') return '/letters';
  if (link === 'assets') return '/my-assets';
  if (link === 'tasks') return '/tasks';
  if (link === 'reports') return '/daily-report';
  if (link === 'reviews') return '/reviews';
  if (link.startsWith('announcement:')) return '/announcements';
  if (link === 'requisitions') return '/requisitions';
  return null;
}
