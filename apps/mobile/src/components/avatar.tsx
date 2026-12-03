import { View } from 'react-native';
import { Text } from '@/components/ui';
import { useColors } from '@/lib/theme';

/** First letters of the first two names: "أحمد علي" → "أع". */
export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join('');
}

export function Avatar({ name, size = 40 }: { name: string; size?: number }) {
  const c = useColors();
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: c.accentSoft, alignItems: 'center', justifyContent: 'center' }}
    >
      <Text v="label" style={{ color: c.accent, fontWeight: '700' }}>
        {initials(name)}
      </Text>
    </View>
  );
}
