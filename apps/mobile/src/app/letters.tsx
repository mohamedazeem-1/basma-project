import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { FadeIn, PopIn } from '@/components/motion';
import { Badge, Button, Card, Chips, Empty, Field, Loading, Notice, Row, Screen, Text, useLoad } from '@/components/ui';
import { api } from '@/lib/api';
import { errorText } from '@/lib/errors';
import { useI18n } from '@/lib/i18n';
import type { HrRequest, HrRequestType } from '@/lib/models';
import { shareHtml } from '@/lib/share-html';
import { radius, space, useColors } from '@/lib/theme';

const TYPE: Record<HrRequestType, [string, string]> = {
  salary_certificate: ['شهادة مفردات راتب', 'Salary certificate'],
  employment_letter: ['خطاب تعريف', 'Employment letter'],
  experience_certificate: ['شهادة خبرة', 'Experience certificate'],
  other: ['طلب آخر', 'Other request'],
};

/** Requests to HR: salary certificate, employment letter and other papers; issued letters can be saved as PDF. */
export default function Letters() {
  const { t, lang, date } = useI18n();
  const c = useColors();
  const [type, setType] = useState<HrRequestType>('salary_certificate');
  const [language, setLanguage] = useState<'ar' | 'en'>('ar');
  const [addressedTo, setAddressedTo] = useState('');
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const { data, loading, error, reload } = useLoad(() => api.get<HrRequest[]>('/requests/me'));
  const label = (k: HrRequestType) => (lang === 'ar' ? TYPE[k][0] : TYPE[k][1]);

  async function send() {
    if (type === 'other' && details.trim().length < 3) {
      setMessage({ tone: 'danger', text: t('اكتب طلبك في التفاصيل.', 'Describe what you need in the details.') });
      return;
    }
    setMessage(null);
    setBusy('new');
    try {
      await api.post('/requests', {
        type,
        language,
        ...(addressedTo.trim() ? { addressedTo: addressedTo.trim() } : {}),
        ...(details.trim() ? { details: details.trim() } : {}),
      });
      setAddressedTo('');
      setDetails('');
      setMessage({ tone: 'success', text: t('وصل الطلب إلى الموارد البشرية. سيصلك إشعار عندما يجهز.', 'Sent to HR. You will get a notification when it is ready.') });
      await reload();
    } catch (err) {
      setMessage({ tone: 'danger', text: errorText(err, t) });
    } finally {
      setBusy(null);
    }
  }

  async function download(r: HrRequest) {
    setBusy(r.id);
    try {
      const html = await api.get<string>(`/requests/${r.id}/letter`);
      await shareHtml(html, label(r.type));
    } catch (err) {
      setMessage({ tone: 'danger', text: errorText(err, t) });
    } finally {
      setBusy(null);
    }
  }

  async function cancel(r: HrRequest) {
    try {
      await api.post(`/requests/${r.id}/cancel`);
      await reload();
    } catch (err) {
      setMessage({ tone: 'danger', text: errorText(err, t) });
    }
  }

  return (
    <Screen onRefresh={reload}>
      <Card>
        <Text v="h3">{t('اطلب مستندًا', 'Request a paper')}</Text>
        <Chips<HrRequestType> value={type} onChange={setType} options={(Object.keys(TYPE) as HrRequestType[]).filter((k) => k !== 'experience_certificate').map((k) => [k, label(k)] as [HrRequestType, string])} />
        {type !== 'other' ? (
          <>
            <Chips<'ar' | 'en'> value={language} onChange={setLanguage} options={[['ar', 'عربي'], ['en', 'English']]} />
            <Field label={t('موجّهة لـ (اختياري)', 'Addressed to (optional)')} placeholder={t('مثلًا: بنك مصر', 'e.g. the embassy')} value={addressedTo} onChangeText={setAddressedTo} maxLength={200} />
          </>
        ) : null}
        <Field label={type === 'other' ? t('ماذا تحتاج؟', 'What do you need?') : t('تفاصيل (اختياري)', 'Details (optional)')} value={details} onChangeText={setDetails} multiline maxLength={1000} style={{ minHeight: 70 }} />
        <Button busy={busy === 'new'} onPress={() => void send()} title={t('إرسال الطلب', 'Send request')} />
      </Card>

      {message ? (
        <PopIn>
          <Notice tone={message.tone} text={message.text} />
        </PopIn>
      ) : null}

      <Text v="h3">{t('طلباتي', 'My requests')}</Text>
      {loading ? <Loading /> : null}
      {error ? <Notice tone="danger" text={errorText(error, t)} /> : null}
      {data && !data.length ? <Empty text={t('لم تطلب شيئًا بعد.', 'No requests yet.')} /> : null}
      {data?.map((r, i) => (
        <FadeIn key={r.id} delay={Math.min(i, 8) * 40}>
          <View style={{ backgroundColor: c.card, borderRadius: radius.md, borderWidth: 1, borderColor: c.line, padding: space[3], gap: space[2] }}>
            <Row>
              <View style={{ flex: 1 }}>
                <Text v="strong">{label(r.type)}</Text>
                <Text v="caption" numberOfLines={2}>
                  {[date(r.createdAt), r.addressedTo, r.details].filter(Boolean).join(' · ')}
                </Text>
              </View>
              <Badge
                tone={r.status === 'done' ? 'success' : r.status === 'rejected' ? 'danger' : r.status === 'pending' ? 'warning' : 'plain'}
                label={r.status === 'done' ? t('جاهز', 'Ready') : r.status === 'rejected' ? t('مرفوض', 'Declined') : r.status === 'pending' ? t('بانتظار الرد', 'Waiting') : t('ملغي', 'Cancelled')}
              />
            </Row>
            {r.status === 'rejected' && r.decisionNote ? <Notice tone="danger" text={r.decisionNote} /> : null}
            {r.status === 'done' && r.hasLetter ? <Button kind="secondary" busy={busy === r.id} onPress={() => void download(r)} title={t('تنزيلها PDF', 'Save as PDF')} /> : null}
            {r.status === 'pending' ? (
              <Pressable accessibilityRole="button" onPress={() => void cancel(r)} hitSlop={8}>
                <Text v="label" color="danger">
                  {t('إلغاء الطلب', 'Cancel request')}
                </Text>
              </Pressable>
            ) : null}
          </View>
        </FadeIn>
      ))}
    </Screen>
  );
}
