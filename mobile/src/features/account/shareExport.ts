import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

/** The phone side of "Export my data": a JSON file in the cache folder, shared, then always deleted. Web: shareExport.web.ts. */

export const EXPORT_PREFIX = 'dawnage-my-data-';

/** Removes any export file left in the cache (for example by an app killed while the share sheet was open). */
export function clearExportFiles(): void {
  try {
    for (const entry of new Directory(Paths.cache).list()) {
      if (entry instanceof File && entry.name.startsWith(EXPORT_PREFIX)) entry.delete();
    }
  } catch { /* Best effort: the OS also purges caches. */ }
}

export async function shareExportFile(fileName: string, json: string): Promise<void> {
  if (!(await Sharing.isAvailableAsync())) throw new Error('Sharing is not available on this device');
  clearExportFiles();
  const file = new File(Paths.cache, fileName);
  try {
    if (file.exists) file.delete();
    file.create();
    file.write(json);
    await Sharing.shareAsync(file.uri, { mimeType: 'application/json', UTI: 'public.json', dialogTitle: 'Export my data' });
  } finally {
    try { if (file.exists) file.delete(); } catch { /* the OS clears caches too */ }
  }
}
