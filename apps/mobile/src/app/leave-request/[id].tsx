import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, Platform, View } from 'react-native';
import { Avatar } from '@/components/avatar';
import { FadeIn, PopIn } from '@/components/motion';
import { Badge, Button, Card, Field, KV, Loading, Notice, Row, Screen, Text, useLoad } from '@/components/ui';
import { api } from '@/lib/api';
import { errorText } from '@/lib/errors';
import { LEAVE_STATUS, LEAVE_TYPE, useI18n } from '@/lib/i18n';
import type { LeaveRequest } from '@/lib/models';
import { space } from '@/lib/theme';

interface Detail {
  request: LeaveRequest;
  employee: { id: string; fullName: string; jobTitle: string | null; departmentName: string | null };
  /** Annual/casual days left if this is approved; null for other leave types. */
  balanceAfter: number | null;
  teamSize: number;
  overlaps: Array<{ id: string; employeeName: string; startDate: string; endDate: string; status: 'approved' | 'pending' }>;
  canDecide: boolean;
}

/** Screen 05-mobile-manager/02-request-detail. */
export default function LeaveRequestDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, date } = useI18n();
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState<'approve' | 'reject' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<'approved' | 'rejected' | null>(null);
  const { data, error: loadError, loading } = useLoad(() => api.get<Detail>(`/leave/requests/${id}`));

  async function decide(action: 'approve' | 'reject') {
    setBusy(action);
    setError(null);
    try {
      await api.post(`/leave/requests/${id}/${action}`, note.trim() ? { note: note.trim() } : {});
      setDone(action === 'approve' ? 'approved' : 'rejected');
      setTimeout(() => (router.canGoBack() ? router.back() : router.replace('/approvals')), 900);
    } catch (err) {
      const text = errorText(err, t);
      if (Platform.OS !== 'web') Alert.alert(t('لم يتم', 'Not saved'), text);
      setError(text);
    } finally {
      setBusy(null);
    }
  }

  if (loading && !data) return <Screen><Loading /></Screen>;
  if (!data) return <Screen><Notice tone="danger" text={errorText(loadError, t)} /></Screen>;

  const { request: r, employee: e } = data;
  const type = LEAVE_TYPE[r.type];
  const status = LEAVE_STATUS[r.status];
  const period = r.startDate === r.endDate ? date(r.startDate, 'day') : `${date(r.startDate, 'day')} – ${date(r.endDate, 'day')}`;
  const others = data.overlaps.length;

  return (
    <Screen>
      <FadeIn>
        <Card>
          <Row style={{ gap: space[3] }}>
            <Avatar name={e.fullName} size={48} />
            <View style={{ flex: 1 }}>
              <Text v="h3">{e.fullName}</Text>
              <Text v="caption">{[e.jobTitle, e.departmentName].filter(Boolean).join(' · ') || '—'}</Text>
            </View>
            {status ? <Badge tone={status[2]} label={t(status[0], status[1])} /> : null}
          </Row>
        </Card>
      </FadeIn>

      <FadeIn delay={60}>
        <Card>
          <KV label={t('النوع', 'Type')} value={type ? t(`إجازة ${type[0]}`, `${type[1]} leave`) : r.type} />
          <KV label={t('الفترة', 'Dates')} value={period} />
          <KV label={t('المدة', 'Length')} value={t(`${r.days} أيام عمل`, `${r.days} working days`)} strong />
          {data.balanceAfter !== null ? (
            <KV label={t('رصيده بعدها', 'Balance after')} value={t(`${data.balanceAfter} يوم`, `${data.balanceAfter} days`)} color={data.balanceAfter < 0 ? 'danger' : undefined} />
          ) : null}
          {r.reason ? <KV label={t('السبب', 'Reason')} value={r.reason} /> : null}
          {r.decisionNote ? <KV label={t('ملاحظة القرار', 'Decision note')} value={r.decisionNote} /> : null}
        </Card>
      </FadeIn>

      <FadeIn delay={120}>
        <Card>
          <Text v="label" color="muted">
            {t('من سيغطي', 'Cover')}
          </Text>
          {others ? (
            data.overlaps.map((o) => (
              <Row key={o.id} style={{ gap: space[2] }}>
                <Avatar name={o.employeeName} size={28} />
                <Text v="body" style={{ flex: 1 }}>
                  {o.employeeName}
                </Text>
                <Text v="caption">
                  {o.startDate === o.endDate ? date(o.startDate) : `${date(o.startDate)} – ${date(o.endDate)}`}
                  {o.status === 'pending' ? ` · ${t('بانتظار الرد', 'pending')}` : ''}
                </Text>
              </Row>
            ))
          ) : (
            <Text v="body">{t('لا يوجد أحد آخر من الفريق في إجازة في نفس الأيام. لن يتأثر الفريق.', 'Nobody else on the team is off on these days.')}</Text>
          )}
          {others && data.teamSize > 1 && (others + 1) / data.teamSize >= 0.4 ? (
            <Notice tone="warning" text={t(`${others + 1} من ${data.teamSize} سيكونون في إجازة في نفس الفترة.`, `${others + 1} of ${data.teamSize} would be off at the same time.`)} />
          ) : null}
        </Card>
      </FadeIn>

      {done ? (
        <PopIn>
          <Notice tone={done === 'approved' ? 'success' : 'warning'} text={done === 'approved' ? t('تمت الموافقة عليها وأبلغناه.', 'Approved. They have been told.') : t('رُفضت وأبلغناه.', 'Declined. They have been told.')} />
        </PopIn>
      ) : data.canDecide ? (
        <FadeIn delay={180}>
          <View style={{ gap: space[3] }}>
            <Field label={t('تعليقك (اختياري)', 'Your comment (optional)')} value={note} onChangeText={setNote} maxLength={500} multiline />
            {error ? <Notice tone="danger" text={error} /> : null}
            <Row>
              <View style={{ flex: 1 }}>
                <Button kind="secondary" title={t('رفض', 'Decline')} busy={busy === 'reject'} disabled={!!busy} onPress={() => void decide('reject')} />
              </View>
              <View style={{ flex: 1 }}>
                <Button title={t('موافقة', 'Approve')} busy={busy === 'approve'} disabled={!!busy} onPress={() => void decide('approve')} />
              </View>
            </Row>
          </View>
        </FadeIn>
      ) : null}
    </Screen>
  );
}
