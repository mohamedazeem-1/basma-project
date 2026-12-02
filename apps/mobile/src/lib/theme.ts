import { useColorScheme } from 'react-native';

/** Colours from docs/design/tokens.json (light and dark). */
const light = {
  brandNavy: '#1B2A4A',
  brandTeal: '#14B8A6',
  brandAmber: '#F59E0B',
  brandBlock: '#1B2A4A',
  page: '#F4F7FA',
  card: '#FFFFFF',
  sunken: '#E9EEF4',
  ink: '#1B2A4A',
  muted: '#5B6B82',
  line: '#DCE3EC',
  lineStrong: '#8494A9',
  primary: '#1B2A4A',
  onPrimary: '#FFFFFF',
  accent: '#0F766E',
  accentSoft: '#CCFBF1',
  success: '#15803D',
  successSoft: '#DCFCE7',
  warning: '#92400E',
  warningSoft: '#FEF3C7',
  danger: '#B91C1C',
  dangerSoft: '#FEE2E2',
};

export type Colors = typeof light;

const dark: Colors = {
  brandNavy: '#1B2A4A',
  brandTeal: '#14B8A6',
  brandAmber: '#F59E0B',
  brandBlock: '#2A3F68',
  page: '#0E1626',
  card: '#16213A',
  sunken: '#0A111E',
  ink: '#E8EEF7',
  muted: '#9AA8BD',
  line: '#263450',
  lineStrong: '#5B6E91',
  primary: '#2DD4BF',
  onPrimary: '#0E1626',
  accent: '#2DD4BF',
  accentSoft: '#123F3B',
  success: '#4ADE80',
  successSoft: '#12351F',
  warning: '#FBBF24',
  warningSoft: '#3B2D0A',
  danger: '#F87171',
  dangerSoft: '#3F1515',
};

export const space = { 1: 4, 2: 8, 3: 12, 4: 16, 5: 20, 6: 24, 8: 32 } as const;
export const radius = { sm: 6, md: 10, lg: 16, full: 9999 } as const;
export const type = {
  h1: { fontSize: 28, lineHeight: 36, fontWeight: '700' },
  h2: { fontSize: 22, lineHeight: 30, fontWeight: '600' },
  h3: { fontSize: 18, lineHeight: 26, fontWeight: '600' },
  body: { fontSize: 15, lineHeight: 24, fontWeight: '400' },
  strong: { fontSize: 15, lineHeight: 24, fontWeight: '600' },
  caption: { fontSize: 13, lineHeight: 20, fontWeight: '400' },
  label: { fontSize: 12, lineHeight: 16, fontWeight: '600' },
} as const;

export function useColors(): Colors {
  return useColorScheme() === 'dark' ? dark : light;
}
