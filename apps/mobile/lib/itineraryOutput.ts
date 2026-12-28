import { requireNativeModule } from 'expo';
import { Directory } from 'expo-file-system';
import { exportFilename } from '@pinvi/domain';

export async function saveCalendar(title: string, content: string) {
  const folder = await Directory.pickDirectoryAsync();
  const file = folder.createFile(exportFilename(title, 'ics'), 'text/calendar');
  file.write(content);
}
export function printText(title: string, text: string) {
  return requireNativeModule<{ printText: (title: string, text: string) => Promise<void> }>(
    'PinviPrint',
  ).printText(title, text);
}
