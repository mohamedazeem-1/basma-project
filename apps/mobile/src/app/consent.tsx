import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Icon, type IconName } from '@/components/icon';
import { FadeIn } from '@/components/motion';
import { Button, Card, Notice, Row, Text, useLoad } from '@/components/ui';
import { loadConsent, saveConsent } from '@/lib/consent';
import { errorText } from '@/lib/errors';
import { useI18n } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { radius, space, useColors } from '@/lib/theme';

/**
 * Screen 04-mobile-employee/03-consent. Shown before the first GPS check-in, and from
 * "My account" to change the answer. `next=checkin` carries on to the check-in after.
 */
export default function Consent() {
  const { next } = useLocalSearchParams<{ next?: string }>();
  const { company } = useSession();
  const { t, date } = useI18n();
  const c = useColors();
  const [busy, setBusy] = useState<'yes' | 'no' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { data: current } = useLoad(loadConsent);

  async function answer(granted: boolean) {
    setBusy(granted ? 'yes' : 'no');
    setError(null);
    try {
      await saveConsent(granted);
      if (next === 'checkin') router.replace(granted ? '/selfie' : { pathname: '/scan', params: { kind: 'in' } });
      else if (router.canGoBack()) router.back();
      else router.replace('/');
    } catch (err) {
      setError(errorText(err, t));
    } finally {
      setBusy(null);
    }
  }

  const points: Array<{ icon: IconName; title: string; body: string }> = [
    {
      icon: 'pin',
      title: t('موقعك لحظة البصمة بس', 'Your location only when you punch'),
      body: t('مش بنتابع مكانك طول اليوم. بنشوف الموقع مرة وقت ما تدوس «سجّل حضورك».', 'We do not track you during the day. We read your location once, when you tap “Check in”.'),
    },
    {
      icon: 'camera',
      title: t('سيلفي مع البصمة', 'A selfie with each check-in'),
      body: t('بيشوفها مديرك والموارد البشرية بس، وبتتمسح لوحدها بعد 90 يوم.', 'Only your manager and HR can see it, and it is deleted automatically after 90 days.'),
    },
    {
      icon: 'shield',
      title: t('بياناتك من حقك', 'Your data is yours'),
      body: t('تقدر تطلب نسخة من بياناتك أو تصحيحها، وتغيّر ردّك هنا من «حسابي» في أي وقت.', 'You can ask for a copy of your data or a correction, and change this answer from “My account” at any time.'),
    },
  ];

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.page }}>
      <ScrollView contentContainerStyle={{ flexGrow: 1, padding: space[4], gap: space[4] }}>
        <Row style={{ justifyContent: 'flex-end' }}>
          <Pressable accessibilityRole="button" accessibilityLabel={t('إغلاق', 'Close')} onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} hitSlop={12}>
            <Icon name="close" color={c.muted} />
          </Pressable>
        </Row>
        <FadeIn>
          <View style={{ gap: space[2] }}>
            <Text v="h1">{t('موافقة الموقع والسيلفي قبل أول بصمة', 'Location and selfie consent')}</Text>
            <Text v="body" style={{ color: c.muted }}>
              {t(
                `${company?.name ?? 'شركتك'} بتستخدم بصمة عشان تسجّل حضورك. محتاجين موافقتك على الحاجات دي:`,
                `${company?.name ?? 'Your company'} uses Basma to record attendance. We need your consent to the following:`,
              )}
            </Text>
          </View>
        </FadeIn>

        {points.map((p, i) => (
          <FadeIn key={p.icon} delay={80 + i * 70}>
            <Card>
              <Row style={{ alignItems: 'flex-start', gap: space[3] }}>
                <View style={{ width: 40, height: 40, borderRadius: radius.md, backgroundColor: c.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
                  <Icon name={p.icon} color={c.accent} />
                </View>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text v="strong">{p.title}</Text>
                  <Text v="caption">{p.body}</Text>
                </View>
              </Row>
            </Card>
          </FadeIn>
        ))}

        {current ? (
          <Notice
            tone={current.granted ? 'success' : 'warning'}
            text={
              current.granted
                ? t(`وافقت يوم ${date(current.decidedAt)}.`, `You agreed on ${date(current.decidedAt)}.`)
                : t(`رفضت يوم ${date(current.decidedAt)}، فبتبصم بـQR بس.`, `You declined on ${date(current.decidedAt)}, so you check in by QR only.`)
            }
          />
        ) : null}
        {error ? <Notice tone="danger" text={error} /> : null}

        <View style={{ flex: 1 }} />
        <View style={{ gap: space[2] }}>
          <Button kind="primary" title={t('موافق', 'I agree')} busy={busy === 'yes'} disabled={!!busy} onPress={() => void answer(true)} />
          <Button kind="secondary" title={t('مش موافق على السيلفي · ابصم بـQR بس', 'No selfie · check in by QR only')} busy={busy === 'no'} disabled={!!busy} onPress={() => void answer(false)} />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
