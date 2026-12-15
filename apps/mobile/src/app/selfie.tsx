import { CameraView, useCameraPermissions } from 'expo-camera';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { Link, router } from 'expo-router';
import { useRef, useState } from 'react';
import { Image, Pressable, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Icon } from '@/components/icon';
import { PopIn } from '@/components/motion';
import { Button, Notice, Text } from '@/components/ui';
import { sendSelfie } from '@/lib/consent';
import { errorText } from '@/lib/errors';
import { useI18n } from '@/lib/i18n';
import { currentPosition, punch, type PunchOutcome } from '@/lib/punch';
import { radius, space, useColors } from '@/lib/theme';

/** Small enough to upload quickly on a weak connection, clear enough to recognise a face. */
async function shrink(uri: string): Promise<string> {
  const ctx = ImageManipulator.manipulate(uri).resize({ width: 640 });
  const img = await ctx.renderAsync();
  const out = await img.saveAsync({ compress: 0.6, format: SaveFormat.JPEG });
  return out.uri;
}

/** GPS check-in with a selfie (after the employee agreed on the consent screen). */
export default function Selfie() {
  const { t, time } = useI18n();
  const c = useColors();
  const [permission, requestPermission] = useCameraPermissions();
  const camera = useRef<CameraView>(null);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ outcome: PunchOutcome; photo: string; photoSent: boolean } | null>(null);

  const close = () => (router.canGoBack() ? router.back() : router.replace('/'));

  async function capture() {
    if (!camera.current || busy) return;
    setBusy(true);
    setError(null);
    try {
      // Location and photo together, so the selfie belongs to this punch.
      const [shot, pos] = await Promise.all([camera.current.takePictureAsync({ quality: 0.7, shutterSound: false }), currentPosition()]);
      if (!shot?.uri) throw new Error('no-photo');
      const photo = await shrink(shot.uri);
      const outcome = await punch('in', { method: 'gps', ...pos });
      let photoSent = false;
      if (outcome.status === 'sent') {
        // The check-in counts even if the photo fails; HR sees it without one.
        photoSent = await sendSelfie(outcome.clientRef, photo).then(() => true, () => false);
      }
      setDone({ outcome, photo, photoSent });
    } catch (err) {
      setError(err instanceof Error && err.message === 'no-photo' ? t('لم تُلتقط الصورة. حاول مرة أخرى.', 'The photo was not taken. Try again.') : errorText(err, t));
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    const offline = done.outcome.status === 'queued';
    const at = done.outcome.status === 'queued' ? done.outcome.at : (done.outcome.result.record.checkIn ?? new Date().toISOString());
    const outside = done.outcome.status === 'sent' && done.outcome.result.record.withinGeofence === false;
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: c.page, padding: space[4], gap: space[4], justifyContent: 'center' }}>
        <PopIn style={{ alignSelf: 'center' }}>
          <View>
            <Image source={{ uri: done.photo }} style={{ width: 120, height: 120, borderRadius: 60 }} accessibilityIgnoresInvertColors />
            <View style={{ position: 'absolute', bottom: 0, end: 0, width: 40, height: 40, borderRadius: 20, backgroundColor: offline ? c.warning : c.success, alignItems: 'center', justifyContent: 'center', borderWidth: 3, borderColor: c.page }}>
              <Icon name={offline ? 'wifiOff' : 'check'} size={20} color="#FFFFFF" weight={2.4} />
            </View>
          </View>
        </PopIn>
        <Text v="h2" center>
          {offline ? t('سُجّلت بصمتك وأنت بدون إنترنت', 'Saved without internet') : t('تم تسجيل حضورك', 'Checked in')}
        </Text>
        <Text v="strong" center>
          {t('حضور', 'In')} {time(at)}
        </Text>
        {offline ? (
          <Notice tone="warning" text={t('ستُرسل البصمة تلقائيًا فور عودة الإنترنت. الصورة لا تُحفظ على الموبايل، لذلك ستصل هذه البصمة بدون سيلفي.', 'The punch will be sent when you are back online. Photos are not stored on the phone, so this one arrives without a selfie.')} />
        ) : !done.photoSent ? (
          <Notice tone="warning" text={t('تم تسجيل الحضور لكن الصورة لم تصل. لا تحتاج إلى فعل شيء.', 'You are checked in, but the photo did not upload. Nothing else to do.')} />
        ) : null}
        {outside ? <Notice tone="warning" text={t('أنت خارج مكان المكتب. سيرى مديرك ذلك.', 'You are outside the office. Your manager will see this.')} /> : null}
        <Button title={t('تم', 'Done')} onPress={close} />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: '#0E1626' }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: space[4] }}>
        <Text v="h3" style={{ color: '#FFFFFF' }}>
          {t('سيلفي الحضور', 'Check-in selfie')}
        </Text>
        <Pressable accessibilityRole="button" accessibilityLabel={t('إغلاق', 'Close')} onPress={close} hitSlop={12}>
          <Icon name="close" color="#FFFFFF" />
        </Pressable>
      </View>

      {!permission ? null : !permission.granted ? (
        <View style={{ flex: 1, padding: space[4], gap: space[4], justifyContent: 'center' }}>
          <Text v="body" center style={{ color: '#E8EEF7' }}>
            {t('نحتاج الكاميرا الأمامية لسيلفي الحضور.', 'We need the front camera for the check-in selfie.')}
          </Text>
          <Button kind="accent" title={t('اسمح بالكاميرا', 'Allow camera')} onPress={requestPermission} disabled={!permission.canAskAgain} />
          <Link href={{ pathname: '/scan', params: { kind: 'in' } }} replace asChild>
            <Pressable accessibilityRole="link">
              <Text v="label" center style={{ color: '#5EEAD4', textDecorationLine: 'underline' }}>
                {t('سجّل بـQR بدلًا من ذلك', 'Use the QR code instead')}
              </Text>
            </Pressable>
          </Link>
        </View>
      ) : (
        <View style={{ flex: 1, padding: space[4], gap: space[4] }}>
          <Text v="caption" center style={{ color: '#9AA8BD' }}>
            {t('اجعل وجهك داخل الدائرة واضغط بالأسفل. يراها مديرك والموارد البشرية فقط، وتُحذف بعد 90 يومًا.', 'Keep your face inside the circle and tap below. Only your manager and HR see it; it is deleted after 90 days.')}
          </Text>
          <View style={{ flex: 1, borderRadius: radius.lg, overflow: 'hidden' }}>
            <CameraView ref={camera} style={{ flex: 1 }} facing="front" mirror onCameraReady={() => setReady(true)} />
            {/* A face guide over the preview. */}
            <View pointerEvents="none" style={{ position: 'absolute', inset: 0, alignItems: 'center', justifyContent: 'center' }}>
              <View style={{ width: '62%', aspectRatio: 0.78, borderRadius: 999, borderWidth: 3, borderColor: '#2DD4BF', borderStyle: 'dashed' }} />
            </View>
          </View>
          {error ? <Notice tone="danger" text={error} /> : null}
          <Button kind="accent" busy={busy} disabled={!ready} onPress={() => void capture()} icon={<Icon name="camera" color={c.brandNavy} />} title={t('صوّر وسجّل حضورك', 'Take photo and check in')} />
        </View>
      )}
    </SafeAreaView>
  );
}
