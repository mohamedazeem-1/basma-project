import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';
import { request } from './api';

/**
 * "Download my data" (data protection law 151/2020): everything Basma holds about the employee,
 * as a JSON file handed to the share sheet (or downloaded in the web preview). The copy in the
 * cache folder is replaced on the next export and can be cleared by the system.
 */
export async function exportMyData(employeeId: string, code: string): Promise<void> {
  const data = await request<unknown>('GET', `/employees/${employeeId}/export`);
  const text = JSON.stringify(data, null, 2);
  const name = `basma-${code}-data.json`;

  if (Platform.OS === 'web') {
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    URL.revokeObjectURL(url);
    return;
  }

  const file = new File(Paths.cache, name);
  file.create({ overwrite: true });
  await file.write(text);
  await Sharing.shareAsync(file.uri, { mimeType: 'application/json', UTI: 'public.json', dialogTitle: name });
}
