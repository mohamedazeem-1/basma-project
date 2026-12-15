import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Icon } from '@/components/icon';
import { Button, Card, Chips, Field, Notice, Row, Screen, Text, useLoad } from '@/components/ui';
import { api } from '@/lib/api';
import { addDays, cairoToday, daysInclusive } from '@/lib/dates';
import { errorText } from '@/lib/errors';
import { useI18n } from '@/lib/i18n';
import type { LeaveBalance, LeaveType } from '@/lib/models';
import { useSession } from '@/lib/session';
import { space, useColors } from '@/lib/theme';

/** Screen 04-mobile-employee/08-leave-request. */
export default function LeaveNew() {
  const { employee } = useSession();
  const { t } = useI18n();
  const tomorrow = addDays(cairoToday(), 1);
  const [type, setType] = useState<LeaveType>('annual');
  const [from, setFrom] = useState(tomorrow);
  const [to, setTo] = useState(tomorrow);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { data: balance } = useLoad(() => api.get<LeaveBalance>('/leave/balance/me'));

  // Sick leave can start today or earlier (reported after the fact); others from today.
  const minFrom = type === 'sick' ? addDays(cairoToday(), -7) : cairoToday();
  const span = daysInclusive(from, to);

  function moveFrom(n: number) {
    const next = addDays(from, n);
    if (next < minFrom) return;
    setFrom(next);
    if (to < next) setTo(next);
  }
  function moveTo(n: number) {
    const next = addDays(to, n);
    if (next < from) return;
    setTo(next);
  }

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      await api.post('/leave/requests', { type, startDate: from, endDate: to, ...(reason.trim() ? { reason: reason.trim() } : {}) });
      router.back();
    } catch (err) {
      setError(errorText(err, t));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <Text v="label">{t('النوع', 'Type')}</Text>
      <Chips<LeaveType>
        value={type}
        onChange={(v) => {
          setType(v);
          if (v !== 'sick' && from < cairoToday()) {
            setFrom(tomorrow);
            setTo(tomorrow);
          }
        }}
        options={[
          ['annual', t('سنوية', 'Annual')],
          ['casual', t('عارضة', 'Casual')],
          ['sick', t('مرضية', 'Sick')],
          ['unpaid', t('بدون راتب', 'Unpaid')],
          ['exam', t('امتحانات', 'Exams')],
          ['hajj', t('حج', 'Hajj')],
          ['maternity', t('وضع', 'Maternity')],
        ]}
      />
      <Card>
        <DateStepper label={t('من', 'From')} value={from} onMove={moveFrom} />
        <DateStepper label={t('إلى', 'To')} value={to} onMove={moveTo} />
        <Text v="caption">
          {t(`${span} يوم في التقويم. أيام الراحة والإجازات الرسمية لا تُحسب من رصيدك.`, `${span} calendar day(s). Rest days and public holidays are not taken from your balance.`)}
        </Text>
        {balance && (type === 'annual' || type === 'casual') ? (
          <Text v="strong">{t(`رصيدك المتاح: ${balance.available} يوم`, `Available balance: ${balance.available} days`)}</Text>
        ) : null}
      </Card>
      {type === 'casual' && balance ? (
        <Notice
          text={t(
            `تُخصم العارضة من رصيد السنوية. المتبقي لك ${Math.max(0, balance.casualLimit - balance.casualUsed)} من ${balance.casualLimit} أيام في السنة.`,
            `Casual leave comes out of the annual balance. ${Math.max(0, balance.casualLimit - balance.casualUsed)} of ${balance.casualLimit} days left this year.`,
          )}
        />
      ) : null}
      {type === 'sick' ? <Notice text={t('أرسل الشهادة الطبية إلى الموارد البشرية.', 'Send the medical certificate to HR.')} /> : null}
      <Field label={t('ملاحظة', 'Note')} value={reason} onChangeText={setReason} maxLength={500} multiline style={{ minHeight: 80, textAlignVertical: 'top', paddingTop: 12 }} />
      {error ? <Notice tone="danger" text={error} /> : null}
      <Button title={t('إرسال الطلب', 'Send request')} onPress={submit} busy={busy} />
      {employee?.managerName ? (
        <Text v="caption" center>
          {t(`سيذهب الطلب إلى ${employee.managerName} ثم إلى الموارد البشرية.`, `The request goes to ${employee.managerName}, then HR.`)}
        </Text>
      ) : null}
    </Screen>
  );
}

function DateStepper({ label, value, onMove }: { label: string; value: string; onMove: (n: number) => void }) {
  const { t, date, rtl } = useI18n();
  const c = useColors();
  const btn = (n: number, pointsRight: boolean, a11y: string) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={a11y}
      onPress={() => onMove(n)}
      hitSlop={8}
      style={{ width: 40, height: 40, borderRadius: 20, borderWidth: 1, borderColor: c.line, alignItems: 'center', justifyContent: 'center' }}
    >
      <Icon name={pointsRight ? "chevronRight" : "chevronLeft"} color={c.ink} size={18} />
    </Pressable>
  );
  return (
    <Row style={{ justifyContent: 'space-between', paddingVertical: space[1] }}>
      <Text v="label" color="muted" style={{ width: 32 }}>
        {label}
      </Text>
      {btn(-1, rtl, t('يوم قبل', 'Day before'))}
      <View style={{ flex: 1 }}>
        <Text v="strong" center>
          {date(value, 'long')}
        </Text>
      </View>
      {btn(1, !rtl, t('يوم بعد', 'Day after'))}
    </Row>
  );
}
