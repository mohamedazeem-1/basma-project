import { useState } from 'react';
import { View } from 'react-native';
import { FadeIn, PopIn } from '@/components/motion';
import { Badge, Button, Empty, Loading, Notice, Row, Screen, Text, useLoad } from '@/components/ui';
import { api } from '@/lib/api';
import { errorText } from '@/lib/errors';
import { useI18n } from '@/lib/i18n';
import type { AssetHolding } from '@/lib/models';
import { radius, space, useColors } from '@/lib/theme';

const CATEGORY: Record<AssetHolding['category'], [string, string]> = {
  laptop: ['لابتوب', 'Laptop'],
  phone: ['موبايل', 'Phone'],
  car: ['سيارة', 'Car'],
  keys: ['مفاتيح', 'Keys'],
  sim: ['شريحة اتصال', 'SIM card'],
  tools: ['أدوات', 'Tools'],
  other: ['أخرى', 'Other'],
};

/** What the company handed to the employee; confirming receipt is their electronic signature on the hand-over. */
export default function MyAssets() {
  const { t, lang, date } = useI18n();
  const c = useColors();
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const { data, loading, error, reload } = useLoad(() => api.get<AssetHolding[]>('/assets/me'));

  async function acknowledge(h: AssetHolding) {
    setBusy(h.assignmentId);
    setMessage(null);
    try {
      await api.post(`/assets/assignments/${h.assignmentId}/acknowledge`);
      setMessage({ tone: 'success', text: t('تم تسجيل استلامك لها.', 'Receipt confirmed.') });
      await reload();
    } catch (err) {
      setMessage({ tone: 'danger', text: errorText(err, t) });
    } finally {
      setBusy(null);
    }
  }

  const held = data?.filter((h) => !h.returnedOn) ?? [];
  const returned = data?.filter((h) => h.returnedOn) ?? [];

  return (
    <Screen onRefresh={reload}>
      {message ? (
        <PopIn>
          <Notice tone={message.tone} text={message.text} />
        </PopIn>
      ) : null}
      {loading ? <Loading /> : null}
      {error ? <Notice tone="danger" text={errorText(error, t)} /> : null}
      {data && !held.length ? <Empty text={t('لا توجد عهدة معك حاليًا.', 'You are not holding any company assets.')} /> : null}

      {held.map((h, i) => (
        <FadeIn key={h.assignmentId} delay={Math.min(i, 8) * 40}>
          <View style={{ backgroundColor: c.card, borderRadius: radius.md, borderWidth: 1, borderColor: c.line, padding: space[3], gap: space[2] }}>
            <Row>
              <View style={{ flex: 1 }}>
                <Text v="strong">{h.assetName}</Text>
                <Text v="caption">
                  {[lang === 'ar' ? CATEGORY[h.category][0] : CATEGORY[h.category][1], h.serial, t(`من ${date(h.assignedOn)}`, `since ${date(h.assignedOn)}`)].filter(Boolean).join(' · ')}
                </Text>
                {h.conditionOut ? <Text v="caption">{t('الحالة وقت التسليم: ', 'Condition at hand-over: ') + h.conditionOut}</Text> : null}
              </View>
              {h.acknowledgedAt ? <Badge tone="success" label={t('أكّدت الاستلام', 'Confirmed')} /> : <Badge tone="warning" label={t('بانتظار تأكيدك', 'Please confirm')} />}
            </Row>
            {!h.acknowledgedAt ? (
              <>
                <Text v="caption">
                  {t(
                    'بالتأكيد تُقر بأنك استلمت هذه العهدة بالحالة المكتوبة، وستحافظ عليها وتعيدها عندما تطلبها الشركة أو عند ترك العمل.',
                    'By confirming, you acknowledge receiving this item in the stated condition, and agree to look after it and return it when asked or when you leave.',
                  )}
                </Text>
                <Button busy={busy === h.assignmentId} onPress={() => void acknowledge(h)} title={t('أؤكد أنني استلمتها', 'I confirm I received it')} />
              </>
            ) : null}
          </View>
        </FadeIn>
      ))}

      {returned.length ? <Text v="h3">{t('أُعيدت من قبل', 'Returned')}</Text> : null}
      {returned.map((h) => (
        <Row key={h.assignmentId} style={{ paddingVertical: space[2] }}>
          <View style={{ flex: 1 }}>
            <Text v="body">{h.assetName}</Text>
            <Text v="caption">{t(`${date(h.assignedOn)} ← ${date(h.returnedOn!)}`, `${date(h.assignedOn)} → ${date(h.returnedOn!)}`)}</Text>
          </View>
        </Row>
      ))}
    </Screen>
  );
}
