import { useState } from 'react';
import { PopIn } from '@/components/motion';
import { Button, Card, Field, Notice, Screen, Text } from '@/components/ui';
import { api } from '@/lib/api';
import { errorText } from '@/lib/errors';
import { useI18n } from '@/lib/i18n';
import { useSession } from '@/lib/session';

type Msg = { tone: 'success' | 'danger'; text: string } | null;

/** Password and other devices. Two-step sign-in is set up on the web. */
export default function SecurityScreen() {
  const { t } = useI18n();
  const { user, adopt } = useSession();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [pwMsg, setPwMsg] = useState<Msg>(null);
  const [outMsg, setOutMsg] = useState<Msg>(null);

  async function changePassword() {
    if (next.length < 10) return setPwMsg({ tone: 'danger', text: t('كلمة السر لازم تكون 10 حروف على الأقل.', 'The password needs at least 10 characters.') });
    if (next !== confirm) return setPwMsg({ tone: 'danger', text: t('كلمتين السر مش زي بعض.', 'The two passwords do not match.') });
    setBusy('pw');
    setPwMsg(null);
    try {
      const r = await api.post<{ accessToken: string }>('/auth/change-password', { currentPassword: current, newPassword: next });
      await adopt(r.accessToken);
      setCurrent('');
      setNext('');
      setConfirm('');
      setPwMsg({ tone: 'success', text: t('كلمة السر اتغيرت، وكل الأجهزة التانية خرجت.', 'Password changed; other devices are signed out.') });
    } catch (err) {
      setPwMsg({ tone: 'danger', text: errorText(err, t) });
    } finally {
      setBusy(null);
    }
  }

  async function signOutOthers() {
    setBusy('out');
    setOutMsg(null);
    try {
      const r = await api.post<{ accessToken: string }>('/auth/sign-out-others');
      await adopt(r.accessToken);
      setOutMsg({ tone: 'success', text: t('خرّجنا كل الأجهزة التانية.', 'Every other device is signed out.') });
    } catch (err) {
      setOutMsg({ tone: 'danger', text: errorText(err, t) });
    } finally {
      setBusy(null);
    }
  }

  return (
    <Screen>
      <Card>
        <Text v="h3">{t('غيّر كلمة السر', 'Change password')}</Text>
        <Text v="caption">{user?.email}</Text>
        <Field label={t('كلمة السر الحالية', 'Current password')} value={current} onChangeText={setCurrent} secureTextEntry autoComplete="password" textContentType="password" />
        <Field label={t('كلمة السر الجديدة', 'New password')} hint={t('10 حروف على الأقل', 'At least 10 characters')} value={next} onChangeText={setNext} secureTextEntry autoComplete="new-password" textContentType="newPassword" />
        <Field label={t('اكتبها تاني', 'Type it again')} value={confirm} onChangeText={setConfirm} secureTextEntry autoComplete="new-password" textContentType="newPassword" />
        {pwMsg ? (
          <PopIn>
            <Notice tone={pwMsg.tone} text={pwMsg.text} />
          </PopIn>
        ) : null}
        <Button title={t('احفظ كلمة السر', 'Save password')} busy={busy === 'pw'} disabled={!!busy || !current || !next} onPress={() => void changePassword()} />
        <Text v="caption">{t('هتفضل داخل هنا، وأي جهاز تاني هيخرج.', 'You stay signed in here; other devices are signed out.')}</Text>
      </Card>

      <Card>
        <Text v="h3">{t('الأجهزة التانية', 'Other devices')}</Text>
        <Text v="body">{t('لو دخلت من جهاز مش بتاعك، اخرج من كل الأجهزة التانية. هتفضل داخل هنا بس.', 'Signed in on a device that is not yours? Sign out everywhere else; you stay signed in here.')}</Text>
        {outMsg ? (
          <PopIn>
            <Notice tone={outMsg.tone} text={outMsg.text} />
          </PopIn>
        ) : null}
        <Button kind="secondary" title={t('اخرج من كل الأجهزة التانية', 'Sign out of other devices')} busy={busy === 'out'} disabled={!!busy} onPress={() => void signOutOthers()} />
      </Card>

      <Card>
        <Text v="h3">{t('التحقق بخطوتين', 'Two-step sign-in')}</Text>
        <Text v="body">
          {user?.twoFactorEnabled
            ? t('شغّال على حسابك. بتتحكم فيه من موقع بصمة: حسابي والأمان.', 'On for your account. Manage it on the Basma website: Account and security.')
            : t('تقدر تفعّله من موقع بصمة: اضغط على اسمك تحت القائمة، وبعدين حسابي والأمان.', 'Turn it on from the Basma website: select your name under the menu, then Account and security.')}
        </Text>
      </Card>
    </Screen>
  );
}
