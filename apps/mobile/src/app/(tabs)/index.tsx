import { Link, router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Platform, Pressable, View } from 'react-native';
import { Icon } from '@/components/icon';
import { PopIn, PressScale, Pulse, useCountUp } from '@/components/motion';
import { Badge, Button, Card, Empty, Notice, Row, Screen, Text, useLoad } from '@/components/ui';
import { api } from '@/lib/api';
import { cairoToday, hhmm } from '@/lib/dates';
import { errorText } from '@/lib/errors';
import { LEAVE_STATUS, LEAVE_TYPE, useI18n } from '@/lib/i18n';
import type { AttendanceRecord, LeaveBalance, LeaveRequest, Onboarding, Payslip } from '@/lib/models';
import { loadConsent, worksRemotely } from '@/lib/consent';
import { currentPosition, pendingPunches, punch, syncPunches } from '@/lib/punch';
import { useSession } from '@/lib/session';
import { radius, space, useColors } from '@/lib/theme';

interface HomeData {
  today: AttendanceRecord | null;
  balance: LeaveBalance | null;
  slip: Payslip | null;
  requests: LeaveRequest[];
  queued: number;
  /** No office: one tap, no location or selfie. */
  remote: boolean;
  team: { present: number; total: number; late: number; onLeave: number } | null;
  unread: number;
  /** Open new-hire checklist (documents and first week), if any. */
  onboarding: { done: number; total: number } | null;
}

/** Screen 04-mobile-employee/02-home. */
export default function Home() {
  const { user, company, employee, hasRole } = useSession();
  const { t, lang, date, time, money, rtl } = useI18n();
  const c = useColors();
  const [now, setNow] = useState(new Date());
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'success' | 'danger' | 'warning'; text: string } | null>(null);
  const isEmployee = !!user?.employeeId;

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 15_000);
    return () => clearInterval(id);
  }, []);

  const { data, reload } = useLoad<HomeData>(async () => {
    await syncPunches().catch(() => undefined);
    const day = cairoToday();
    const [records, balance, slips, requests, team, unread, onboarding] = await Promise.all([
      isEmployee ? api.get<AttendanceRecord[]>(`/attendance?from=${day}&to=${day}`) : Promise.resolve([]),
      isEmployee ? api.get<LeaveBalance>('/leave/balance/me').catch(() => null) : Promise.resolve(null),
      isEmployee ? api.get<Payslip[]>('/payroll/payslips/me').catch(() => []) : Promise.resolve([]),
      isEmployee ? api.get<LeaveRequest[]>(`/leave/requests?employeeId=${user?.employeeId}`).catch(() => []) : Promise.resolve([]),
      hasRole('owner', 'hr', 'manager') ? api.get<HomeData['team']>('/attendance/today').catch(() => null) : Promise.resolve(null),
      api.get<{ unread: number }>('/notifications/unread').then((r) => r.unread).catch(() => 0),
      isEmployee ? api.get<Onboarding>('/onboarding/me').catch(() => null) : Promise.resolve(null),
    ]);
    const remote = isEmployee ? await loadConsent().then(worksRemotely) : false;
    const mine = onboarding?.tasks.filter((x) => x.phase !== 'before') ?? [];
    const ob = mine.length && mine.some((x) => !x.doneAt) ? { done: mine.filter((x) => x.doneAt).length, total: mine.length } : null;
    return { today: records.find((r) => r.employeeId === user?.employeeId) ?? null, balance, slip: slips[0] ?? null, requests: requests.slice(0, 3), queued: await pendingPunches(), remote, team, unread, onboarding: ob };
  });

  const today = data?.today ?? null;
  const kind: 'in' | 'out' = today?.checkIn ? 'out' : 'in';
  const done = !!today?.checkIn && !!today?.checkOut;
  const settings = company?.settings;
  const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', hour: 'numeric', hourCycle: 'h23' }).format(now));
  const firstName = (employee?.fullName ?? user?.fullName ?? '').split(' ')[0];

  /** Check-in goes through the consent screen once, then the selfie camera; declining means QR only. */
  async function onPunch() {
    setMessage(null);
    const consent = await loadConsent();
    if (await worksRemotely()) return punchGps(true);
    if (!consent || !consent.current) return router.push({ pathname: '/consent', params: { next: 'checkin' } });
    if (!consent.granted) return router.push({ pathname: '/scan', params: { kind } });
    if (kind === 'in') return router.push('/selfie');
    await punchGps();
  }

  async function punchGps(remote = false) {
    setBusy(true);
    setMessage(null);
    try {
      const pos = remote ? {} : await currentPosition();
      const r = await punch(kind, { method: 'gps', ...pos });
      if (r.status === 'queued') {
        setMessage({ tone: 'warning', text: t(`سُجّلت بصمتك وأنت بدون إنترنت (${time(r.at)}). ستُرسل تلقائيًا فور عودة الاتصال.`, `Saved offline at ${time(r.at)}. It will be sent when you are back online.`) });
      } else {
        const outside = r.result.record.withinGeofence === false;
        setMessage({
          tone: outside ? 'warning' : 'success',
          text: outside
            ? t('تم التسجيل، لكنك خارج مكان المكتب. سيرى مديرك ذلك.', 'Recorded, but you are outside the office. Your manager will see this.')
            : kind === 'in'
              ? t('تم تسجيل حضورك. يومك سعيد!', 'Checked in. Have a good day!')
              : t('تم تسجيل انصرافك. شكرًا لمجهودك!', 'Checked out. See you tomorrow!'),
        });
      }
      await reload();
    } catch (err) {
      const text = errorText(err, t);
      if (Platform.OS !== 'web') Alert.alert(t('لم تُسجَّل البصمة', 'Not recorded'), text);
      setMessage({ tone: 'danger', text });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen onRefresh={reload}>
      <Row style={{ justifyContent: 'space-between' }}>
        <View>
          <Text v="caption">{hour < 12 ? t('صباح الخير', 'Good morning') : t('مساء الخير', 'Good evening')}</Text>
          <Text v="h3">{firstName}</Text>
        </View>
        <Row>
          <Text v="caption">{company?.name}</Text>
          <PressScale
            accessibilityRole="button"
            accessibilityLabel={data?.unread ? t(`الإشعارات، ${data.unread} جديدة`, `Notifications, ${data.unread} new`) : t('الإشعارات', 'Notifications')}
            onPress={() => router.push('/notifications')}
            style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: c.card, borderWidth: 1, borderColor: c.line, alignItems: 'center', justifyContent: 'center' }}
          >
            <Icon name="bell" color={c.ink} size={20} />
            {data?.unread ? (
              <PopIn style={{ position: 'absolute', top: -2, end: -2 }}>
                <View style={{ minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 4, backgroundColor: c.danger, alignItems: 'center', justifyContent: 'center' }}>
                  <Text v="label" style={{ color: '#FFFFFF', fontSize: 11, lineHeight: 14 }}>
                    {data.unread > 9 ? '9+' : String(data.unread)}
                  </Text>
                </View>
              </PopIn>
            ) : null}
          </PressScale>
        </Row>
      </Row>


      {isEmployee ? (
        <View style={{ backgroundColor: c.brandBlock, borderRadius: radius.lg, padding: space[4], gap: space[3] }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <View>
              <Text v="caption" style={{ color: '#C9D3E3' }}>
                {date(now.toISOString(), 'long')}
              </Text>
              <Text v="h1" style={{ color: '#FFFFFF', fontVariant: ['tabular-nums'] }}>
                {time(now.toISOString())}
              </Text>
            </View>
            {today?.checkIn ? <Badge tone="accent" label={`${t('دخول', 'In')} ${time(today.checkIn)}`} /> : null}
          </Row>
          {done ? (
            <Notice tone="success" text={t(`أنهيت يومك: ${time(today?.checkIn)} – ${time(today?.checkOut)}`, `Day done: ${time(today?.checkIn)} – ${time(today?.checkOut)}`)} />
          ) : (
            // The ring invites the first tap of the day; it stops while busy and after check-in.
            <Pulse color={c.brandTeal} active={kind === 'in' && !busy}>
              <Button
                kind="accent"
                busy={busy}
                onPress={() => void onPunch()}
                icon={<Icon name="fingerprint" color={c.brandNavy} />}
                title={kind === 'in' ? t('سجّل حضورك', 'Check in') : t('سجّل انصرافك', 'Check out')}
              />
            </Pulse>
          )}
          <Row style={{ justifyContent: 'space-between' }}>
            {settings ? (
              <Text v="caption" style={{ color: '#C9D3E3' }}>
                {t(`الدوام من ${hhmm(settings.workStart, lang)} إلى ${hhmm(settings.workEnd, lang)}`, `Hours ${hhmm(settings.workStart, lang)} – ${hhmm(settings.workEnd, lang)}`)}
              </Text>
            ) : null}
            {!done && data && !data.remote ? (
              <Link href={{ pathname: '/scan', params: { kind } }} asChild>
                <Pressable accessibilityRole="link">
                  <Text v="label" style={{ color: '#5EEAD4', textDecorationLine: 'underline' }}>
                    {t('لا يوجد GPS؟ امسح QR', 'No GPS? Scan QR')}
                  </Text>
                </Pressable>
              </Link>
            ) : null}
          </Row>
        </View>
      ) : null}

      {message ? (
        message.tone === 'success' ? (
          <PopIn key={message.text}>
            <Row style={{ backgroundColor: c.successSoft, borderRadius: radius.md, padding: space[3] }}>
              <PopIn delay={120}>
                <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: c.success, alignItems: 'center', justifyContent: 'center' }}>
                  <Icon name="check" color="#FFFFFF" size={16} weight={2.5} />
                </View>
              </PopIn>
              <Text v="strong" style={{ color: c.success, flex: 1 }}>
                {message.text}
              </Text>
            </Row>
          </PopIn>
        ) : (
          <Notice tone={message.tone} text={message.text} />
        )
      ) : null}
      {data?.onboarding ? (
        <PressScale onPress={() => router.push('/onboarding')}>
          <Card style={{ flexDirection: 'row', alignItems: 'center', gap: space[3] }}>
            <Icon name="list" color={c.accent} />
            <View style={{ flex: 1 }}>
              <Text v="strong">{t('قائمة الأسبوع الأول', 'Your first-week checklist')}</Text>
              <Text v="caption">{t(`أنهيت ${data.onboarding.done} من ${data.onboarding.total}. توجد مستندات تحتاج إلى رفع.`, `${data.onboarding.done} of ${data.onboarding.total} done. Some documents are still needed.`)}</Text>
            </View>
            <Icon name={rtl ? 'chevronLeft' : 'chevronRight'} color={c.muted} size={18} />
          </Card>
        </PressScale>
      ) : null}
      {isEmployee ? (
        <PressScale onPress={() => router.push('/tasks')} accessibilityRole="button">
          <Card style={{ flexDirection: 'row', alignItems: 'center', gap: space[3] }}>
            <Icon name="list" color={c.accent} />
            <View style={{ flex: 1 }}>
              <Text v="strong">{t('مهامي', 'My tasks')}</Text>
              <Text v="caption">{t('المطلوب منك وإلى أين وصل', 'What you were asked to do')}</Text>
            </View>
            <Icon name={rtl ? 'chevronLeft' : 'chevronRight'} color={c.muted} size={18} />
          </Card>
        </PressScale>
      ) : null}
      {isEmployee ? (
        <PressScale onPress={() => router.push('/daily-report')} accessibilityRole="button">
          <Card style={{ flexDirection: 'row', alignItems: 'center', gap: space[3] }}>
            <Icon name="file" color={c.accent} />
            <View style={{ flex: 1 }}>
              <Text v="strong">{t('التقرير اليومي', 'Daily report')}</Text>
              <Text v="caption">{t('اكتب ما أنجزته اليوم', 'Write what you did today')}</Text>
            </View>
            <Icon name={rtl ? 'chevronLeft' : 'chevronRight'} color={c.muted} size={18} />
          </Card>
        </PressScale>
      ) : null}
      {data?.queued ? <Notice tone="warning" text={t(`${data.queued} بصمة محفوظة على الموبايل بانتظار الإنترنت.`, `${data.queued} punch(es) saved on the phone, waiting for a connection.`)} /> : null}

      {data?.team ? (
        <PressScale onPress={() => router.push('/team')} accessibilityRole="button" accessibilityLabel={t('حضور الفريق', 'Team attendance')}>
          <Card>
            <Row style={{ justifyContent: 'space-between' }}>
              <Text v="label" color="muted">
                {t('فريقك اليوم', 'Your team today')}
              </Text>
              <Icon name={rtl ? 'chevronLeft' : 'chevronRight'} size={18} color={c.muted} />
            </Row>
            <Row style={{ justifyContent: 'space-between' }}>
              <Stat label={t('حاضر', 'Present')} value={`${data.team.present}/${data.team.total}`} />
              <Stat label={t('متأخر', 'Late')} value={String(data.team.late)} />
              <Stat label={t('إجازة', 'On leave')} value={String(data.team.onLeave)} />
            </Row>
          </Card>
        </PressScale>
      ) : null}

      {isEmployee ? (
        <Row style={{ alignItems: 'stretch' }}>
          <PressScale style={{ flex: 1 }} onPress={() => router.navigate('/requests')}>
            <Card style={{ flex: 1 }}>
              <Text v="caption">{t('رصيد إجازاتك', 'Leave balance')}</Text>
              <Text v="h2">
                <CountUp value={data?.balance?.available} /> <Text v="caption">{t('يوم', 'days')}</Text>
              </Text>
            </Card>
          </PressScale>
          <PressScale style={{ flex: 1 }} onPress={() => router.navigate('/pay')}>
            <Card style={{ flex: 1 }}>
              <Text v="caption">{data?.slip ? t(`راتب ${date(data.slip.period, 'month')}`, `${date(data.slip.period, 'month')} pay`) : t('آخر راتب', 'Last pay')}</Text>
              <Text v="h2" style={{ fontVariant: ['tabular-nums'] }}>
                {data?.slip ? money(data.slip.net) : '—'}
              </Text>
            </Card>
          </PressScale>
        </Row>
      ) : null}

      {isEmployee ? (
        <View style={{ gap: space[2] }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <Text v="h3">{t('طلباتك', 'Your requests')}</Text>
            <Link href="/requests">
              <Text v="label" color="accent">
                {t('الكل', 'All')}
              </Text>
            </Link>
          </Row>
          {data?.requests.length ? (
            data.requests.map((r) => {
              const s = LEAVE_STATUS[r.status];
              return (
                <Card key={r.id} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                  <View style={{ flex: 1 }}>
                    <Text v="strong">{t(`إجازة ${LEAVE_TYPE[r.type]?.[0] ?? ''}`, `${LEAVE_TYPE[r.type]?.[1] ?? ''} leave`)}</Text>
                    <Text v="caption">
                      {date(r.startDate)} · {r.days} {t('يوم', 'days')}
                    </Text>
                  </View>
                  {s ? <Badge tone={s[2]} label={t(s[0], s[1])} /> : null}
                </Card>
              );
            })
          ) : (
            <Empty text={t('لا توجد طلبات بعد', 'No requests yet')} />
          )}
        </View>
      ) : null}
    </Screen>
  );
}

/** A whole number that counts up when it arrives. */
function CountUp({ value }: { value: number | null | undefined }) {
  const n = useCountUp(value);
  return <>{n == null ? '—' : Number.isInteger(value) ? Math.round(n) : n.toFixed(1)}</>;
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ alignItems: 'center', flex: 1 }}>
      <Text v="h3" center>
        {value}
      </Text>
      <Text v="caption" center>
        {label}
      </Text>
    </View>
  );
}
