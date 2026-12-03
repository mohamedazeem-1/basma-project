import { useFocusEffect } from 'expo-router';
import { Children, useCallback, useRef, useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  Text as RNText,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { FadeIn, PressScale } from '@/components/motion';
import { useI18n } from '@/lib/i18n';
import { radius, space, type, useColors, type Colors } from '@/lib/theme';

type Variant = keyof typeof type;

/** Text that follows the language direction (textAlign has no start/end in React Native). */
export function Text({
  v = 'body',
  color,
  style,
  center,
  children,
  numberOfLines,
}: {
  v?: Variant;
  color?: keyof Colors;
  style?: StyleProp<TextStyle>;
  center?: boolean;
  children: ReactNode;
  numberOfLines?: number;
}) {
  const c = useColors();
  const { rtl } = useI18n();
  return (
    <RNText
      numberOfLines={numberOfLines}
      style={[
        type[v],
        { color: c[color ?? (v === 'caption' ? 'muted' : 'ink')], textAlign: center ? 'center' : rtl ? 'right' : 'left', writingDirection: rtl ? 'rtl' : 'ltr' },
        style,
      ]}
    >
      {children}
    </RNText>
  );
}

/** A page: safe area, language direction, pull to refresh. */
export function Screen({ children, onRefresh, scroll = true, padded = true }: { children: ReactNode; onRefresh?: () => Promise<unknown>; scroll?: boolean; padded?: boolean }) {
  const c = useColors();
  const { rtl } = useI18n();
  const [refreshing, setRefreshing] = useState(false);
  const refresh = onRefresh
    ? async () => {
        setRefreshing(true);
        try {
          await onRefresh();
        } finally {
          setRefreshing(false);
        }
      }
    : undefined;
  const pad: ViewStyle = padded ? { padding: space[4], gap: space[4] } : {};
  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: c.page, direction: rtl ? 'rtl' : 'ltr' }}>
      {scroll ? (
        <ScrollView contentContainerStyle={[pad, { paddingBottom: space[8] }]} refreshControl={refresh ? <RefreshControl refreshing={refreshing} onRefresh={refresh} /> : undefined}>
          {/* Sections arrive one after another; only the first few get a delay. */}
          {Children.toArray(children).map((child, i) => (
            <FadeIn key={(child as { key?: string }).key ?? i} delay={Math.min(i, 6) * 55}>
              {child}
            </FadeIn>
          ))}
        </ScrollView>
      ) : (
        <View style={[{ flex: 1 }, pad]}>{children}</View>
      )}
    </SafeAreaView>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const c = useColors();
  return <View style={[{ backgroundColor: c.card, borderRadius: radius.lg, borderWidth: 1, borderColor: c.line, padding: space[4], gap: space[2] }, style]}>{children}</View>;
}

export function Row({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[{ flexDirection: 'row', alignItems: 'center', gap: space[2] }, style]}>{children}</View>;
}

/** Label on one side, value on the other (payslip lines). */
export function KV({ label, value, strong, color }: { label: string; value: string; strong?: boolean; color?: keyof Colors }) {
  const c = useColors();
  return (
    <Row style={{ justifyContent: 'space-between', paddingVertical: 4, ...(strong ? { borderTopWidth: 1, borderTopColor: c.ink, paddingTop: space[2], marginTop: 4 } : {}) }}>
      <View style={{ flex: 1 }}>
        <Text v={strong ? 'strong' : 'body'} color={strong ? 'ink' : 'muted'}>
          {label}
        </Text>
      </View>
      <Text v={strong ? 'strong' : 'body'} color={color} style={{ fontVariant: ['tabular-nums'] }}>
        {value}
      </Text>
    </Row>
  );
}

export function Button({
  title,
  onPress,
  kind = 'primary',
  disabled,
  busy,
  icon,
}: {
  title: string;
  onPress: () => void;
  kind?: 'primary' | 'secondary' | 'accent' | 'danger';
  disabled?: boolean;
  busy?: boolean;
  icon?: ReactNode;
}) {
  const c = useColors();
  const bg = { primary: c.primary, secondary: 'transparent', accent: c.brandTeal, danger: c.danger }[kind];
  const fg = { primary: c.onPrimary, secondary: c.ink, accent: c.brandNavy, danger: '#FFFFFF' }[kind];
  return (
    <PressScale
      accessibilityRole="button"
      disabled={disabled || busy}
      onPress={onPress}
      style={{
        minHeight: 48,
        borderRadius: radius.md,
        backgroundColor: bg,
        borderWidth: kind === 'secondary' ? 1 : 0,
        borderColor: c.lineStrong,
        alignItems: 'center',
        justifyContent: 'center',
        flexDirection: 'row',
        gap: space[2],
        paddingHorizontal: space[4],
        opacity: disabled ? 0.5 : 1,
      }}
    >
      {busy ? <ActivityIndicator color={fg} /> : icon}
      <RNText style={[type.strong, { color: fg }]}>{title}</RNText>
    </PressScale>
  );
}

export function Badge({ label, tone = 'plain' }: { label: string; tone?: 'success' | 'warning' | 'danger' | 'accent' | 'plain' }) {
  const c = useColors();
  const map = {
    success: [c.successSoft, c.success],
    warning: [c.warningSoft, c.warning],
    danger: [c.dangerSoft, c.danger],
    accent: [c.accentSoft, c.accent],
    plain: [c.sunken, c.muted],
  } as const;
  const [bg, fg] = map[tone];
  return (
    <View style={{ backgroundColor: bg, borderRadius: radius.full, paddingHorizontal: 10, paddingVertical: 3, alignSelf: 'flex-start' }}>
      <RNText style={[type.label, { color: fg }]}>{label}</RNText>
    </View>
  );
}

export function Field({ label, hint, ...props }: TextInputProps & { label: string; hint?: string }) {
  const c = useColors();
  const { rtl } = useI18n();
  return (
    <View style={{ gap: 6 }}>
      <Text v="label">{label}</Text>
      <TextInput
        placeholderTextColor={c.muted}
        {...props}
        style={[
          type.body,
          { minHeight: 48, borderWidth: 1, borderColor: c.lineStrong, borderRadius: radius.md, paddingHorizontal: space[3], color: c.ink, backgroundColor: c.card, textAlign: rtl ? 'right' : 'left' },
          props.style,
        ]}
      />
      {hint ? <Text v="caption">{hint}</Text> : null}
    </View>
  );
}

export function Chips<T extends string>({ options, value, onChange }: { options: Array<[T, string]>; value: T; onChange: (v: T) => void }) {
  const c = useColors();
  return (
    <Row style={{ flexWrap: 'wrap' }}>
      {options.map(([k, label]) => {
        const on = k === value;
        return (
          <PressScale
            key={k}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            onPress={() => onChange(k)}
            style={{ paddingHorizontal: 14, paddingVertical: 8, borderRadius: radius.full, borderWidth: 1, borderColor: on ? c.primary : c.line, backgroundColor: on ? c.primary : c.card }}
          >
            <RNText style={[type.label, { color: on ? c.onPrimary : c.ink }]}>{label}</RNText>
          </PressScale>
        );
      })}
    </Row>
  );
}

export function Notice({ text, tone = 'accent' }: { text: string; tone?: 'accent' | 'warning' | 'danger' | 'success' }) {
  const c = useColors();
  const bg = { accent: c.accentSoft, warning: c.warningSoft, danger: c.dangerSoft, success: c.successSoft }[tone];
  const fg = { accent: c.accent, warning: c.warning, danger: c.danger, success: c.success }[tone];
  return (
    <View style={{ backgroundColor: bg, borderRadius: radius.md, padding: space[3] }}>
      <Text v="caption" style={{ color: fg }}>
        {text}
      </Text>
    </View>
  );
}

export function Loading() {
  const c = useColors();
  return <ActivityIndicator color={c.accent} style={{ marginVertical: space[8] }} />;
}

export function Empty({ text }: { text: string }) {
  return (
    <Text v="caption" center style={{ paddingVertical: space[6] }}>
      {text}
    </Text>
  );
}

/** Loads data when the screen gets focus; `reload` for pull to refresh. */
export function useLoad<T>(fn: () => Promise<T>): { data: T | undefined; error: unknown; loading: boolean; reload: () => Promise<void> } {
  const [data, setData] = useState<T>();
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState(true);
  const fnRef = useRef(fn);
  fnRef.current = fn;
  const reload = useCallback(async () => {
    try {
      setData(await fnRef.current());
      setError(null);
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, []);
  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload]),
  );
  return { data, error, loading, reload };
}
