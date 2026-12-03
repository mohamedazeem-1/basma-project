import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, Platform, Pressable, View } from 'react-native';
import { Icon } from '@/components/icon';
import { PopIn } from '@/components/motion';
import { Badge, Button, Card, Chips, Field, KV, Loading, Notice, Row, Screen, Text, useLoad } from '@/components/ui';
import { api } from '@/lib/api';
import { addDays, cairoToday } from '@/lib/dates';
import { errorText } from '@/lib/errors';
import { useI18n } from '@/lib/i18n';
import type { LeaveBalance, Resignation } from '@/lib/models';
import { space, useColors } from '@/lib/theme';

type Reason = NonNullable<Resignation['reason']>;

/** Screen 04-mobile-employee/16-resign. */
export default function Resign() {
  const { t, date, rtl } = useI18n();
  // A month from today as a starting point; the employee moves it day by day.
  const [lastDay, setLastDay] = useState(addDays(cairoToday(), 30));
  const [reason, setReason] = useState<Reason | 'none'>('none');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { data, loading, reload } = useLoad(async () => {
    const [r, balance] = await Promise.all([
      api.get<{ resignation: Resignation | null }>('/resignations/me'),
      api.get<LeaveBalance>('/leave/balance/me').catch(() => null),
    ]);
    return { resignation: r.resignation, balance };
  });

  const current = data?.resignation && data.resignation.status !== 'withdrawn' ? data.resignation : null;

  function move(n: number) {
    const next = addDays(lastDay, n);
    if (next >= cairoToday()) setLastDay(next);
  }

  function confirm(q: string, body: string, ok: () => void) {
    if (Platform.OS === 'web') {
      if (window.confirm(`${q}\n${body}`)) ok();
      return;
    }
    Alert.alert(q, body, [
      { text: t('لأ', 'No'), style: 'cancel' },
      { text: t('أيوه', 'Yes'), style: 'destructive', onPress: ok },
    ]);
  }

  function submit() {
    confirm(t('تبعت الاستقالة؟', 'Send your resignation?'), t(`آخر يوم: ${date(lastDay, 'long')}`, `Last day: ${date(lastDay, 'long')}`), async () => {
      setBusy(true);
      setError(null);
      try {
        await api.post('/resignations', { lastDay, ...(reason !== 'none' ? { reason } : {}), ...(note.trim() ? { note: note.trim() } : {}) });
        await reload();
      } catch (err) {
        setError(errorText(err, t));
      } finally {
        setBusy(false);
      }
    });
  }

  function withdraw(r: Resignation) {
    confirm(t('تسحب الاستقالة؟', 'Withdraw your resignation?'), t('مديرك والموارد البشرية هيعرفوا.', 'Your manager and HR will be told.'), async () => {
      setBusy(true);
      try {
        await api.post(`/resignations/${r.id}/withdraw`);
        await reload();
      } catch (err) {
        setError(errorText(err, t));
      } finally {
        setBusy(false);
      }
    });
  }

  if (loading) {
    return (
      <Screen>
        <Loading />
      </Screen>
    );
  }

  if (current) {
    const pending = current.status === 'pending';
    return (
      <Screen onRefresh={reload}>
        <PopIn>
          <Card style={{ gap: space[2] }}>
            <Row style={{ justifyContent: 'space-between' }}>
              <Text v="h3">{t('استقالتك', 'Your resignation')}</Text>
              <Badge tone={pending ? 'warning' : 'success'} label={pending ? t('مستنية الموارد البشرية', 'With HR') : t('اتقبلت', 'Accepted')} />
            </Row>
            <KV label={t('آخر يوم عمل', 'Last working day')} value={date(current.lastDay, 'long')} />
            <KV label={t('اتبعتت', 'Sent')} value={date(current.createdAt)} />
            {current.note ? <Text v="caption">{current.note}</Text> : null}
          </Card>
        </PopIn>
        <Notice
          text={
            pending
              ? t('تقدر تسحبها طول ما الموارد البشرية لسه ماقبلتهاش.', 'You can withdraw it until HR accepts it.')
              : t('الموارد البشرية هتتواصل معاك بخصوص المستحقات وتسليم العهدة.', 'HR will contact you about your final pay and returning equipment.')
          }
        />
        {error ? <Notice tone="danger" text={error} /> : null}
        {pending ? <Button kind="secondary" busy={busy} onPress={() => withdraw(current)} title={t('اسحب الاستقالة', 'Withdraw')} /> : null}
      </Screen>
    );
  }

  return (
    <Screen>
      <Notice text={t('الطلب هيروح لمديرك المباشر وبعدين للموارد البشرية. تقدر تسحبه طول ما لسه محدش وافق عليه.', 'It goes to your manager and then HR. You can withdraw it until it is accepted.')} />

      <Card>
        <Text v="label">{t('آخر يوم عمل متوقع', 'Proposed last working day')}</Text>
        <Row style={{ justifyContent: 'space-between' }}>
          <Stepper icon={rtl ? 'chevronRight' : 'chevronLeft'} label={t('يوم قبل', 'Day earlier')} onPress={() => move(-1)} />
          <View style={{ alignItems: 'center' }}>
            <Text v="h3">{date(lastDay, 'long')}</Text>
            <Text v="caption">{lastDay}</Text>
          </View>
          <Stepper icon={rtl ? 'chevronLeft' : 'chevronRight'} label={t('يوم بعد', 'Day later')} onPress={() => move(1)} />
        </Row>
        <Row style={{ justifyContent: 'center' }}>
          <Pressable accessibilityRole="button" onPress={() => move(-7)} hitSlop={6}>
            <Text v="label" color="accent">
              {t('− أسبوع', '− week')}
            </Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={() => move(7)} hitSlop={6}>
            <Text v="label" color="accent">
              {t('+ أسبوع', '+ week')}
            </Text>
          </Pressable>
        </Row>
        <Text v="caption">{t('مدة الإخطار في عقدك. الموارد البشرية هتأكد التاريخ.', 'Your contract sets the notice period. HR will confirm the date.')}</Text>
      </Card>

      <Text v="label">{t('سبب الاستقالة (اختياري)', 'Reason (optional)')}</Text>
      <Chips<Reason | 'none'>
        value={reason}
        onChange={setReason}
        options={[
          ['better_offer', t('فرصة أفضل', 'Better offer')],
          ['personal', t('ظروف شخصية', 'Personal')],
          ['travel_study', t('سفر أو دراسة', 'Travel or study')],
          ['other', t('سبب تاني', 'Other')],
        ]}
      />
      <Field label={t('كلمة لمديرك (اختياري)', 'A note for your manager (optional)')} value={note} onChangeText={setNote} multiline maxLength={1000} style={{ minHeight: 80 }} />

      {data?.balance ? (
        <Card>
          <Text v="h3">{t('تقدير مستحقاتك', 'Your final pay, roughly')}</Text>
          <KV label={t('رصيد إجازات هيتصرف مقابله', 'Leave days paid out')} value={t(`${data.balance.available} يوم`, `${data.balance.available} days`)} />
          <Text v="caption">{t('الرقم النهائي بيتحسب بعد موافقة الموارد البشرية.', 'The final figure is worked out after HR accepts.')}</Text>
        </Card>
      ) : null}

      {error ? <Notice tone="danger" text={error} /> : null}
      <Button kind="danger" busy={busy} onPress={submit} title={t('ابعت الاستقالة', 'Send resignation')} />
      <Button kind="secondary" onPress={() => router.back()} title={t('رجوع', 'Back')} />
    </Screen>
  );
}

function Stepper({ icon, label, onPress }: { icon: 'chevronLeft' | 'chevronRight'; label: string; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} hitSlop={8} style={{ padding: space[2] }}>
      <Icon name={icon} color={c.ink} />
    </Pressable>
  );
}
