import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Icon } from '@/components/icon';
import { Badge, Button, Card, Empty, Loading, Notice, Row, Screen, Text, useLoad } from '@/components/ui';
import { api } from '@/lib/api';
import { errorText } from '@/lib/errors';
import { LEAVE_TYPE, useI18n } from '@/lib/i18n';
import type { LeaveRequest } from '@/lib/models';
import { useSession } from '@/lib/session';
import { space, useColors } from '@/lib/theme';

/** Screen 05-mobile-manager/01-approvals (leave requests; other request types come later). */
export default function Approvals() {
  const { user, hasRole } = useSession();
  const hr = hasRole('owner', 'hr');
  const { t, date, rtl } = useI18n();
  const c = useColors();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { data, loading, reload } = useLoad(async () => {
    const rows = await api.get<LeaveRequest[]>('/leave/requests?status=pending');
    // A manager who already approved has nothing left to do; HR sees it as waiting for them.
    return rows.filter((r) => r.employeeId !== user?.employeeId && (hr || !r.managerApprovedAt));
  });

  async function decide(r: LeaveRequest, action: 'approve' | 'reject') {
    setBusy(`${r.id}:${action}`);
    setError(null);
    try {
      await api.post(`/leave/requests/${r.id}/${action}`);
      await reload();
    } catch (err) {
      setError(errorText(err, t));
    } finally {
      setBusy(null);
    }
  }

  const rows = data ?? [];
  return (
    <Screen onRefresh={reload}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Text v="h2">{t('الموافقات', 'Approvals')}</Text>
        {rows.length ? <Badge tone="warning" label={t(`${rows.length} بانتظار القرار`, `${rows.length} waiting`)} /> : null}
      </Row>
      <Row>
        <Pressable style={{ flex: 1 }} accessibilityRole="button" onPress={() => router.push('/team')}>
          <Card style={{ alignItems: 'center', gap: 4 }}>
            <Icon name="clock" color={c.accent} />
            <Text v="label" center>{t('حضور الفريق', 'Team attendance')}</Text>
          </Card>
        </Pressable>
        <Pressable style={{ flex: 1 }} accessibilityRole="button" onPress={() => router.push('/team-leaves')}>
          <Card style={{ alignItems: 'center', gap: 4 }}>
            <Icon name="calendar" color={c.accent} />
            <Text v="label" center>{t('إجازات الفريق', 'Team leave')}</Text>
          </Card>
        </Pressable>
        <Pressable style={{ flex: 1 }} accessibilityRole="button" onPress={() => router.push('/requisitions')}>
          <Card style={{ alignItems: 'center', gap: 4 }}>
            <Icon name="user" color={c.accent} />
            <Text v="label" center>{t('طلب موظفين', 'Requisitions')}</Text>
          </Card>
        </Pressable>
      </Row>
      {error ? <Notice tone="danger" text={error} /> : null}
      {loading ? <Loading /> : null}
      {data && !rows.length ? <Empty text={t('لا يوجد ما ينتظرك. كل شيء على ما يرام.', 'Nothing waiting for you.')} /> : null}
      {rows.map((r) => {
        const type = LEAVE_TYPE[r.type];
        const old = Date.now() - Date.parse(r.createdAt) > 2 * 86_400_000;
        return (
          <Card key={r.id}>
            <Pressable accessibilityRole="button" onPress={() => router.push({ pathname: '/leave-request/[id]', params: { id: r.id } })}>
            <Row style={{ justifyContent: 'space-between' }}>
              <View style={{ flex: 1 }}>
                <Text v="strong">{r.employeeName}</Text>
                <Text v="caption">
                  {type ? t(`إجازة ${type[0]}`, `${type[1]} leave`) : r.type} · {r.startDate === r.endDate ? date(r.startDate) : `${date(r.startDate)} – ${date(r.endDate)}`} · {r.days} {t('يوم', 'days')}
                </Text>
              </View>
              {old ? <Badge tone="danger" label={t('منذ أكثر من يومين', 'Over 2 days')} /> : null}
              <Icon name={rtl ? 'chevronLeft' : 'chevronRight'} size={18} color={c.muted} />
            </Row>
            </Pressable>
            {r.reason ? <Text v="caption">{r.reason}</Text> : null}
            {r.managerApprovedAt ? <Badge tone="success" label={t(`وافق ${r.managerApprovedByName ?? 'المدير'}`, `Approved by ${r.managerApprovedByName ?? 'the manager'}`)} /> : null}
            <Row style={{ marginTop: space[1] }}>
              <View style={{ flex: 1 }}>
                <Button title={t('موافقة', 'Approve')} busy={busy === `${r.id}:approve`} disabled={!!busy} onPress={() => void decide(r, 'approve')} />
              </View>
              <View style={{ flex: 1 }}>
                <Button kind="secondary" title={t('رفض', 'Reject')} busy={busy === `${r.id}:reject`} disabled={!!busy} onPress={() => void decide(r, 'reject')} />
              </View>
            </Row>
          </Card>
        );
      })}
    </Screen>
  );
}
