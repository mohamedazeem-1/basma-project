import { useEffect } from 'react';
import { View } from 'react-native';
import { FadeIn } from '@/components/motion';
import { Empty, Loading, Notice, Screen, Text, useLoad } from '@/components/ui';
import { api } from '@/lib/api';
import { errorText } from '@/lib/errors';
import { useI18n } from '@/lib/i18n';
import type { Announcement } from '@/lib/models';
import { radius, space, useColors } from '@/lib/theme';

/** Company announcements. Opening the screen marks them as read. */
export default function Announcements() {
  const { t, date } = useI18n();
  const c = useColors();
  const { data, loading, error, reload } = useLoad(() => api.get<Announcement[]>('/announcements'));

  useEffect(() => {
    for (const a of data ?? []) if (!a.read) void api.post(`/announcements/${a.id}/read`).catch(() => undefined);
  }, [data]);

  return (
    <Screen onRefresh={reload}>
      {loading ? <Loading /> : null}
      {error ? <Notice tone="danger" text={errorText(error, t)} /> : null}
      {data && !data.length ? <Empty text={t('لا توجد إعلانات.', 'No announcements yet.')} /> : null}
      {data?.map((a, i) => (
        <FadeIn key={a.id} delay={Math.min(i, 8) * 40}>
          <View
            style={{
              backgroundColor: c.card,
              borderRadius: radius.md,
              borderWidth: 1,
              borderColor: c.line,
              borderStartWidth: a.read ? 1 : 3,
              borderStartColor: a.read ? c.line : c.accent,
              padding: space[3],
              gap: space[2],
            }}
          >
            <Text v="strong">{(a.pinned ? '📌 ' : '') + a.title}</Text>
            <Text v="body">{a.body}</Text>
            <Text v="caption">{[a.createdByName, date(a.createdAt), a.departmentName ?? t('كل الشركة', 'Everyone')].filter(Boolean).join(' · ')}</Text>
          </View>
        </FadeIn>
      ))}
    </Screen>
  );
}
