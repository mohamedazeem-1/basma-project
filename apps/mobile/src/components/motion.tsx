import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, Pressable, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';

/**
 * Small motion kit on React Native's own Animated API (no extra native module, works in
 * Expo Go and on the web). Calm and short: things arrive, they don't bounce. All of it is
 * skipped when the phone's "reduce motion" setting is on.
 */

const native = Platform.OS !== 'web';
export const EASE_OUT = Easing.bezier(0.22, 1, 0.36, 1);

let reduceMotion = false;
void AccessibilityInfo.isReduceMotionEnabled()
  .then((v) => (reduceMotion = v))
  .catch(() => undefined);
AccessibilityInfo.addEventListener?.('reduceMotionChanged', (v) => (reduceMotion = v));

export function useReducedMotion(): boolean {
  const [reduce, setReduce] = useState(reduceMotion);
  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled()
      .then(setReduce)
      .catch(() => undefined);
    const sub = AccessibilityInfo.addEventListener?.('reduceMotionChanged', setReduce);
    return () => sub?.remove();
  }, []);
  return reduce;
}

/** Fades and rises into place when it mounts. */
export function FadeIn({ children, delay = 0, distance = 12, style }: { children: ReactNode; delay?: number; distance?: number; style?: StyleProp<ViewStyle> }) {
  const p = useRef(new Animated.Value(reduceMotion ? 1 : 0)).current;
  useEffect(() => {
    if (reduceMotion) return;
    const a = Animated.timing(p, { toValue: 1, duration: 380, delay, easing: EASE_OUT, useNativeDriver: native });
    a.start();
    return () => a.stop();
  }, [p, delay]);
  return (
    <Animated.View style={[style, { opacity: p, transform: [{ translateY: p.interpolate({ inputRange: [0, 1], outputRange: [distance, 0] }) }] }]}>
      {children}
    </Animated.View>
  );
}

/** Scales in from slightly smaller (success marks, badges). */
export function PopIn({ children, delay = 0, style }: { children: ReactNode; delay?: number; style?: StyleProp<ViewStyle> }) {
  const p = useRef(new Animated.Value(reduceMotion ? 1 : 0)).current;
  useEffect(() => {
    if (reduceMotion) return;
    const a = Animated.spring(p, { toValue: 1, delay, damping: 14, stiffness: 180, mass: 0.8, useNativeDriver: native });
    a.start();
    return () => a.stop();
  }, [p, delay]);
  return (
    <Animated.View style={[style, { opacity: p.interpolate({ inputRange: [0, 0.4, 1], outputRange: [0, 1, 1] }), transform: [{ scale: p.interpolate({ inputRange: [0, 1], outputRange: [0.85, 1] }) }] }]}>
      {children}
    </Animated.View>
  );
}

/** A Pressable that sinks a little while pressed. */
export function PressScale({ children, style, scaleTo = 0.97, ...props }: PressableProps & { style?: StyleProp<ViewStyle>; scaleTo?: number; children: ReactNode }) {
  const s = useRef(new Animated.Value(1)).current;
  const to = (v: number) => () => {
    if (reduceMotion) return;
    Animated.spring(s, { toValue: v, damping: 18, stiffness: 320, mass: 0.6, useNativeDriver: native }).start();
  };
  return (
    <Pressable {...props} onPressIn={(e) => (to(scaleTo)(), props.onPressIn?.(e))} onPressOut={(e) => (to(1)(), props.onPressOut?.(e))}>
      <Animated.View style={[style, { transform: [{ scale: s }] }]}>{children}</Animated.View>
    </Pressable>
  );
}

/** A soft ring that keeps pulsing out from behind its child (the check-in button). */
export function Pulse({ children, color, active = true, radius = 12 }: { children: ReactNode; color: string; active?: boolean; radius?: number }) {
  const p = useRef(new Animated.Value(0)).current;
  const reduce = useReducedMotion();
  useEffect(() => {
    if (!active || reduce) return;
    const loop = Animated.loop(Animated.timing(p, { toValue: 1, duration: 1800, easing: Easing.out(Easing.quad), useNativeDriver: native }));
    loop.start();
    return () => {
      loop.stop();
      p.setValue(0);
    };
  }, [p, active, reduce]);
  return (
    <Animated.View>
      {active && !reduce ? (
        <Animated.View
          pointerEvents="none"
          style={{
            position: 'absolute',
            top: 0,
            bottom: 0,
            left: 0,
            right: 0,
            borderRadius: radius,
            backgroundColor: color,
            opacity: p.interpolate({ inputRange: [0, 1], outputRange: [0.45, 0] }),
            transform: [{ scaleX: p.interpolate({ inputRange: [0, 1], outputRange: [1, 1.06] }) }, { scaleY: p.interpolate({ inputRange: [0, 1], outputRange: [1, 1.35] }) }],
          }}
        />
      ) : null}
      {children}
    </Animated.View>
  );
}

/** A bar fill that grows to `fraction` (0–1) of its track. */
export function GrowBar({ fraction, color, height = 8, delay = 150 }: { fraction: number; color: string; height?: number; delay?: number }) {
  const w = useRef(new Animated.Value(reduceMotion ? fraction : 0)).current;
  useEffect(() => {
    if (reduceMotion) {
      w.setValue(fraction);
      return;
    }
    // Width can't use the native driver.
    const a = Animated.timing(w, { toValue: fraction, duration: 650, delay, easing: EASE_OUT, useNativeDriver: false });
    a.start();
    return () => a.stop();
  }, [w, fraction, delay]);
  return <Animated.View style={{ height, borderRadius: height / 2, backgroundColor: color, width: w.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }) }} />;
}

/** A number that counts up to `value` (formatted by `format`). */
export function useCountUp(value: number | null | undefined, ms = 700): number | null {
  const [shown, setShown] = useState<number | null>(value ?? null);
  const from = useRef(0);
  useEffect(() => {
    if (value == null) return setShown(null);
    if (reduceMotion) return setShown(value);
    const start = Date.now();
    const begin = from.current;
    let frame = 0;
    const step = () => {
      const t = Math.min(1, (Date.now() - start) / ms);
      const eased = 1 - Math.pow(1 - t, 3);
      const v = begin + (value - begin) * eased;
      setShown(t === 1 ? value : v);
      if (t < 1) frame = requestAnimationFrame(step);
      else from.current = value;
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [value, ms]);
  return shown;
}
