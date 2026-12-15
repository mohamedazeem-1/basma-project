import { router } from 'expo-router';
import { Pressable, View } from 'react-native';
import { Icon } from '@/components/icon';
import { Card, Notice, Row, Screen, Text } from '@/components/ui';
import { useI18n, type Lang } from '@/lib/i18n';
import { space, useColors } from '@/lib/theme';

/** Screen 04-mobile-employee/05-language. The layout flips right away; no restart needed. */
export default function Language() {
  const { lang, setLang, t, money, date, time } = useI18n();
  const c = useColors();
  const options: Array<[Lang, string, string]> = [
    ['ar', 'العربية', 'من اليمين إلى اليسار'],
    ['en', 'English', 'Left to right'],
  ];
  const now = new Date().toISOString();
  return (
    <Screen>
      <Text v="caption">
        {t('اختر لغة التطبيق. تنقلب الشاشات من اليمين إلى اليسار تلقائيًا، ويمكن أن تستمر إدارة شركتك بلغة أخرى بشكل عادي.', 'Choose the app language. Screens flip direction on their own; your company can keep using another language.')}
      </Text>
      <Card style={{ gap: 0, paddingVertical: space[1] }}>
        {options.map(([k, label, sub], i) => (
          <Pressable
            key={k}
            accessibilityRole="radio"
            accessibilityState={{ checked: lang === k }}
            onPress={() => setLang(k)}
            style={{ borderTopWidth: i ? 1 : 0, borderTopColor: c.line }}
          >
            <Row style={{ paddingVertical: space[3] }}>
              <View style={{ flex: 1 }}>
                <Text v="strong">{label}</Text>
                <Text v="caption">{sub}</Text>
              </View>
              {lang === k ? <Icon name="check" color={c.accent} /> : null}
            </Row>
          </Pressable>
        ))}
      </Card>
      <Notice text={`${t('معاينة', 'Preview')}: ${money(7946.75)} ${t('ج.م', 'EGP')} · ${date(now, 'long')} · ${time(now)}`} />
      <Pressable accessibilityRole="button" onPress={() => router.back()} style={{ alignSelf: 'center', padding: space[3] }}>
        <Text v="strong" color="accent">
          {t('تم', 'Done')}
        </Text>
      </Pressable>
    </Screen>
  );
}
