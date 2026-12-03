import { useEffect, useState } from 'react';
import { Linking, Pressable, View } from 'react-native';
import { Avatar } from '@/components/avatar';
import { Icon } from '@/components/icon';
import { FadeIn } from '@/components/motion';
import { Badge, Card, Empty, Loading, Notice, Row, Screen, Text, useLoad } from '@/components/ui';
import { api } from '@/lib/api';
import { addDays, cairoToday } from '@/lib/dates';
import { errorText } from '@/lib/errors';
import { useI18n } from '@/lib/i18n';
import { radius, space, useColors } from '@/lib/theme';

type Status = 'onTime' | 'late' | 'leave' | 'absent' | 'off' | 'holiday';

interface Member {
  employeeId: string;
  fullName: string;
  jobTitle: string | null;
  phone: string | null;
  checkIn: string | null;
  checkOut: string | null;
  method: string | null;
  withinGeofence: boolean | null;
  lateMinutes: number;
  status: Status;
}

interface TeamDay {
  date: string;
  restDay: boolean;
  holiday?: { nameAr: string; nameEn: string } | null;
  present: number;
  late: number;
  onLeave: number;
  absent: number;
  total: number;
  members: Member[];
}

/** Screen 05-mobile-manager/06-team-attendance. */
export default function Team() {
  const { t, time, date, rtl } = useI18n();
  const c = useColors();
  const today = cairoToday();
  const [day, setDay] = useState(today);
  const { data, error, loading, reload } = useLoad(() => api.get<TeamDay>(`/attendance/team?date=${day}`));
  useEffect(() => {
    void reload();
  }, [day, reload]);

  const badge = (m: Member) => {
    switch (m.status) {
      case 'onTime':
        return <Badge tone="success" label={t('في الموعد', 'On time')} />;
      case 'late':
        return <Badge tone="warning" label={t(`متأخر ${m.lateMinutes} د`, `${m.lateMinutes} min late`)} />;
      case 'holiday':
        return <Badge tone="accent" label={t('إجازة رسمية', 'Public holiday')} />;
      case 'leave':
        return <Badge tone="accent" label={t('إجازة', 'On leave')} />;
      case 'absent':
        return <Badge tone="danger" label={t('غايب', 'Absent')} />;
      default:
        return <Badge label={t('راحة', 'Rest day')} />;
    }
  };

  // Absent people first, then late, so the ones to follow up on are at the top.
  const order: Record<Status, number> = { absent: 0, late: 1, onTime: 2, leave: 3, holiday: 4, off: 5 };
  const members = [...(data?.members ?? [])].sort((a, b) => order[a.status] - order[b.status] || a.fullName.localeCompare(b.fullName));
  const prev = rtl ? 'chevronRight' : 'chevronLeft';
  const next = rtl ? 'chevronLeft' : 'chevronRight';

  return (
    <Screen onRefresh={reload}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Pressable accessibilityRole="button" accessibilityLabel={t('اليوم اللي قبله', 'Previous day')} onPress={() => setDay(addDays(day, -1))} hitSlop={12}>
          <Icon name={prev} color={c.ink} />
        </Pressable>
        <View style={{ alignItems: 'center' }}>
          <Text v="strong" center>
            {day === today ? t('النهارده', 'Today') : date(day, 'long')}
          </Text>
          {day !== today ? (
            <Pressable accessibilityRole="button" onPress={() => setDay(today)} hitSlop={8}>
              <Text v="caption" center style={{ color: c.accent }}>
                {t('ارجع للنهارده', 'Back to today')}
              </Text>
            </Pressable>
          ) : null}
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('اليوم اللي بعده', 'Next day')}
          accessibilityState={{ disabled: day >= today }}
          disabled={day >= today}
          onPress={() => setDay(addDays(day, 1))}
          hitSlop={12}
          style={{ opacity: day >= today ? 0.3 : 1 }}
        >
          <Icon name={next} color={c.ink} />
        </Pressable>
      </Row>

      {error ? <Notice tone="danger" text={errorText(error, t)} /> : null}
      {loading && !data ? <Loading /> : null}

      {data ? (
        <FadeIn key={data.date}>
          <Card>
            <Row style={{ justifyContent: 'space-between' }}>
              <Big label={t('حاضر', 'Present')} value={`${data.present}`} sub={t(`من ${data.total}`, `of ${data.total}`)} />
              <Big label={t('متأخر', 'Late')} value={`${data.late}`} tone={data.late ? 'warning' : undefined} />
              <Big label={t('إجازة', 'On leave')} value={`${data.onLeave}`} />
              <Big label={t('غايب', 'Absent')} value={`${data.absent}`} tone={data.absent ? 'danger' : undefined} />
            </Row>
          </Card>
        </FadeIn>
      ) : null}
      {data?.holiday ? <Notice text={t(`النهارده إجازة رسمية: ${data.holiday.nameAr}`, `Public holiday today: ${data.holiday.nameEn}`)} /> : null}
      {!data?.holiday && data?.restDay ? <Notice text={t('اليوم ده إجازة أسبوعية.', 'This is a weekly rest day.')} /> : null}
      {data && !members.length ? <Empty text={t('مفيش حد في فريقك لسه.', 'Nobody on your team yet.')} /> : null}

      {members.map((m, i) => (
        <FadeIn key={m.employeeId} delay={Math.min(i, 8) * 40}>
          <Card>
            <Row style={{ gap: space[3] }}>
              <Avatar name={m.fullName} />
              <View style={{ flex: 1, gap: 2 }}>
                <Text v="strong">{m.fullName}</Text>
                <Text v="caption">
                  {t('دخول', 'In')} {m.checkIn ? time(m.checkIn) : '—'}
                  {m.checkOut ? ` · ${t('خروج', 'Out')} ${time(m.checkOut)}` : ''}
                  {m.withinGeofence === false ? ` · ${t('برّه المكتب', 'outside office')}` : ''}
                </Text>
              </View>
              {badge(m)}
            </Row>
            {m.status === 'absent' && m.phone && day === today ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => void Linking.openURL(`tel:${m.phone}`)}
                style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space[2], marginTop: space[2], paddingVertical: space[2], borderRadius: radius.md, backgroundColor: c.sunken }}
              >
                <Icon name="phone" size={18} color={c.accent} />
                <Text v="label" style={{ color: c.accent }}>
                  {t(`كلّم ${m.fullName.split(' ')[0]}`, `Call ${m.fullName.split(' ')[0]}`)}
                </Text>
              </Pressable>
            ) : null}
          </Card>
        </FadeIn>
      ))}
    </Screen>
  );
}

function Big({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: 'warning' | 'danger' }) {
  return (
    <View style={{ alignItems: 'center', flex: 1 }}>
      <Text v="h2" center color={tone}>
        {value}
      </Text>
      <Text v="caption" center>
        {sub ? `${label} ${sub}` : label}
      </Text>
    </View>
  );
}
