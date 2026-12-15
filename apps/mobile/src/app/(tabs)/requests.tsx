import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, Platform, View } from 'react-native';
import { Icon } from '@/components/icon';
import { GrowBar } from '@/components/motion';
import { Badge, Button, Card, Empty, Loading, Row, Screen, Text, useLoad } from '@/components/ui';
import { api } from '@/lib/api';
import { errorText } from '@/lib/errors';
import { LEAVE_STATUS, LEAVE_TYPE, useI18n } from '@/lib/i18n';
import type { LeaveBalance, LeaveRequest } from '@/lib/models';
import { useSession } from '@/lib/session';
import { radius, space, useColors } from '@/lib/theme';

/** Screens 04-mobile-employee/09-balances and 11-requests. */
export default function Requests() {
  const { user } = useSession();
  const { t, date } = useI18n();
  const c = useColors();
  const [busyId, setBusyId] = useState<string | null>(null);
  const { data, loading, reload } = useLoad(async () => {
    const [balance, requests] = await Promise.all([
      api.get<LeaveBalance>('/leave/balance/me'),
      api.get<LeaveRequest[]>(`/leave/requests?employeeId=${user?.employeeId}`),
    ]);
    return { balance, requests };
  });

  async function cancel(r: LeaveRequest) {
    const go = async () => {
      setBusyId(r.id);
      try {
        await api.post(`/leave/requests/${r.id}/cancel`);
        await reload();
      } catch (err) {
        const msg = errorText(err, t);
        if (Platform.OS === 'web') window.alert(msg);
        else Alert.alert(t('لا تلغِه', 'Not cancelled'), msg);
      } finally {
        setBusyId(null);
      }
    };
    const q = t('إلغاء هذا الطلب؟', 'Cancel this request?');
    if (Platform.OS === 'web') {
      if (window.confirm(q)) void go();
    } else {
      Alert.alert(q, undefined, [
        { text: t('لا', 'No'), style: 'cancel' },
        { text: t('ألغِه', 'Cancel it'), style: 'destructive', onPress: () => void go() },
      ]);
    }
  }

  const b = data?.balance;
  return (
    <Screen onRefresh={reload}>
      <Text v="h2">{t('طلباتي', 'My requests')}</Text>
      {loading ? <Loading /> : null}
      {b ? (
        <Card>
          <Text v="h3">{t('أرصدة الإجازات', 'Leave balances')}</Text>
          <Meter label={t('السنوية', 'Annual')} value={b.available} total={b.entitlement} unit={t('يوم', 'days')} color={c.brandTeal} track={c.sunken} />
          <Meter
            label={t('العارضة (من السنوية)', 'Casual (from annual)')}
            value={Math.max(0, b.casualLimit - b.casualUsed)}
            total={b.casualLimit}
            unit={t('يوم', 'days')}
            color={c.brandAmber}
            track={c.sunken}
          />
          {b.pending ? <Text v="caption">{t(`${b.pending} يوم في طلبات بانتظار الموافقة`, `${b.pending} days in pending requests`)}</Text> : null}
          {b.sickDaysUsed !== undefined ? <Text v="caption">{t(`أيام المرضية هذه السنة: ${b.sickDaysUsed}`, `Sick days this year: ${b.sickDaysUsed}`)}</Text> : null}
        </Card>
      ) : null}
      <Button title={t('اطلب إجازة', 'Request leave')} onPress={() => router.push('/leave-new')} icon={<Icon name="plus" color={c.onPrimary} size={18} />} />

      <Text v="h3">{t('الطلبات', 'Requests')}</Text>
      {data && !data.requests.length ? <Empty text={t('لا توجد طلبات بعد', 'No requests yet')} /> : null}
      {data?.requests.map((r) => {
        const s = LEAVE_STATUS[r.status];
        const type = LEAVE_TYPE[r.type];
        return (
          <Card key={r.id}>
            <Row style={{ justifyContent: 'space-between' }}>
              <View style={{ flex: 1 }}>
                <Text v="strong">{type ? t(`إجازة ${type[0]}`, `${type[1]} leave`) : r.type}</Text>
                <Text v="caption">
                  {r.startDate === r.endDate ? date(r.startDate) : `${date(r.startDate)} – ${date(r.endDate)}`} · {r.days} {t('يوم', 'days')}
                </Text>
              </View>
              {s ? <Badge tone={s[2]} label={t(s[0], s[1])} /> : null}
            </Row>
            {r.reason ? <Text v="caption">{r.reason}</Text> : null}
            {r.status === 'pending' && r.managerApprovedAt ? <Text v="caption" color="success">{t('وافق مديرك · بانتظار الموارد البشرية', 'Your manager approved · waiting for HR')}</Text> : null}
            {r.decisionNote ? <Text v="caption">{t(`رد المدير: ${r.decisionNote}`, `Manager's note: ${r.decisionNote}`)}</Text> : null}
            {r.status === 'pending' ? <Button kind="secondary" title={t('إلغاء الطلب', 'Cancel request')} busy={busyId === r.id} onPress={() => void cancel(r)} /> : null}
          </Card>
        );
      })}
    </Screen>
  );
}

function Meter({ label, value, total, unit, color, track }: { label: string; value: number; total: number; unit: string; color: string; track: string }) {
  const pct = total > 0 ? Math.min(1, Math.max(0, value / total)) : 0;
  return (
    <View style={{ gap: 6, marginTop: space[2] }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Text v="body">{label}</Text>
        <Text v="strong">
          {value} <Text v="caption">/ {total} {unit}</Text>
        </Text>
      </Row>
      <View style={{ height: 8, borderRadius: radius.full, backgroundColor: track, overflow: 'hidden' }}>
        <GrowBar fraction={pct} color={color} />
      </View>
    </View>
  );
}
