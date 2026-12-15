import { CameraView, useCameraPermissions } from 'expo-camera';
import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Icon } from '@/components/icon';
import { Button, Notice, Text } from '@/components/ui';
import { errorText } from '@/lib/errors';
import { useI18n } from '@/lib/i18n';
import { punch, readQrPayload, type PunchOutcome } from '@/lib/punch';
import { radius, space, useColors } from '@/lib/theme';

/** Screen 04-mobile-employee/04-checkin-qr: scan the rotating code on the office screen. */
export default function Scan() {
  const { kind: kindParam } = useLocalSearchParams<{ kind?: string }>();
  const kind = kindParam === 'out' ? 'out' : 'in';
  const { t, time } = useI18n();
  const c = useColors();
  const [permission, requestPermission] = useCameraPermissions();
  const [outcome, setOutcome] = useState<PunchOutcome | null>(null);
  const [error, setError] = useState<string | null>(null);
  const handling = useRef(false);

  async function onScanned(data: string) {
    if (handling.current || outcome) return;
    const token = readQrPayload(data);
    if (!token) {
      setError(t('هذا ليس كود الحضور الخاص ببصمة.', 'This is not a Basma attendance code.'));
      return;
    }
    handling.current = true;
    setError(null);
    try {
      setOutcome(await punch(kind, { method: 'qr', qrToken: token }));
    } catch (err) {
      setError(errorText(err, t));
      // Let the person scan again after the next code appears.
      setTimeout(() => (handling.current = false), 1500);
      return;
    }
  }

  const close = () => (router.canGoBack() ? router.back() : router.replace('/'));

  if (outcome) {
    const offline = outcome.status === 'queued';
    const at = offline ? outcome.at : (kind === 'in' ? outcome.result.record.checkIn : outcome.result.record.checkOut) ?? new Date().toISOString();
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: c.page, padding: space[4], gap: space[4], justifyContent: 'center' }}>
        <View style={{ alignSelf: 'center', width: 72, height: 72, borderRadius: 36, backgroundColor: offline ? c.warningSoft : c.successSoft, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name={offline ? 'wifiOff' : 'check'} size={36} color={offline ? c.warning : c.success} weight={2.2} />
        </View>
        <Text v="h2" center>
          {offline ? t('سُجّلت بصمتك وأنت بدون إنترنت', 'Saved without internet') : kind === 'in' ? t('تم تسجيل حضورك', 'Checked in') : t('تم تسجيل انصرافك', 'Checked out')}
        </Text>
        <Text v="strong" center>
          {kind === 'in' ? t('حضور', 'In') : t('انصراف', 'Out')} {time(at)}
        </Text>
        {offline ? (
          <Text v="caption" center>
            {t('البصمة محفوظة على موبايلك بوقتها الحقيقي، وستُرسل تلقائيًا فور عودة الإنترنت. لا تحتاج إلى فعل شيء.', 'The punch is saved on your phone with its real time and will be sent when you are back online. Nothing else to do.')}
          </Text>
        ) : null}
        <Button title={t('تم', 'Done')} onPress={close} />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: '#0E1626' }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: space[4] }}>
        <Text v="h3" style={{ color: '#FFFFFF' }}>
          {t('البصمة بـQR', 'QR check-in')}
        </Text>
        <Pressable accessibilityRole="button" accessibilityLabel={t('إغلاق', 'Close')} onPress={close} hitSlop={12}>
          <Icon name="close" color="#FFFFFF" />
        </Pressable>
      </View>

      {!permission ? null : !permission.granted ? (
        <View style={{ flex: 1, padding: space[4], gap: space[4], justifyContent: 'center' }}>
          <Text v="body" center style={{ color: '#E8EEF7' }}>
            {t('نحتاج الكاميرا لمسح كود الفرع. لا نلتقط أو نحفظ أي صور.', 'We need the camera to scan the office code. Nothing is recorded or saved.')}
          </Text>
          <Button kind="accent" title={t('اسمح بالكاميرا', 'Allow camera')} onPress={requestPermission} disabled={!permission.canAskAgain} />
          {!permission.canAskAgain ? (
            <Text v="caption" center style={{ color: '#9AA8BD' }}>
              {t('افتح إعدادات الموبايل واسمح لبصمة باستخدام الكاميرا.', 'Open your phone settings and allow camera access for Basma.')}
            </Text>
          ) : null}
        </View>
      ) : (
        <View style={{ flex: 1, padding: space[4], gap: space[4] }}>
          <Text v="h2" center style={{ color: '#FFFFFF' }}>
            {t('امسح كود الفرع', 'Scan the office code')}
          </Text>
          <Text v="caption" center style={{ color: '#9AA8BD' }}>
            {t('وجّه الكاميرا إلى الشاشة بجوار باب الفرع. يتغيّر الكود كل 30 ثانية حتى لا يصوّره أحد ويسجّل من بيته.', 'Point the camera at the screen by the office door. The code changes every 30 seconds so nobody can check in from home.')}
          </Text>
          <View style={{ flex: 1, borderRadius: radius.lg, overflow: 'hidden', borderWidth: 2, borderColor: '#2DD4BF' }}>
            <CameraView style={{ flex: 1 }} facing="back" barcodeScannerSettings={{ barcodeTypes: ['qr'] }} onBarcodeScanned={(r) => void onScanned(r.data)} />
          </View>
          {error ? <Notice tone="danger" text={error} /> : null}
        </View>
      )}
    </SafeAreaView>
  );
}
