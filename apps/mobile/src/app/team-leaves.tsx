import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { Avatar } from '@/components/avatar';
import { Icon } from '@/components/icon';
import { FadeIn } from '@/components/motion';
import { Card, Chips, Empty, Loading, Notice, Row, Screen, Text, useLoad } from '@/components/ui';
import { api } from '@/lib/api';
import { addDays, cairoToday } from '@/lib/dates';
import { errorText } from '@/lib/errors';
import { useI18n } from '@/lib/i18n';
import type { LeaveRequest } from '@/lib/models';
import { useSession } from '@/lib/session';
import { radius, space, useColors } from '@/lib/theme';

interface TeamMember {
  employeeId: string;
  fullName: string;
}

/** Sunday of the week that holds `date` (the Egyptian work week starts on Sunday). */
function weekStart(date: string): string {
  return addDays(date, -new Date(`${date}T00:00:00Z`).getUTCDay());
}

/** Screen 05-mobile-manager/07-team-leaves: who is off over two weeks. */
export default function TeamLeaves() {
  const { company } = useSession();
  const { t, date, lang } = useI18n();
  const c = useColors();
  const weekend = company?.settings.weekendDays ?? [5, 6];
  const thisWeek = weekStart(cairoToday());
  const [week, setWeek] = useState<'this' | 'next'>('this');
  const start = week === 'this' ? thisWeek : addDays(thisWeek, 7);
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i)).filter((d) => !weekend.includes(new Date(`${d}T00:00:00Z`).getUTCDay()));
  const end = addDays(start, 6);

  const { data, error, loading, reload } = useLoad(async () => {
    const [team, leaves] = await Promise.all([
      api.get<{ members: TeamMember[] }>('/attendance/team'),
      api.get<LeaveRequest[]>(`/leave/requests?from=${start}&to=${end}`),
    ]);
    const ids = new Set(team.members.map((m) => m.employeeId));
    return { members: team.members, leaves: leaves.filter((l) => ids.has(l.employeeId) && (l.status === 'approved' || l.status === 'pending')) };
  });
  useEffect(() => {
    void reload();
  }, [start, reload]);

  const off = (employeeId: string, d: string) => data?.leaves.find((l) => l.employeeId === employeeId && l.startDate <= d && l.endDate >= d);
  const offCount = (d: string) => new Set(data?.leaves.filter((l) => l.startDate <= d && l.endDate >= d).map((l) => l.employeeId)).size;
  const total = data?.members.length ?? 0;
  // A day with 40% or more of the team away is worth a warning.
  const busy = days.filter((d) => total > 1 && offCount(d) / total >= 0.4);
  const dayLetter = (d: string) => new Intl.DateTimeFormat(lang === 'ar' ? 'ar-EG' : 'en-GB', { weekday: 'narrow', timeZone: 'UTC' }).format(new Date(`${d}T00:00:00Z`));
  const range = (a: string, b: string) => `${date(a)} – ${date(b)}`;

  return (
    <Screen onRefresh={reload}>
      <Chips
        options={[
          ['this', range(days[0] ?? start, days[days.length - 1] ?? end)],
          ['next', range(addDays(days[0] ?? start, 7), addDays(days[days.length - 1] ?? end, 7))],
        ]}
        value={week}
        onChange={setWeek}
      />
      {error ? <Notice tone="danger" text={errorText(error, t)} /> : null}
      {loading && !data ? <Loading /> : null}
      {data && !total ? <Empty text={t('لا يوجد أحد في فريقك بعد.', 'Nobody on your team yet.')} /> : null}

      {data && total ? (
        <FadeIn key={start}>
          <Card style={{ paddingHorizontal: space[2] }}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              <View style={{ gap: space[2], minWidth: '100%' }}>
                <Row style={{ gap: 4 }}>
                  <View style={{ width: 120 }} />
                  {days.map((d) => (
                    <View key={d} style={{ width: 36, alignItems: 'center' }}>
                      <Text v="caption" center>
                        {dayLetter(d)}
                      </Text>
                      <Text v="label" center color={d === cairoToday() ? 'accent' : 'ink'}>
                        {Number(d.slice(8))}
                      </Text>
                    </View>
                  ))}
                </Row>
                {data.members.map((m) => (
                  <Row key={m.employeeId} style={{ gap: 4 }}>
                    <Row style={{ width: 120, gap: space[2] }}>
                      <Avatar name={m.fullName} size={28} />
                      <Text v="caption" color="ink" numberOfLines={1} style={{ flex: 1 }}>
                        {m.fullName}
                      </Text>
                    </Row>
                    {days.map((d) => {
                      const l = off(m.employeeId, d);
                      return (
                        <Pressable
                          key={d}
                          disabled={!l}
                          onPress={() => l && router.push({ pathname: '/leave-request/[id]', params: { id: l.id } })}
                          accessibilityLabel={l ? `${m.fullName} · ${date(d)} · ${l.status === 'pending' ? t('بانتظار الموافقة', 'pending') : t('إجازة', 'on leave')}` : undefined}
                          style={{
                            width: 36,
                            height: 28,
                            borderRadius: radius.sm,
                            backgroundColor: !l ? c.sunken : l.status === 'approved' ? c.accent : c.warningSoft,
                            borderWidth: l?.status === 'pending' ? 1 : 0,
                            borderColor: c.warning,
                            borderStyle: 'dashed',
                          }}
                        />
                      );
                    })}
                  </Row>
                ))}
              </View>
            </ScrollView>
            <Row style={{ gap: space[4], marginTop: space[2], paddingHorizontal: space[2] }}>
              <Legend color={c.accent} label={t('إجازة', 'On leave')} />
              <Legend color={c.warningSoft} border={c.warning} label={t('بانتظار موافقتك', 'Waiting for you')} />
            </Row>
          </Card>
        </FadeIn>
      ) : null}

      {busy.length ? (
        <Notice
          tone="warning"
          text={t(
            `${busy.map((d) => date(d, 'weekday')).join(' و')}: يوجد ${Math.max(...busy.map(offCount))} من ${total} في إجازة. تأكد من تغطية العمل.`,
            `${busy.map((d) => date(d, 'weekday')).join(', ')}: up to ${Math.max(...busy.map(offCount))} of ${total} are off. Make sure the work is covered.`,
          )}
        />
      ) : null}

      {data?.leaves.length ? (
        <View style={{ gap: space[2] }}>
          {data.leaves.map((l) => (
            <Pressable key={l.id} accessibilityRole="button" onPress={() => router.push({ pathname: '/leave-request/[id]', params: { id: l.id } })}>
              <Card>
                <Row style={{ justifyContent: 'space-between' }}>
                  <View style={{ flex: 1 }}>
                    <Text v="strong">{l.employeeName}</Text>
                    <Text v="caption">
                      {l.startDate === l.endDate ? date(l.startDate) : range(l.startDate, l.endDate)} · {l.days} {t('يوم', 'days')}
                    </Text>
                  </View>
                  <Icon name={lang === 'ar' ? 'chevronLeft' : 'chevronRight'} color={c.muted} />
                </Row>
              </Card>
            </Pressable>
          ))}
        </View>
      ) : data && total ? (
        <Empty text={t('لا توجد إجازات في هذا الأسبوع.', 'No leave this week.')} />
      ) : null}
    </Screen>
  );
}

function Legend({ color, border, label }: { color: string; border?: string; label: string }) {
  return (
    <Row style={{ gap: 6 }}>
      <View style={{ width: 14, height: 14, borderRadius: 4, backgroundColor: color, borderWidth: border ? 1 : 0, borderColor: border, borderStyle: 'dashed' }} />
      <Text v="caption">{label}</Text>
    </Row>
  );
}
