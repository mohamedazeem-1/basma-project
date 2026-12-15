import { router } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Alert, Platform, Pressable, View } from 'react-native';
import { Icon, type IconName } from '@/components/icon';
import { Card, Row, Screen, Text } from '@/components/ui';
import { errorText } from '@/lib/errors';
import { exportMyData } from '@/lib/export-data';
import { openLegal } from '@/lib/legal';
import { useI18n } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { radius, space, useColors } from '@/lib/theme';

const ROLE: Record<string, [string, string]> = {
  owner: ['صاحب الشركة', 'Owner'],
  hr: ['موارد بشرية', 'HR'],
  accountant: ['محاسب', 'Accountant'],
  manager: ['مدير', 'Manager'],
  employee: ['موظف', 'Employee'],
};

/** Screen 04-mobile-employee/14-profile. */
export default function Account() {
  const { user, employee, company, logout } = useSession();
  const { t, lang, date } = useI18n();
  const c = useColors();
  const name = employee?.fullName ?? user?.fullName ?? '';
  const initials = name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0])
    .join('');
  const role = ROLE[user?.role ?? 'employee'];
  const [exporting, setExporting] = useState(false);

  async function downloadData() {
    if (!employee || exporting) return;
    setExporting(true);
    try {
      await exportMyData(employee.id, employee.code);
    } catch (err) {
      const msg = errorText(err, t);
      if (Platform.OS === 'web') window.alert(msg);
      else Alert.alert(t('تعذّر تجهيز الملف', 'Could not prepare the file'), msg);
    } finally {
      setExporting(false);
    }
  }

  function confirmLogout() {
    const q = t('تسجيل الخروج؟', 'Sign out?');
    if (Platform.OS === 'web') {
      if (window.confirm(q)) void logout();
      return;
    }
    Alert.alert(q, t('ستُحذف البصمات التي لم تُرسل بعد.', 'Punches not yet sent will be removed.'), [
      { text: t('لا', 'No'), style: 'cancel' },
      { text: t('خروج', 'Sign out'), style: 'destructive', onPress: () => void logout() },
    ]);
  }

  return (
    <Screen>
      <Text v="h2">{t('حسابي', 'Account')}</Text>
      <Card style={{ alignItems: 'center', gap: space[2] }}>
        <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: c.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
          <Text v="h3" color="accent">
            {initials}
          </Text>
        </View>
        <Text v="h3" center>
          {name}
        </Text>
        <Text v="caption" center>
          {[employee?.jobTitle, employee?.departmentName, company?.name].filter(Boolean).join(' · ') || (role ? t(role[0], role[1]) : '')}
        </Text>
        {employee ? (
          <Text v="caption" center>
            {t(`في الشركة من ${date(employee.hireDate, 'month')} · كود ${employee.code}`, `Since ${date(employee.hireDate, 'month')} · ID ${employee.code}`)}
          </Text>
        ) : null}
      </Card>

      <Card style={{ gap: 0, paddingVertical: space[1] }}>
        {employee ? <Item icon="clock" label={t('سجل الحضور', 'Attendance history')} onPress={() => router.navigate('/attendance')} /> : null}
        {employee ? <Item icon="calendar" label={t('أرصدة الإجازات', 'Leave balances')} onPress={() => router.navigate('/requests')} border /> : null}
        {employee ? <Item icon="file" label={t('مستنداتي', 'My documents')} onPress={() => router.push('/documents')} border /> : null}
        {employee ? <Item icon="inbox" label={t('الخطابات والشهادات', 'Letters and certificates')} onPress={() => router.push('/letters')} border /> : null}
        {employee ? <Item icon="list" label={t('مهامي', 'My tasks')} onPress={() => router.push('/tasks')} border /> : null}
        {employee ? <Item icon="file" label={t('التقرير اليومي', 'Daily report')} onPress={() => router.push('/daily-report')} border /> : null}
        {employee ? <Item icon="star" label={t('تقييم الأداء', 'Performance reviews')} onPress={() => router.push('/reviews')} border /> : null}
        {employee ? <Item icon="list" label={t('عهدتي', 'My assets')} onPress={() => router.push('/my-assets')} border /> : null}
        <Item icon="bell" label={t('إعلانات الشركة', 'Announcements')} onPress={() => router.push('/announcements')} border={!!employee} />
        {employee ? <Item icon="shield" label={t('الموقع والسيلفي', 'Location and selfie')} onPress={() => router.push('/consent')} border /> : null}
        {employee ? (
          <Item
            icon="download"
            label={t('نسخة من بياناتي', 'A copy of my data')}
            value={exporting ? t('جارٍ تجهيزها…', 'Preparing…') : undefined}
            onPress={() => void downloadData()}
            border
          />
        ) : null}
        <Item icon="bell" label={t('الإشعارات', 'Notifications')} onPress={() => router.push('/notifications')} border={!!employee} />
        <Item icon="shield" label={t('كلمة المرور والأمان', 'Password and security')} onPress={() => router.push('/security')} border />
        <Item icon="globe" label={t('اللغة · Language', 'Language · اللغة')} value={lang === 'ar' ? 'العربية' : 'English'} onPress={() => router.push('/language')} border />
      </Card>

      {employee ? (
        <Card style={{ gap: 0, paddingVertical: space[1] }}>
          <Item icon="door" label={t('تقديم استقالة', 'Resignation')} onPress={() => router.push('/resign')} />
        </Card>
      ) : null}

      {employee?.managerName ? (
        <Card>
          <Text v="caption">{t('مديرك المباشر', 'Your manager')}</Text>
          <Text v="strong">{employee.managerName}</Text>
        </Card>
      ) : null}

      <Pressable accessibilityRole="button" onPress={confirmLogout} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space[2], padding: space[3], borderRadius: radius.md }}>
        <Icon name="logout" color={c.danger} size={20} />
        <Text v="strong" color="danger">
          {t('تسجيل خروج', 'Sign out')}
        </Text>
      </Pressable>
      <Text v="caption" center>
        {user?.email}
      </Text>
      <Row style={{ justifyContent: 'center', gap: space[4] }}>
        <Pressable accessibilityRole="link" onPress={() => openLegal('privacy')} hitSlop={8}>
          <Text v="caption" style={{ textDecorationLine: 'underline' }}>{t('سياسة الخصوصية', 'Privacy policy')}</Text>
        </Pressable>
        <Pressable accessibilityRole="link" onPress={() => openLegal('terms')} hitSlop={8}>
          <Text v="caption" style={{ textDecorationLine: 'underline' }}>{t('شروط الاستخدام', 'Terms of service')}</Text>
        </Pressable>
      </Row>
    </Screen>
  );
}

function Item({ icon, label, value, onPress, border }: { icon: IconName; label: string; value?: string; onPress: () => void; border?: boolean }): ReactNode {
  const c = useColors();
  const { rtl } = useI18n();
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={{ borderTopWidth: border ? 1 : 0, borderTopColor: c.line }}>
      <Row style={{ paddingVertical: space[3] }}>
        <Icon name={icon} color={c.muted} size={20} />
        <View style={{ flex: 1 }}>
          <Text v="body">{label}</Text>
        </View>
        {value ? <Text v="caption">{value}</Text> : null}
        <Icon name={rtl ? "chevronLeft" : "chevronRight"} color={c.muted} size={18} />
      </Row>
    </Pressable>
  );
}
