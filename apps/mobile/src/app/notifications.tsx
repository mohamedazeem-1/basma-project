import { router, type Href } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Icon, type IconName } from '@/components/icon';
import { FadeIn } from '@/components/motion';
import { Chips, Empty, Loading, Notice, Row, Screen, Text, useLoad } from '@/components/ui';
import { api } from '@/lib/api';
import { errorText } from '@/lib/errors';
import { useI18n } from '@/lib/i18n';
import type { AppNotification, NotificationCategory } from '@/lib/models';
import { radius, space, useColors } from '@/lib/theme';

type Filter = 'all' | NotificationCategory;

const ICON: Record<NotificationCategory, IconName> = {
  requests: 'calendar',
  pay: 'wallet',
  onboarding: 'list',
  documents: 'file',
  people: 'user',
};

/** Where a notification's link opens in the app (null: nothing to open on the phone). */
function notificationHref(link: string | null): Href | null {
  if (!link) return null;
  if (link === 'requests') return '/requests';
  if (link === 'approvals') return '/approvals';
  if (link.startsWith('payslip:')) return { pathname: '/pay', params: { period: link.slice(8) } };
  if (link === 'documents') return '/documents';
  if (link === 'onboarding') return '/onboarding';
  if (link === 'resign') return '/resign';
  if (link === 'letters') return '/letters';
  if (link === 'assets') return '/my-assets';
  if (link.startsWith('announcement:')) return '/announcements';
  return null;
}

/** Screen 04-mobile-employee/13-notifications. */
export default function Notifications() {
  const { t, lang } = useI18n();
  const c = useColors();
  const [filter, setFilter] = useState<Filter>('all');
  const { data, loading, error, reload } = useLoad(() =>
    api.get<{ unread: number; items: AppNotification[] }>(`/notifications${filter === 'all' ? '' : `?category=${filter}`}`),
  );

  // The first load comes from focusing the screen; later filter changes reload.
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    void reload();
  }, [filter, reload]);

  async function open(n: AppNotification) {
    if (!n.read) void api.post(`/notifications/${n.id}/read`).catch(() => undefined);
    const href = notificationHref(n.link);
    if (href) router.navigate(href);
    else void reload();
  }

  async function readAll() {
    await api.post('/notifications/read-all').catch(() => undefined);
    await reload();
  }

  return (
    <Screen onRefresh={reload}>
      {data?.unread ? (
        <Row style={{ justifyContent: 'flex-end' }}>
          <Pressable accessibilityRole="button" onPress={readAll} hitSlop={8}>
            <Text v="label" color="accent">
              {t('علّم الكل مقروء', 'Mark all read')}
            </Text>
          </Pressable>
        </Row>
      ) : null}
      <Chips<Filter>
        value={filter}
        onChange={setFilter}
        options={[
          ['all', t('الكل', 'All')],
          ['requests', t('الطلبات', 'Requests')],
          ['pay', t('الراتب', 'Pay')],
          ['documents', t('المستندات', 'Documents')],
          ['people', t('الناس', 'People')],
        ]}
      />
      {loading ? <Loading /> : null}
      {error ? <Notice tone="danger" text={errorText(error, t)} /> : null}
      {data && !data.items.length ? <Empty text={t('مفيش إشعارات هنا.', 'Nothing here.')} /> : null}
      {data?.items.map((n, i) => (
        <FadeIn key={n.id} delay={Math.min(i, 8) * 40}>
          <Pressable
            accessibilityRole="button"
            onPress={() => void open(n)}
            style={{ flexDirection: 'row', gap: space[3], padding: space[3], borderRadius: radius.md, backgroundColor: n.read ? 'transparent' : c.card, borderWidth: n.read ? 0 : 1, borderColor: c.line }}
          >
            <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: c.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name={ICON[n.category]} color={c.accent} size={18} />
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text v={n.read ? 'body' : 'strong'}>{lang === 'ar' ? n.titleAr : n.titleEn}</Text>
              {(lang === 'ar' ? n.bodyAr : n.bodyEn) ? <Text v="caption">{lang === 'ar' ? n.bodyAr! : n.bodyEn!}</Text> : null}
              <Text v="caption">{ago(n.createdAt, t)}</Text>
            </View>
            {!n.read ? <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: c.accent, marginTop: 6 }} /> : null}
          </Pressable>
        </FadeIn>
      ))}
    </Screen>
  );
}

function ago(iso: string, t: (ar: string, en: string) => string): string {
  const min = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60_000));
  if (min < 1) return t('دلوقتي', 'Just now');
  if (min < 60) return t(`من ${min} دقيقة`, `${min} min ago`);
  const h = Math.round(min / 60);
  if (h < 24) return t(`من ${h} ساعة`, `${h} h ago`);
  const d = Math.round(h / 24);
  return d === 1 ? t('امبارح', 'Yesterday') : t(`من ${d} يوم`, `${d} days ago`);
}
