import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, View } from 'react-native';
import { Icon, Logo } from '@/components/icon';
import { Button, Field, Notice, Row, Screen, Text } from '@/components/ui';
import { errorText } from '@/lib/errors';
import { useI18n } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { space, useColors } from '@/lib/theme';

/** Screen 04-mobile-employee/01-login. Phone + SMS code needs an SMS provider; email and password for now. */
export default function Login() {
  const { login } = useSession();
  const { t, lang, setLang } = useI18n();
  const c = useColors();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [needCode, setNeedCode] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      const r = await login(email, password, needCode ? code : undefined);
      if (r === 'totp') setNeedCode(true);
    } catch (err) {
      setError(errorText(err, t));
    } finally {
      setBusy(false);
    }
  }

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
        <Field
          label={t('الإيميل', 'Email')}
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          autoComplete="email"
          keyboardType="email-address"
          textContentType="username"
          style={{ textAlign: 'left' }}
        />
        <Field label={t('كلمة السر', 'Password')} value={password} onChangeText={setPassword} secureTextEntry autoComplete="password" textContentType="password" onSubmitEditing={submit} />
        {needCode ? (
          <Field
            label={t('كود التحقق', 'Verification code')}
            hint={t('الكود اللي في تطبيق المصادقة (6 أرقام)', 'The 6-digit code from your authenticator app')}
            value={code}
            onChangeText={(v) => setCode(v.replace(/\D/g, '').slice(0, 6))}
            keyboardType="number-pad"
            autoComplete="one-time-code"
            textContentType="oneTimeCode"
            style={{ textAlign: 'center', letterSpacing: 6 }}
          />
        ) : null}
        {error ? <Notice tone="danger" text={error} /> : null}
        <Button title={t('دخول', 'Sign in')} onPress={submit} busy={busy} disabled={!email || !password || (needCode && code.length !== 6)} />
        <Text v="caption" center>
          {t('شركتك لازم تكون ضافتك الأول. اسأل الموارد البشرية لو مش قادر تدخل.', 'Your company has to add you first. Ask HR if you cannot sign in.')}
        </Text>
      </KeyboardAvoidingView>
    </Screen>
  );
}
