import { useCallback, useRef, useState } from 'react';
import { Alert } from 'react-native';

import { useAuth } from '@/contexts/AuthContext';
import { localDateString } from '@/lib/dates';
import { supabaseUrl } from '@/lib/env';
import { readAllRows } from '@/lib/read-all-rows';
import { supabase } from '@/lib/supabase';
import { isMealPhotoPath, MEAL_PHOTO_BUCKET } from '../../../../shared/meal-photos';
import { canonicalPhotoReference, PHOTO_BUCKET, PHOTO_COLUMNS } from '../../../../shared/progress-photos';
import { EXPORT_PREFIX, shareExportFile } from './shareExport';

export { clearExportFiles } from './shareExport';

/**
 * "Export my data" (portability). The app reads the client's own rows (row-level security limits every
 * read to them) and hands one JSON file to the share sheet (shareExport.ts; on web the Web Share API or a
 * download). Photos are included as links that work for 24 hours.
 */

export const EXPORT_TABLES = ['daily_check_ins', 'weekly_check_ins', 'body_measurements', 'workout_logs',
  'weekly_progress_photos', 'onboarding_questionnaire', 'workout_plans', 'meal_plans', 'notifications', 'running_plans', 'run_logs', 'run_replies',
  'meal_logs', 'meal_replies'] as const;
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
  /** Of the meals whose photo is still there. */
  mealPhotos: { date: string; meal: string; url: string | null }[];
};

const PHOTO_LINK_SECONDS = 24 * 60 * 60;
const SIGN_BATCH = 100;

/** The coach's reply to a run or a meal has the id of that for its own, and names the client as such. */
const REPLIES: Partial<Record<ExportTable, { owner: string; order: string }>> = {
  run_replies: { owner: 'client_id', order: 'run_log_id' },
  meal_replies: { owner: 'client_id', order: 'meal_log_id' },
};
const readAll = (table: ExportTable, userId: string) => readAllRows<Row>(table, userId, REPLIES[table]);

const parsedContent = (content: unknown) => {
  if (typeof content !== 'string') return content;
  try { return JSON.parse(content) as unknown; } catch { return content; }
};

/** The link of each photo by its path. One that can't be found has none. */
async function signPaths(bucket: string, paths: string[]): Promise<Map<string, string>> {
  const signed = new Map<string, string>();
  for (let i = 0; i < paths.length; i += SIGN_BATCH) {
    const { data, error } = await supabase.storage.from(bucket).createSignedUrls(paths.slice(i, i + SIGN_BATCH), PHOTO_LINK_SECONDS);
    if (error) throw error;
    for (const item of data ?? []) if (item.path && item.signedUrl && !item.error) signed.set(item.path, item.signedUrl);
  }
  return signed;
}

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
  const signed = await signPaths(PHOTO_BUCKET, photos.flatMap((photo) => (photo.path ? [photo.path] : [])));
  return photos.map(({ date, angle, path }) => ({ date, angle, url: path ? signed.get(path) ?? null : null }));
}

async function mealPhotoLinks(rows: Row[], userId: string): Promise<MyDataExport['mealPhotos']> {
  const photos = rows.flatMap(({ date, meal_type, photo, photo_removed_at }) => (typeof photo === 'string' && photo && !photo_removed_at ? [{ date: String(date), meal: String(meal_type), path: photo }] : []));
  const signed = await signPaths(MEAL_PHOTO_BUCKET, photos.map(({ path }) => path).filter((path) => isMealPhotoPath(path, userId)));
  return photos.map(({ date, meal, path }) => ({ date, meal, url: signed.get(path) ?? null }));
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
    mealPhotos: await mealPhotoLinks(tables.meal_logs, userId),
  };
}

/** Shares the export as one JSON file named for today. */
export async function shareMyData(data: MyDataExport, now: Date = new Date()): Promise<void> {
  await shareExportFile(`${EXPORT_PREFIX}${localDateString(now)}.json`, JSON.stringify(data, null, 2));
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
