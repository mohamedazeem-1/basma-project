import { Linking } from 'react-native';

/**
 * The Basma website, for the privacy policy and terms (the app stores require a link to them).
 * Set EXPO_PUBLIC_WEB_URL in builds, e.g. https://basma.app.
 */
export const WEB_URL = (process.env.EXPO_PUBLIC_WEB_URL ?? 'http://localhost:4200').replace(/\/$/, '');

export function openLegal(page: 'privacy' | 'terms'): void {
  void Linking.openURL(`${WEB_URL}/${page}`);
}
