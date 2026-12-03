import * as DocumentPicker from 'expo-document-picker';
import { Platform } from 'react-native';

export interface PickedFile {
  name: string;
  size: number | null;
  /** Ready to append to FormData on this platform. */
  part: Blob | { uri: string; name: string; type: string };
}

const TYPES = ['application/pdf', 'image/jpeg', 'image/png'];
export const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;

/** Opens the system file picker for one PDF, JPG or PNG. Returns null if the user cancels. */
export async function pickDocument(): Promise<PickedFile | null> {
  const r = await DocumentPicker.getDocumentAsync({ type: TYPES, multiple: false, copyToCacheDirectory: true });
  if (r.canceled || !r.assets?.[0]) return null;
  const a = r.assets[0];
  const type = a.mimeType ?? (a.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : a.name.toLowerCase().endsWith('.png') ? 'image/png' : 'image/jpeg');
  // On the web the picker gives a real File; on phones React Native uploads from the file URI.
  const part = Platform.OS === 'web' && a.file ? a.file : { uri: a.uri, name: a.name, type };
  return { name: a.name, size: a.size ?? null, part };
}

export function formWith(fields: Record<string, string>, fileField: string, file: PickedFile): FormData {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) form.append(k, v);
  // React Native's FormData accepts { uri, name, type }; the DOM typings only know Blob.
  form.append(fileField, file.part as Blob, file.name);
  return form;
}
