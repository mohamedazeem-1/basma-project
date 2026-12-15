import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Icon } from '@/components/icon';
import { Badge, Card, Empty, Loading, Row, Screen, Text, useLoad } from '@/components/ui';
import { api } from '@/lib/api';
import { cairoToday, monthStart } from '@/lib/dates';
import { useI18n } from '@/lib/i18n';
import type { AttendanceRecord } from '@/lib/models';
import { useSession } from '@/lib/session';
import { space, useColors } from '@/lib/theme';

/** Screen 04-mobile-employee/07-attendance-history: one month of the employee's own days. */
export default function AttendanceHistory() {
  const { user } = useSession();
  const { t, date, time, rtl } = useI18n();
  const c = useColors();
  const [month, setMonth] = useState(cairoToday().slice(0, 7));
  const thisMonth = cairoToday().slice(0, 7);

  const { data, loading, reload } = useLoad(async () => {
    const from = monthStart(`${month}-01`);
    const last = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).toISOString().slice(0, 10);
    const to = last > cairoToday() ? cairoToday() : last;
    const rows = await api.get<AttendanceRecord[]>(`/attendance?from=${from}&to=${to}`);
    return rows.filter((r) => r.employeeId === user?.employeeId).sort((a, b) => b.workDate.localeCompare(a.workDate));
  });

  useEffect(() => {
    void reload();
  }, [month, reload]);

  function shift(n: number) {
    const d = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1 + n, 1));
    const next = d.toISOString().slice(0, 7);
    if (next > thisMonth) return;
    setMonth(next);
  }

  const rows = data ?? [];
  const present = rows.filter((r) => r.checkIn).length;
  const late = rows.reduce((s, r) => s + r.lateMinutes, 0);

  return (
    <Screen onRefresh={reload}>
      <Text v="h2">{t('سجل الحضور', 'Attendance history')}</Text>
      <Row style={{ justifyContent: 'space-between' }}>
        <Pressable accessibilityRole="button" accessibilityLabel={t('الشهر السابق', 'Previous month')} onPress={() => shift(-1)} hitSlop={10} >
          <Icon name={rtl ? "chevronRight" : "chevronLeft"} color={c.ink} />
        </Pressable>
        <Text v="h3">{date(month, 'month')}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel={t('الشهر التالي', 'Next month')} onPress={() => shift(1)} hitSlop={10} disabled={month >= thisMonth} style={{ opacity: month >= thisMonth ? 0.3 : 1 }}>
          <Icon name={rtl ? "chevronLeft" : "chevronRight"} color={c.ink} />
        </Pressable>
      </Row>
      <Row>
        <Card style={{ flex: 1 }}>
          <Text v="caption">{t('حضرت', 'Present')}</Text>
          <Text v="h2">
            {present} <Text v="caption">{t('يوم', 'days')}</Text>
          </Text>
        </Card>
        <Card style={{ flex: 1 }}>
          <Text v="caption">{t('تأخير', 'Late')}</Text>
          <Text v="h2">
            {late} <Text v="caption">{t('دقيقة', 'min')}</Text>
          </Text>
        </Card>
      </Row>
      {loading ? (
        <Loading />
      ) : rows.length ? (
        <Card style={{ gap: 0, paddingVertical: space[2] }}>
          {rows.map((r, i) => (
            <Row key={r.id} style={{ justifyContent: 'space-between', paddingVertical: space[3], borderTopWidth: i ? 1 : 0, borderTopColor: c.line }}>
              <View style={{ flex: 1 }}>
                <Text v="strong">{date(r.workDate, 'weekday')}</Text>
                <Text v="caption">
                  {t('دخول', 'In')} {time(r.checkIn)} · {t('خروج', 'Out')} {time(r.checkOut)}
                </Text>
              </View>
              {r.lateMinutes > 0 ? (
                <Badge tone="warning" label={t(`متأخر ${r.lateMinutes} د`, `Late ${r.lateMinutes} min`)} />
              ) : r.withinGeofence === false ? (
                <Badge tone="warning" label={t('خارج المكتب', 'Off-site')} />
              ) : (
                <Badge tone="success" label={t('في الموعد', 'On time')} />
              )}
            </Row>
          ))}
        </Card>
      ) : (
        <Empty text={t('لا توجد بصمات في هذا الشهر', 'No check-ins this month')} />
      )}
      <Text v="caption" center>
        {t('إذا نسيت تسجيل البصمة، تواصل مع الموارد البشرية لتصحيح اليوم.', 'If you missed a punch, ask HR to correct the day.')}
      </Text>
    </Screen>
  );
}
