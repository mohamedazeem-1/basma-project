import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { FadeIn, PopIn } from '@/components/motion';
import { Badge, Button, Card, Chips, Empty, Field, Loading, Notice, Row, Screen, Text, useLoad } from '@/components/ui';
import { api } from '@/lib/api';
import { errorText } from '@/lib/errors';
import { useI18n } from '@/lib/i18n';
import type { DailyReport, MyReports, TeamReportsDay } from '@/lib/models';
import { useSession } from '@/lib/session';
import { radius, space, useColors } from '@/lib/theme';

function shift(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** The daily report: what I did today. Managers also read their team's. */
export default function DailyReportScreen() {
  const { t, date } = useI18n();
  const c = useColors();
  const { employee, hasRole } = useSession();
  const lead = hasRole('owner', 'hr', 'manager');
  const [view, setView] = useState<'mine' | 'team'>(employee ? 'mine' : 'team');
  const [day, setDay] = useState<string | null>(null);
  const [summary, setSummary] = useState('');
  const [blockers, setBlockers] = useState('');
  const [tomorrow, setTomorrow] = useState('');
  const [hours, setHours] = useState('');
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);

  const mine = useLoad(() => (employee ? api.get<MyReports>('/reports/me') : Promise.resolve(null)));
  const team = useLoad(() => (lead ? api.get<TeamReportsDay>('/reports/team') : Promise.resolve(null)));
  const m = mine.data;
  const current = m && day ? (m.reports.find((r) => r.date === day) ?? null) : null;
  const locked = !!current?.reviewedAt;

  useEffect(() => {
    if (m && !day) setDay(m.today);
  }, [m, day]);

  // Fill the form with what is already written for the chosen day.
  useEffect(() => {
    setSummary(current?.summary ?? '');
    setBlockers(current?.blockers ?? '');
    setTomorrow(current?.tomorrow ?? '');
    setHours(current?.hours != null ? String(current.hours) : '');
    setAnswers(Object.fromEntries((current?.answers ?? []).map((a) => [`${a.roleId}.${a.key}`, String(a.value)])));
  }, [current?.id, current?.updatedAt, day]);

  async function save() {
    if (!day) return;
    setBusy('save');
    setMessage(null);
    try {
      const filled = Object.fromEntries(Object.entries(answers).filter(([, v]) => v.trim() !== ''));
      await api.put(`/reports/me/${day}`, {
        summary: summary.trim(),
        answers: filled,
        ...(blockers.trim() ? { blockers: blockers.trim() } : {}),
        ...(tomorrow.trim() ? { tomorrow: tomorrow.trim() } : {}),
        ...(hours.trim() ? { hours: Number(hours) } : {}),
      });
      setMessage({ tone: 'success', text: t('تم إرسال التقرير.', 'Report sent.') });
      await mine.reload();
    } catch (err) {
      setMessage({ tone: 'danger', text: errorText(err, t) });
    } finally {
      setBusy(null);
    }
  }

  async function review(r: DailyReport) {
    setBusy(r.id);
    setMessage(null);
    try {
      await api.post(`/reports/${r.id}/review`);
      await team.reload();
    } catch (err) {
      setMessage({ tone: 'danger', text: errorText(err, t) });
    } finally {
      setBusy(null);
    }
  }

  const days = m ? [0, 1, 2, 3].map((n) => shift(m.today, -n)) : [];

  return (
    <Screen onRefresh={async () => { await Promise.all([mine.reload(), team.reload()]); }}>
      {employee && lead ? (
        <Chips<'mine' | 'team'> value={view} onChange={setView} options={[['mine', t('تقريري', 'My report')], ['team', t('تقارير فريقي', 'My team')]]} />
      ) : null}
      {message ? (
        <PopIn>
          <Notice tone={message.tone} text={message.text} />
        </PopIn>
      ) : null}

      {view === 'mine' ? (
        <>
          {mine.loading && !m ? <Loading /> : null}
          {mine.error ? <Notice tone="danger" text={errorText(mine.error, t)} /> : null}
          {m && day ? (
            <>
              <Chips<string>
                value={day}
                onChange={(d) => { setMessage(null); setDay(d); }}
                options={days.map((d, i) => [d, i === 0 ? t('اليوم', 'Today') : i === 1 ? t('أمس', 'Yesterday') : date(d)] as [string, string])}
              />
              <Card>
                {current?.reviewedAt ? (
                  <Notice tone="success" text={t(`مديرك قرأه${current.reviewNote ? `: «${current.reviewNote}»` : ''}`, `Reviewed${current.reviewNote ? `: “${current.reviewNote}”` : ''}`)} />
                ) : null}
                <Field label={t('ماذا أنجزت؟ *', 'What did you do? *')} value={summary} onChangeText={setSummary} multiline maxLength={5000} style={{ minHeight: 100 }} editable={!locked} />
                {m.template.map((f) => (
                  <Field
                    key={f.id}
                    label={`${f.label}${f.required ? ' *' : ''} · ${f.roleName}`}
                    value={answers[f.id] ?? ''}
                    onChangeText={(v) => setAnswers((a) => ({ ...a, [f.id]: v }))}
                    keyboardType={f.type === 'number' ? 'decimal-pad' : f.type === 'link' ? 'url' : 'default'}
                    autoCapitalize="none"
                    editable={!locked}
                  />
                ))}
                <Field label={t('هل يوجد ما يعيقك؟', 'Anything blocking you?')} value={blockers} onChangeText={setBlockers} multiline maxLength={2000} editable={!locked} />
                <Field label={t('ماذا ستفعل غدًا؟', 'What is next?')} value={tomorrow} onChangeText={setTomorrow} multiline maxLength={2000} editable={!locked} />
                <Field label={t('عدد الساعات', 'Hours')} value={hours} onChangeText={setHours} keyboardType="decimal-pad" maxLength={4} editable={!locked} />
                {!locked ? (
                  <Button busy={busy === 'save'} disabled={summary.trim().length < 3} onPress={() => void save()} title={current ? t('حدّث التقرير', 'Update report') : t('إرسال التقرير', 'Send report')} />
                ) : null}
              </Card>
              <Text v="h3">{t('تقاريري السابقة', 'Past reports')}</Text>
              {m.reports.length ? null : <Empty text={t('لم تكتب تقارير بعد.', 'No reports yet.')} />}
              {m.reports.map((r, i) => (
                <FadeIn key={r.id} delay={Math.min(i, 8) * 40}>
                  <ReportCard r={r} own />
                </FadeIn>
              ))}
            </>
          ) : null}
        </>
      ) : (
        <>
          {team.loading && !team.data ? <Loading /> : null}
          {team.error ? <Notice tone="danger" text={errorText(team.error, t)} /> : null}
          {team.data ? (
            <>
              <Text v="caption">{t(`${team.data.reports.length} كتبوا · ${team.data.missing.length} لم يكتبوا بعد`, `${team.data.reports.length} written · ${team.data.missing.length} not yet`)}</Text>
              {team.data.reports.map((r) => (
                <View key={r.id} style={{ gap: space[1] }}>
                  <ReportCard r={r} />
                  {!r.reviewedAt ? <Button kind="secondary" busy={busy === r.id} disabled={!!busy} onPress={() => void review(r)} title={t('قرأته', 'Mark as read')} /> : null}
                </View>
              ))}
              {team.data.missing.length ? (
                <Card>
                  <Text v="strong">{t('لم يكتبوا بعد', 'Not written yet')}</Text>
                  {team.data.missing.map((x) => (
                    <Row key={x.employeeId}>
                      <Text v="body" style={{ flex: 1 }}>{x.fullName}</Text>
                      {x.onLeave ? <Badge tone="plain" label={t('إجازة', 'On leave')} /> : null}
                    </Row>
                  ))}
                </Card>
              ) : null}
            </>
          ) : null}
        </>
      )}
    </Screen>
  );

  function ReportCard({ r, own }: { r: DailyReport; own?: boolean }) {
    return (
      <View style={{ backgroundColor: c.card, borderRadius: radius.md, borderWidth: 1, borderColor: c.line, padding: space[3], gap: space[1] }}>
        <Row>
          <Text v="strong" style={{ flex: 1 }}>{own ? date(r.date) : r.employeeName}</Text>
          <Badge tone={r.reviewedAt ? 'success' : 'warning'} label={r.reviewedAt ? t('مقروء', 'Reviewed') : t('ليس بعد', 'Not read')} />
        </Row>
        <Text v="body">{r.summary}</Text>
        {r.answers.map((a) => (
          <Text v="caption" key={`${a.roleId}.${a.key}`}>
            {a.label}: {String(a.value)}
          </Text>
        ))}
        {r.blockers ? <Text v="caption" color="warning">{t(`ما يعيقه: ${r.blockers}`, `Blocked by: ${r.blockers}`)}</Text> : null}
        {r.reviewNote ? <Text v="caption">💬 {r.reviewNote}</Text> : null}
      </View>
    );
  }
}
