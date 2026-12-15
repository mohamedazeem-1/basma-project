import { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, View } from 'react-native';
import { Icon, Logo } from '@/components/icon';
import { FadeIn } from '@/components/motion';
import { Button, Field, Notice, Row, Screen, Text } from '@/components/ui';
import { api } from '@/lib/api';
import { errorText } from '@/lib/errors';
import { openLegal } from '@/lib/legal';
import { useI18n } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { prefs } from '@/lib/storage';
import { space, useColors } from '@/lib/theme';

type Mode = 'phone' | 'email';
const RESEND_SECONDS = 60;

/** Arabic or Persian digits to Western, other characters dropped (for the phone and code fields). */
function digits(s: string): string {
  return s.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660)).replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0)).replace(/[^\d+]/g, '');
}

/** An Egyptian mobile number: 01xxxxxxxxx, +201xxxxxxxxx or 00201xxxxxxxxx. */
function validPhone(p: string): boolean {
  return /^(\+20|0020|20)?0?1[0125]\d{8}$/.test(p);
}

/**
 * Screen 04-mobile-employee/01-login. Mobile number and an SMS code when the server can send
 * SMS (GET /auth/methods); email and password is always there as the other way in.
 */
export default function Login() {
  const { login, loginWithPhone } = useSession();
  const { t, lang, setLang } = useI18n();
  const c = useColors();
  const [mode, setMode] = useState<Mode>('phone');
  const [phoneOn, setPhoneOn] = useState<boolean | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [phone, setPhone] = useState('');
  const [smsCode, setSmsCode] = useState('');
  const [codeSent, setCodeSent] = useState(false);
  const [resendIn, setResendIn] = useState(0);
  const [totp, setTotp] = useState('');
  const [needTotp, setNeedTotp] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resetOn, setResetOn] = useState(false);
  const [resetSent, setResetSent] = useState(false);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    // The last way the person signed in comes first next time.
    void (async () => {
      const last = await prefs.get<Mode | null>('loginMode', null);
      const methods = await api.get<{ phone: boolean; passwordReset?: boolean }>('/auth/methods').catch(() => ({ phone: false, passwordReset: false }));
      setPhoneOn(methods.phone);
      setResetOn(!!methods.passwordReset);
      setMode(methods.phone ? (last ?? 'phone') : 'email');
    })();
    return () => {
      if (timer.current) clearInterval(timer.current);
    };
  }, []);

  function switchMode(next: Mode) {
    setMode(next);
    setError(null);
    setNeedTotp(false);
    setTotp('');
  }

  function startCountdown() {
    setResendIn(RESEND_SECONDS);
    if (timer.current) clearInterval(timer.current);
    timer.current = setInterval(() => {
      setResendIn((s) => {
        if (s <= 1 && timer.current) clearInterval(timer.current);
        return Math.max(0, s - 1);
      });
    }, 1000);
  }

  async function sendCode() {
    setBusy(true);
    setError(null);
    try {
      await api.post('/auth/phone/request', { phone, lang });
      setCodeSent(true);
      setSmsCode('');
      startCountdown();
    } catch (err) {
      setError(errorText(err, t));
    } finally {
      setBusy(false);
    }
  }

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      const r = mode === 'phone' ? await loginWithPhone(phone, smsCode, needTotp ? totp : undefined) : await login(email, password, needTotp ? totp : undefined);
      if (r === 'totp') setNeedTotp(true);
      else await prefs.set('loginMode', mode);
    } catch (err) {
      setError(errorText(err, t));
    } finally {
      setBusy(false);
    }
  }

  /** Emails a link to choose a new password; the link opens the web app. */
  async function forgot() {
    setError(null);
    setResetSent(false);
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) {
      setError(t('اكتب بريدك الإلكتروني أولًا، ثم اضغط "نسيت كلمة المرور".', 'Type your email first, then tap "Forgot password".'));
      return;
    }
    setBusy(true);
    try {
      await api.post('/auth/password/forgot', { email: email.trim() });
      setResetSent(true);
    } catch (err) {
      setError(errorText(err, t));
    } finally {
      setBusy(false);
    }
  }

  const totpField = needTotp ? (
    <FadeIn>
      <Field
        label={t('كود تطبيق المصادقة', 'Authenticator code')}
        hint={t('حسابك عليه تحقق بخطوتين: اكتب الكود الظاهر في التطبيق (6 أرقام)', 'Your account uses two-step sign-in: the 6-digit code from your authenticator app')}
        value={totp}
        onChangeText={(v) => setTotp(digits(v).slice(0, 6))}
        keyboardType="number-pad"
        style={{ textAlign: 'center', letterSpacing: 6 }}
      />
    </FadeIn>
  ) : null;

  return (
    <Screen>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ gap: space[4] }}>
        <Row>
          <Pressable
            accessibilityRole="button"
            onPress={() => setLang(lang === 'ar' ? 'en' : 'ar')}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderColor: c.lineStrong, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 }}
          >
            <Icon name="globe" size={16} color={c.ink} />
            <Text v="label">{lang === 'ar' ? 'English' : 'العربية'}</Text>
          </Pressable>
        </Row>
        <View style={{ alignItems: 'center', gap: space[2], marginTop: space[8], marginBottom: space[4] }}>
          <Logo size={64} />
          <Text v="h1" center>
            {t('بصمة', 'Basma')}
          </Text>
          <Text v="caption" center>
            {t('حضورك وإجازاتك وراتبك في مكان واحد', 'Your attendance, leave and pay in one place')}
          </Text>
        </View>

        {phoneOn === null ? null : mode === 'phone' ? (
          <FadeIn key="phone" style={{ gap: space[4] }}>
            <Field
              label={t('رقم الموبايل', 'Mobile number')}
              hint={codeSent ? undefined : t('سيصلك كود تأكيد في رسالة', 'We will text you a code')}
              value={phone}
              onChangeText={(v) => {
                setPhone(digits(v).slice(0, 14));
                setCodeSent(false);
              }}
              placeholder="01xxxxxxxxx"
              keyboardType="phone-pad"
              autoComplete="tel"
              textContentType="telephoneNumber"
              editable={!busy}
              style={{ textAlign: 'left', writingDirection: 'ltr' }}
              onSubmitEditing={() => validPhone(phone) && !codeSent && void sendCode()}
            />
            {codeSent ? (
              <FadeIn style={{ gap: space[2] }}>
                <Field
                  label={t('الكود الذي وصلك', 'The code we sent')}
                  hint={t('6 أرقام، صالح 5 دقائق', '6 digits, valid for 5 minutes')}
                  value={smsCode}
                  onChangeText={(v) => setSmsCode(digits(v).slice(0, 6))}
                  keyboardType="number-pad"
                  autoComplete="sms-otp"
                  textContentType="oneTimeCode"
                  autoFocus
                  style={{ textAlign: 'center', letterSpacing: 8, fontSize: 22 }}
                  onSubmitEditing={() => smsCode.length === 6 && void submit()}
                />
                <Row style={{ justifyContent: 'space-between' }}>
                  <Pressable accessibilityRole="button" onPress={() => setCodeSent(false)} hitSlop={8}>
                    <Text v="label" style={{ color: c.accent }}>
                      {t('تغيير الرقم', 'Change number')}
                    </Text>
                  </Pressable>
                  <Pressable accessibilityRole="button" disabled={resendIn > 0 || busy} onPress={() => void sendCode()} hitSlop={8}>
                    <Text v="label" style={{ color: resendIn > 0 ? c.muted : c.accent }}>
                      {resendIn > 0 ? t(`إعادة الإرسال بعد ${resendIn} ث`, `Resend in ${resendIn}s`) : t('أعد إرسال الكود', 'Resend code')}
                    </Text>
                  </Pressable>
                </Row>
              </FadeIn>
            ) : null}
            {totpField}
            {error ? <Notice tone="danger" text={error} /> : null}
            {codeSent ? (
              <Button title={t('دخول', 'Sign in')} onPress={() => void submit()} busy={busy} disabled={smsCode.length !== 6 || (needTotp && totp.length !== 6)} />
            ) : (
              <Button title={t('أرسل الكود', 'Send code')} onPress={() => void sendCode()} busy={busy} disabled={!validPhone(phone)} />
            )}
          </FadeIn>
        ) : (
          <FadeIn key="email" style={{ gap: space[4] }}>
            <Field
              label={t('البريد الإلكتروني', 'Email')}
              value={email}
              onChangeText={setEmail}
              autoCapitalize="none"
              autoComplete="email"
              keyboardType="email-address"
              textContentType="username"
              style={{ textAlign: 'left' }}
            />
            <Field label={t('كلمة المرور', 'Password')} value={password} onChangeText={setPassword} secureTextEntry autoComplete="password" textContentType="password" onSubmitEditing={() => void submit()} />
            {totpField}
            {error ? <Notice tone="danger" text={error} /> : null}
            {resetSent ? (
              <Notice
                tone="success"
                text={t('إذا كان هذا البريد مسجّلًا لدينا، سيصلك رابط لاختيار كلمة مرور جديدة. صالح 30 دقيقة. راجع مجلد الـ Spam إذا لم تجده.', 'If this email has an account, a link to choose a new password is on its way. It works for 30 minutes; look in spam if it is not there.')}
              />
            ) : null}
            <Button title={t('دخول', 'Sign in')} onPress={() => void submit()} busy={busy} disabled={!email || !password || (needTotp && totp.length !== 6)} />
            {resetOn ? (
              <Pressable accessibilityRole="button" onPress={() => void forgot()} disabled={busy} hitSlop={8} style={{ alignSelf: 'center' }}>
                <Text v="label" style={{ color: c.accent }}>
                  {t('نسيت كلمة المرور؟', 'Forgot your password?')}
                </Text>
              </Pressable>
            ) : null}
          </FadeIn>
        )}

        {phoneOn ? (
          <Pressable accessibilityRole="button" onPress={() => switchMode(mode === 'phone' ? 'email' : 'phone')} hitSlop={8} style={{ alignSelf: 'center' }}>
            <Text v="label" style={{ color: c.accent }}>
              {mode === 'phone' ? t('الدخول بالبريد الإلكتروني وكلمة المرور', 'Sign in with email instead') : t('الدخول برقم الموبايل', 'Sign in with your mobile number')}
            </Text>
          </Pressable>
        ) : null}
        <Text v="caption" center>
          {t('يجب أن تكون شركتك قد أضافتك أولًا. اسأل الموارد البشرية إذا لم تستطع الدخول.', 'Your company has to add you first. Ask HR if you cannot sign in.')}
        </Text>
        <Pressable accessibilityRole="link" onPress={() => openLegal('privacy')} hitSlop={8} style={{ alignSelf: 'center' }}>
          <Text v="caption" style={{ textDecorationLine: 'underline' }}>{t('سياسة الخصوصية', 'Privacy policy')}</Text>
        </Pressable>
      </KeyboardAvoidingView>
    </Screen>
  );
}
