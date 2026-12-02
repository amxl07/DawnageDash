import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { useCallback, useRef, useState } from 'react';
import { Alert } from 'react-native';

import { useAuth } from '@/contexts/AuthContext';
import { localDateString } from '@/lib/dates';
import { supabaseUrl } from '@/lib/env';
import { supabase } from '@/lib/supabase';
import { canonicalPhotoReference, PHOTO_BUCKET, PHOTO_COLUMNS } from '../../../../shared/progress-photos';

/**
 * "Export my data" (portability). The phone reads the client's own rows (row-level security limits every
 * read to them), writes one JSON file to the cache folder, opens the share sheet, and deletes the file
 * when the sheet closes. Photos are included as links that work for 24 hours.
 */

export const EXPORT_TABLES = ['daily_check_ins', 'weekly_check_ins', 'body_measurements', 'workout_logs',
  'weekly_progress_photos', 'onboarding_questionnaire', 'workout_plans', 'meal_plans', 'notifications'] as const;
type ExportTable = (typeof EXPORT_TABLES)[number];
type Row = Record<string, unknown>;
type Angle = 'front' | 'back' | 'side_left' | 'side_right';

export type MyDataExport = {
  format: 'dawnage-export';
  version: 1;
  exportedAt: string;
  photoLinksExpireAt: string;
  profile: Row | null;
  tables: Record<ExportTable, Row[]>;
  photos: { date: string; angle: Angle; url: string | null }[];
};

const PAGE = 1000;
const PHOTO_LINK_SECONDS = 24 * 60 * 60;
const SIGN_BATCH = 100;

/** Every row of one table, a page at a time so the API's row limit never cuts the export short. */
async function readAll(table: ExportTable, userId: string): Promise<Row[]> {
  const rows: Row[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase.from(table).select('*').eq('user_id', userId).order('id').range(from, from + PAGE - 1);
    if (error) throw error;
    rows.push(...((data ?? []) as Row[]));
    if ((data?.length ?? 0) < PAGE) return rows;
  }
}

const parsedContent = (content: unknown) => {
  if (typeof content !== 'string') return content;
  try { return JSON.parse(content) as unknown; } catch { return content; }
};

async function photoLinks(rows: Row[], userId: string): Promise<MyDataExport['photos']> {
  const photos: { date: string; angle: Angle; path: string | null }[] = [];
  for (const row of rows) {
    for (const column of PHOTO_COLUMNS) {
      const reference = row[column];
      if (typeof reference !== 'string' || !reference) continue;
      let path: string | null = null;
      try { path = canonicalPhotoReference(reference, supabaseUrl, userId); } catch { /* an unreadable reference gets no link */ }
      photos.push({ date: String(row.date), angle: column.replace(/_url$/, '') as Angle, path });
    }
  }
  const signed = new Map<string, string>();
  const paths = photos.flatMap((photo) => (photo.path ? [photo.path] : []));
  for (let i = 0; i < paths.length; i += SIGN_BATCH) {
    const { data, error } = await supabase.storage.from(PHOTO_BUCKET).createSignedUrls(paths.slice(i, i + SIGN_BATCH), PHOTO_LINK_SECONDS);
    if (error) throw error;
    for (const item of data ?? []) if (item.path && item.signedUrl && !item.error) signed.set(item.path, item.signedUrl);
  }
  return photos.map(({ date, angle, path }) => ({ date, angle, url: path ? signed.get(path) ?? null : null }));
}

export async function collectMyData(userId: string, now: Date = new Date()): Promise<MyDataExport> {
  const { data: profile, error } = await supabase.from('users').select('*').eq('id', userId).maybeSingle();
  if (error) throw error;
  const tables = {} as Record<ExportTable, Row[]>;
  for (const table of EXPORT_TABLES) tables[table] = await readAll(table, userId);
  tables.workout_logs = tables.workout_logs.map((row) => ({ ...row, content: parsedContent(row.content) }));
  return {
    format: 'dawnage-export',
    version: 1,
    exportedAt: now.toISOString(),
    photoLinksExpireAt: new Date(now.getTime() + PHOTO_LINK_SECONDS * 1000).toISOString(),
    profile: (profile as Row | null) ?? null,
    tables,
    photos: await photoLinks(tables.weekly_progress_photos, userId),
  };
}

const EXPORT_PREFIX = 'dawnage-my-data-';

/** Removes any export file left in the cache (for example by an app killed while the share sheet was open). */
export function clearExportFiles(): void {
  try {
    for (const entry of new Directory(Paths.cache).list()) {
      if (entry instanceof File && entry.name.startsWith(EXPORT_PREFIX)) entry.delete();
    }
  } catch { /* Best effort: the OS also purges caches. */ }
}

/** Writes the export to the cache folder, shares it, and always deletes it afterwards. */
export async function shareMyData(data: MyDataExport, now: Date = new Date()): Promise<void> {
  if (!(await Sharing.isAvailableAsync())) throw new Error('Sharing is not available on this device');
  clearExportFiles();
  const file = new File(Paths.cache, `${EXPORT_PREFIX}${localDateString(now)}.json`);
  try {
    if (file.exists) file.delete();
    file.create();
    file.write(JSON.stringify(data, null, 2));
    await Sharing.shareAsync(file.uri, { mimeType: 'application/json', UTI: 'public.json', dialogTitle: 'Export my data' });
  } finally {
    try { if (file.exists) file.delete(); } catch { /* the OS clears caches too */ }
  }
}

export function useExportMyData(): { exporting: boolean; exportData: () => Promise<void> } {
  const { user } = useAuth();
  const [exporting, setExporting] = useState(false);
  const busy = useRef(false);
  const exportData = useCallback(async () => {
    if (!user?.id || busy.current) return;
    busy.current = true;
    setExporting(true);
    try {
      await shareMyData(await collectMyData(user.id));
    } catch {
      // Never show SDK text: it can carry links or server details.
      Alert.alert('Couldn’t export your data', 'Check your connection and try again.');
    } finally {
      busy.current = false;
      setExporting(false);
    }
  }, [user?.id]);
  return { exporting, exportData };
}
