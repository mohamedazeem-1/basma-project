import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { FadeIn, PopIn } from '@/components/motion';
import { Badge, Button, Card, Chips, Empty, Field, Loading, Notice, Row, Screen, Text, useLoad } from '@/components/ui';
import { api } from '@/lib/api';
import { errorText } from '@/lib/errors';
import { useI18n } from '@/lib/i18n';
import type { Requisition } from '@/lib/models';
import { useSession } from '@/lib/session';
import { radius, space, useColors } from '@/lib/theme';

const STATUS: Record<Requisition['status'], [string, string, 'warning' | 'success' | 'danger' | 'plain']> = {
  pending: ['بانتظار الموافقة', 'Waiting', 'warning'],
  approved: ['تمت الموافقة عليه', 'Approved', 'success'],
  rejected: ['مرفوض', 'Declined', 'danger'],
  cancelled: ['ملغي', 'Cancelled', 'plain'],
};

/** Job requisitions: a manager asks for people for the team; owner and HR approve. */
export default function Requisitions() {
  const { t, lang, date, money } = useI18n();
  const c = useColors();
  const { user, employee, hasRole } = useSession();
  const hr = hasRole('owner', 'hr');
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [headcount, setHeadcount] = useState('1');
  const [reason, setReason] = useState<'new' | 'replacement'>('new');
  const [justification, setJustification] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const { data, loading, error, reload } = useLoad(() => api.get<Requisition[]>('/requisitions'));

  async function send() {
    setMessage(null);
    setBusy('new');
    try {
      await api.post('/requisitions', {
        title: title.trim(),
        headcount: Number(headcount) || 1,
        // A replacement names the person on the web; from the phone it is described in the reason.
        reason: 'new',
        justification: (reason === 'replacement' ? t('بديل موظف: ', 'Replacement: ') : '') + justification.trim(),
        ...(employee?.departmentId ? { departmentId: employee.departmentId } : {}),
      });
      setTitle('');
      setHeadcount('1');
      setJustification('');
      setOpen(false);
      setMessage({ tone: 'success', text: t('وصل الطلب إلى الموارد البشرية.', 'Sent to HR.') });
      await reload();
    } catch (err) {
      setMessage({ tone: 'danger', text: errorText(err, t) });
    } finally {
      setBusy(null);
    }
  }

  async function act(r: Requisition, action: 'approve' | 'cancel') {
    setBusy(`${r.id}:${action}`);
    setMessage(null);
    try {
      await api.post(`/requisitions/${r.id}/${action}`);
      await reload();
    } catch (err) {
      setMessage({ tone: 'danger', text: errorText(err, t) });
    } finally {
      setBusy(null);
    }
  }

  return (
    <Screen onRefresh={reload}>
      {open ? (
        <Card>
          <Text v="h3">{t('طلب احتياج وظيفي', 'Job requisition')}</Text>
          <Field label={t('المسمى الوظيفي', 'Job title')} value={title} onChangeText={setTitle} maxLength={150} />
          <Field label={t('العدد', 'How many')} value={headcount} onChangeText={setHeadcount} keyboardType="number-pad" maxLength={3} />
          <Chips<'new' | 'replacement'> value={reason} onChange={setReason} options={[['new', t('وظيفة جديدة', 'New position')], ['replacement', t('بديل موظف', 'Replacement')]]} />
          <Field
            label={t('لماذا تحتاجه؟', 'Why is it needed?')}
            value={justification}
            onChangeText={setJustification}
            multiline
            maxLength={1900}
            style={{ minHeight: 80 }}
            placeholder={reason === 'replacement' ? t('بديلًا عن من، ومتى سيغادر', 'Who is leaving, and when') : t('ضغط العمل، مشروع جديد…', 'Workload, a new project…')}
          />
          <Text v="caption">{t('يمكنك إضافة الراتب والتفاصيل الأخرى من الموقع.', 'Add the pay range and other details on the web.')}</Text>
          <Button busy={busy === 'new'} disabled={title.trim().length < 2 || justification.trim().length < 10} onPress={() => void send()} title={t('إرسال الطلب', 'Send')} />
        </Card>
      ) : (
        <Button kind="secondary" onPress={() => setOpen(true)} title={t('+ طلب احتياج', '+ New requisition')} />
      )}

      {message ? (
        <PopIn>
          <Notice tone={message.tone} text={message.text} />
        </PopIn>
      ) : null}
      {loading ? <Loading /> : null}
      {error ? <Notice tone="danger" text={errorText(error, t)} /> : null}
      {data && !data.length ? <Empty text={t('لا توجد طلبات.', 'No requisitions yet.')} /> : null}

      {data?.map((r, i) => {
        const s = STATUS[r.status];
        return (
          <FadeIn key={r.id} delay={Math.min(i, 8) * 40}>
            <View style={{ backgroundColor: c.card, borderRadius: radius.md, borderWidth: 1, borderColor: c.line, padding: space[3], gap: space[2] }}>
              <Row>
                <View style={{ flex: 1 }}>
                  <Text v="strong">
                    {r.title} × {r.headcount}
                  </Text>
                  <Text v="caption">{[r.departmentName, r.requestedByName, date(r.createdAt)].filter(Boolean).join(' · ')}</Text>
                </View>
                <Badge tone={s[2]} label={lang === 'ar' ? s[0] : s[1]} />
              </Row>
              <Text v="body">{r.justification}</Text>
              {r.salaryMin !== null || r.salaryMax !== null ? (
                <Text v="caption">
                  {t('الميزانية: ', 'Budget: ')}
                  {r.salaryMin !== null ? money(r.salaryMin) : '…'} – {r.salaryMax !== null ? money(r.salaryMax) : '…'}
                </Text>
              ) : null}
              {r.decisionNote ? <Notice tone={r.status === 'rejected' ? 'danger' : 'accent'} text={r.decisionNote} /> : null}
              {r.jobId ? <Text v="caption">{t('نُشرت الوظيفة', 'The job is posted')}{r.hired ? t(` · اتعيّن ${r.hired}`, ` · ${r.hired} hired`) : ''}</Text> : null}
              {r.status === 'pending' && hr && (r.requestedBy !== user?.id || hasRole('owner')) ? (
                <Button busy={busy === `${r.id}:approve`} disabled={!!busy} onPress={() => void act(r, 'approve')} title={t('وافق', 'Approve')} />
              ) : null}
              {r.status === 'pending' && hr ? <Text v="caption">{t('للرفض اكتب السبب من الموقع.', 'To decline, give the reason on the web.')}</Text> : null}
              {r.status === 'pending' && (r.requestedBy === user?.id || hr) ? (
                <Pressable accessibilityRole="button" onPress={() => void act(r, 'cancel')} hitSlop={8}>
                  <Text v="label" color="danger">
                    {t('إلغاء الطلب', 'Cancel request')}
                  </Text>
                </Pressable>
              ) : null}
            </View>
          </FadeIn>
        );
      })}
    </Screen>
  );
}
