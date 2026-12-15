import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { FadeIn, PopIn } from '@/components/motion';
import { Badge, Button, Card, Empty, Field, Loading, Notice, Row, Screen, Text, useLoad } from '@/components/ui';
import { api } from '@/lib/api';
import { errorText } from '@/lib/errors';
import { useI18n } from '@/lib/i18n';
import type { PerformanceReview } from '@/lib/models';
import { radius, space, useColors } from '@/lib/theme';

const SCALE: Array<[number, string, string]> = [
  [1, 'ضعيف', 'Poor'],
  [2, 'يحتاج تحسين', 'Needs improvement'],
  [3, 'جيد', 'Meets expectations'],
  [4, 'جيد جدًا', 'Very good'],
  [5, 'ممتاز', 'Excellent'],
];

/** My performance reviews: rate myself, then read my manager's review and confirm it. */
export default function ReviewsScreen() {
  const { t, date, lang } = useI18n();
  const c = useColors();
  const list = useLoad(() => api.get<PerformanceReview[]>('/reviews/me'));
  const [openId, setOpenId] = useState<string | null>(null);
  const [scores, setScores] = useState<Record<string, number>>({});
  const [comment, setComment] = useState('');
  const [ack, setAck] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);

  const reviews = list.data ?? [];
  const r = reviews.find((x) => x.id === openId) ?? null;
  const canSelf = !!r && r.status === 'self' && r.cycleStatus === 'open';
  const complete = !!r && r.criteria.every((k) => !!scores[k.key]);

  useEffect(() => {
    setScores({ ...(r?.selfRatings ?? {}) });
    setComment(r?.selfComment ?? '');
    setAck('');
  }, [r?.id, r?.updatedAt]);

  const label = (k: { label: string; labelEn: string | null }) => (lang === 'en' && k.labelEn ? k.labelEn : k.label);
  const scoreText = (s: number | null) => (s == null ? '—' : t(SCALE[Math.min(4, Math.max(0, Math.round(s) - 1))]![1], SCALE[Math.min(4, Math.max(0, Math.round(s) - 1))]![2]));
  const statusOf = (x: PerformanceReview): [string, 'warning' | 'accent' | 'success' | 'plain'] => {
    switch (x.status) {
      case 'self': return x.cycleStatus === 'open' ? [t('قيّم نفسك', 'Rate yourself'), 'warning'] : [t('أُغلقت الدورة', 'Closed'), 'plain'];
      case 'manager': return [t('عند مديرك', 'With your manager'), 'accent'];
      case 'hr': return [t('قيد المراجعة', 'Being finalised'), 'accent'];
      case 'shared': return [t('جاهز، اقرأه', 'Ready to read'), 'success'];
      default: return [t('اطّلعت عليه', 'Acknowledged'), 'plain'];
    }
  };

  async function run(key: string, fn: () => Promise<string>) {
    setBusy(key);
    setMessage(null);
    try {
      const text = await fn();
      await list.reload();
      setMessage({ tone: 'success', text });
    } catch (err) {
      setMessage({ tone: 'danger', text: errorText(err, t) });
    } finally {
      setBusy(null);
    }
  }

  const saveSelf = (submit: boolean) =>
    run(submit ? 'send' : 'draft', async () => {
      await api.put(`/reviews/${r!.id}/self`, { ratings: scores, comment: comment.trim(), submit });
      return submit ? t('تم إرسال تقييمك إلى مديرك.', 'Sent to your manager.') : t('تم حفظ المسودة.', 'Draft saved.');
    });

  const acknowledge = () =>
    run('ack', async () => {
      await api.post(`/reviews/${r!.id}/acknowledge`, { comment: ack.trim() });
      return t('شكرًا، علم مديرك أنك اطّلعت عليه.', 'Thanks; your manager knows you read it.');
    });

  if (!r) {
    return (
      <Screen onRefresh={list.reload}>
        {list.loading && !list.data ? <Loading /> : null}
        {list.error ? <Notice tone="danger" text={errorText(list.error, t)} /> : null}
        {list.data && !reviews.length ? <Empty text={t('لا توجد تقييمات لك حتى الآن.', 'No reviews for you yet.')} /> : null}
        {reviews.map((x, i) => {
          const [s, tone] = statusOf(x);
          return (
            <FadeIn key={x.id} delay={Math.min(i, 8) * 40}>
              <Pressable onPress={() => { setMessage(null); setOpenId(x.id); }} accessibilityRole="button">
                <Card>
                  <Row>
                    <Text v="strong" style={{ flex: 1 }}>{x.cycleName}</Text>
                    <Badge tone={tone} label={s} />
                  </Row>
                  <Text v="caption">{date(x.periodStart)} – {date(x.periodEnd)} · {t('آخر موعد', 'due')} {date(x.dueDate)}</Text>
                  {x.overall != null ? <Text v="h3">{x.overall} / 5 · {scoreText(x.overall)}</Text> : null}
                </Card>
              </Pressable>
            </FadeIn>
          );
        })}
      </Screen>
    );
  }

  const [s, tone] = statusOf(r);
  return (
    <Screen onRefresh={list.reload}>
      <Button kind="secondary" title={t('← كل التقييمات', '← All reviews')} onPress={() => setOpenId(null)} />
      <Card>
        <Row>
          <Text v="h3" style={{ flex: 1 }}>{r.cycleName}</Text>
          <Badge tone={tone} label={s} />
        </Row>
        <Text v="caption">{date(r.periodStart)} – {date(r.periodEnd)}{r.reviewerName ? ` · ${t('المقيّم:', 'Reviewer:')} ${r.reviewerName}` : ''}</Text>
        {r.overall != null ? <Text v="h2">{r.overall} / 5 · {scoreText(r.overall)}</Text> : null}
      </Card>
      {message ? (
        <PopIn>
          <Notice tone={message.tone} text={message.text} />
        </PopIn>
      ) : null}
      {r.status === 'manager' || r.status === 'hr' ? (
        <Notice text={t('تم إرسال تقييمك لنفسك. سترى تقييم مديرك عندما تشاركه الموارد البشرية.', 'Your self review was sent. You will see your manager’s review once HR shares it.')} />
      ) : null}

      {r.criteria.map((k) => (
        <Card key={k.key}>
          <Text v="strong">{label(k)} · {k.weight}%</Text>
          {k.description ? <Text v="caption">{k.description}</Text> : null}
          {r.selfReview ? (
            canSelf ? (
              <Row style={{ flexWrap: 'wrap' }}>
                {SCALE.map(([n, ar, en]) => {
                  const on = scores[k.key] === n;
                  return (
                    <Pressable
                      key={n}
                      onPress={() => setScores((m) => ({ ...m, [k.key]: n }))}
                      accessibilityRole="radio"
                      accessibilityState={{ selected: on }}
                      accessibilityLabel={`${n} ${t(ar, en)}`}
                      style={{ width: 46, height: 46, borderRadius: radius.md, borderWidth: 1, borderColor: on ? c.accent : c.line, backgroundColor: on ? c.accent : c.card, alignItems: 'center', justifyContent: 'center' }}
                    >
                      <Text v="strong" style={{ color: on ? '#fff' : c.ink }}>{n}</Text>
                    </Pressable>
                  );
                })}
              </Row>
            ) : (
              <Text v="body">{t('تقييمك لنفسك:', 'Your rating:')} {r.selfRatings[k.key] ?? '—'}</Text>
            )
          ) : null}
          {r.ratings ? (
            <View style={{ gap: space[1] }}>
              <Text v="body">{t('تقييم المدير:', "Manager's rating:")} <Text v="strong">{r.ratings[k.key]?.score ?? '—'}</Text></Text>
              {r.ratings[k.key]?.note ? <Text v="caption">“{r.ratings[k.key]!.note}”</Text> : null}
            </View>
          ) : null}
        </Card>
      ))}

      {canSelf ? (
        <Card>
          <Field label={t('كلمة منك (اختياري)', 'Your comment (optional)')} value={comment} onChangeText={setComment} multiline maxLength={3000} style={{ minHeight: 90 }} />
          <Button busy={busy === 'send'} disabled={!complete || !!busy} onPress={() => void saveSelf(true)} title={t('إرسال تقييمي', 'Send my review')} />
          <Button kind="secondary" busy={busy === 'draft'} disabled={!!busy} onPress={() => void saveSelf(false)} title={t('حفظ المسودة', 'Save draft')} />
          {!complete ? <Text v="caption">{t('قيّم كل المعايير لتتمكن من الإرسال.', 'Rate every criterion to send.')}</Text> : null}
        </Card>
      ) : r.selfComment ? (
        <Card>
          <Text v="strong">{t('كلمتك', 'Your comment')}</Text>
          <Text v="body">{r.selfComment}</Text>
        </Card>
      ) : null}

      {r.strengths || r.improvements || r.goals || r.managerComment ? (
        <Card>
          <Text v="strong">{t('رأي مديرك', "Your manager's assessment")}</Text>
          {r.strengths ? <Text v="body">{t('نقاط القوة: ', 'Strengths: ')}{r.strengths}</Text> : null}
          {r.improvements ? <Text v="body">{t('يحتاج إلى تحسين في: ', 'To improve: ')}{r.improvements}</Text> : null}
          {r.goals ? <Text v="body">{t('أهداف الفترة القادمة: ', 'Goals: ')}{r.goals}</Text> : null}
          {r.managerComment ? <Text v="body">{r.managerComment}</Text> : null}
        </Card>
      ) : null}

      {r.status === 'shared' ? (
        <Card>
          <Field label={t('تعليق (اختياري)', 'Comment (optional)')} value={ack} onChangeText={setAck} multiline maxLength={3000} style={{ minHeight: 80 }} />
          <Button busy={busy === 'ack'} disabled={!!busy} onPress={() => void acknowledge()} title={t('اطّلعت عليه', 'I have read it')} />
          <Text v="caption">{t('هذا يعني أنك قرأته، وليس بالضرورة أنك موافق.', 'This confirms you read it, not that you agree.')}</Text>
        </Card>
      ) : null}
      {r.acknowledgedAt ? (
        <Card>
          <Text v="caption">{t('اطّلعت عليه', 'Read on')} {date(r.acknowledgedAt)}</Text>
          {r.employeeComment ? <Text v="body">{r.employeeComment}</Text> : null}
        </Card>
      ) : null}
    </Screen>
  );
}
