import { act, renderHook } from '@testing-library/react-native';
import { Alert } from 'react-native';
import * as Sharing from 'expo-sharing';

import { clearExportFiles, collectMyData, EXPORT_TABLES, shareMyData, useExportMyData, type MyDataExport } from './exportMyData';

const USER = '11111111-1111-4111-8111-111111111111';
const PROJECT = 'https://abcdefghij.supabase.co';
let mockRows: Record<string, Record<string, unknown>[]>;
let mockFailTable: string | null;
const mockFilters: { table: string; column: string; value: unknown }[] = [];
const mockOrders: Record<string, string> = {};
type Signed = { data: { path: string; signedUrl: string | null; error: string | null }[] | null; error: { message: string } | null };
const signed = (bucket: string, path: string, seconds: number) => ({ path, signedUrl: `${PROJECT}/storage/v1/object/sign/${bucket}/${path}?token=t&ttl=${seconds}`, error: null });
const mockSign = jest.fn(async (paths: string[], seconds: number, bucket: string): Promise<Signed> => ({ data: paths.map((path) => signed(bucket, path, seconds)), error: null }));

jest.mock('@/lib/env', () => ({ supabaseUrl: 'https://abcdefghij.supabase.co' }));
jest.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: '11111111-1111-4111-8111-111111111111' } }) }));
jest.mock('@/lib/supabase', () => ({
  supabase: {
    from: (table: string) => {
      let range: [number, number] = [0, Number.MAX_SAFE_INTEGER];
      const result = (single: boolean) => {
        if (table === mockFailTable) return { data: null, error: { message: 'TypeError: Network request failed' } };
        const rows = (mockRows[table] ?? []).slice(range[0], range[1] + 1);
        return { data: single ? rows[0] ?? null : rows, error: null };
      };
      const builder: Record<string, unknown> = {
        select: () => builder,
        eq: (column: string, value: unknown) => { mockFilters.push({ table, column, value }); return builder; },
        order: (column: string) => { mockOrders[table] = column; return builder; },
        range: (from: number, to: number) => { range = [from, to]; return builder; },
        maybeSingle: async () => result(true),
        then: (resolve: (value: unknown) => unknown) => Promise.resolve(result(false)).then(resolve),
      };
      return builder;
    },
    storage: { from: (bucket: string) => ({ createSignedUrls: (paths: string[], seconds: number) => mockSign(paths, seconds, bucket) }) },
  },
}));
jest.mock('expo-sharing', () => ({ isAvailableAsync: jest.fn(async () => true), shareAsync: jest.fn(async () => undefined) }));
jest.mock('expo-file-system', () => {
  const files = new Map<string, string>();
  class File {
    uri: string;
    constructor(dir: { uri: string }, name: string) { this.uri = `${dir.uri}/${name}`; }
    get exists() { return files.has(this.uri); }
    create() { files.set(this.uri, ''); }
    write(text: string) { files.set(this.uri, text); }
    delete() { files.delete(this.uri); }
    get name() { return this.uri.split('/').pop() ?? ''; }
  }
  class Directory {
    uri: string;
    constructor(dir: { uri: string }) { this.uri = dir.uri; }
    list() { return [...files.keys()].filter((uri) => uri.startsWith(`${this.uri}/`)).map((uri) => new File({ uri: this.uri }, uri.slice(this.uri.length + 1))); }
  }
  return { File, Directory, Paths: { cache: { uri: 'file:///Caches' } }, mockFiles: files };
});
const { mockFiles } = jest.requireMock('expo-file-system') as { mockFiles: Map<string, string> };

const photoPath = (date: string, label: string) => `${USER}/${date}/${label}_1764000000000.jpg`;
beforeEach(() => {
  jest.clearAllMocks();
  mockSign.mockImplementation(async (paths, seconds, bucket) => ({ data: paths.map((path) => signed(bucket, path, seconds)), error: null }));
  mockFilters.length = 0;
  mockFiles.clear();
  mockFailTable = null;
  mockRows = {
    users: [{ id: USER, full_name: 'Asha Rao' }],
    daily_check_ins: [{ id: 'c1', user_id: USER, date: '2026-12-01' }],
    workout_logs: [
      { id: 'w1', user_id: USER, date: '2026-11-30', content: '{"version":2,"exercises":[]}' },
      { id: 'w2', user_id: USER, date: '2025-01-03', content: 'Old free-text log' },
    ],
    weekly_progress_photos: [{ id: 'p1', user_id: USER, date: '2026-11-29', front_url: photoPath('2026-11-29', 'front'), back_url: null, side_left_url: 'https://elsewhere.example.com/x.jpg', side_right_url: photoPath('2026-11-29', 'side_right') }],
  };
});

it('collects every table for the signed-in user only', async () => {
  const data = await collectMyData(USER, new Date('2026-12-02T10:00:00Z'));
  expect(Object.keys(data.tables).sort()).toEqual([...EXPORT_TABLES].sort());
  expect(data.profile).toEqual({ id: USER, full_name: 'Asha Rao' });
  for (const table of EXPORT_TABLES) expect(mockFilters).toContainEqual({ table, column: table === 'run_replies' || table === 'meal_replies' ? 'client_id' : 'user_id', value: USER });
  expect(mockFilters).toContainEqual({ table: 'users', column: 'id', value: USER });
  expect(mockFilters.every((filter) => filter.value === USER)).toBe(true);
  expect(data).toMatchObject({ format: 'dawnage-export', version: 1, exportedAt: '2026-12-02T10:00:00.000Z', photoLinksExpireAt: '2026-12-03T10:00:00.000Z' });
});

it('has the running plans, the runs and the coach’s replies, page by page', async () => {
  mockRows.running_plans = [{ id: 'plan', user_id: USER, weeks: [] }];
  mockRows.run_logs = Array.from({ length: 1001 }, (_, i) => ({ id: `r${i}`, user_id: USER }));
  mockRows.run_replies = Array.from({ length: 1001 }, (_, i) => ({ run_log_id: `r${i}`, client_id: USER, body: 'Good.' }));
  const { tables } = await collectMyData(USER);
  expect(tables.running_plans).toEqual(mockRows.running_plans);
  expect([tables.run_logs, tables.run_replies].map((rows) => rows.length)).toEqual([1001, 1001]);
  // A reply has no id of its own, and says "client" for whom it is.
  expect(mockFilters.filter((filter) => filter.table === 'run_replies')).toEqual([{ table: 'run_replies', column: 'client_id', value: USER }, { table: 'run_replies', column: 'client_id', value: USER }]);
  expect([mockOrders.running_plans, mockOrders.run_logs, mockOrders.run_replies]).toEqual(['id', 'id', 'run_log_id']);
});

it('has the logged meals and the coach’s replies, page by page', async () => {
  mockRows.meal_logs = Array.from({ length: 1001 }, (_, i) => ({ id: `m${i}`, user_id: USER, date: '2026-11-30', meal_type: 'Lunch', photo: null, photo_removed_at: null }));
  mockRows.meal_replies = Array.from({ length: 1001 }, (_, i) => ({ meal_log_id: `m${i}`, client_id: USER, liked: true, body: 'Good.' }));
  const { tables, mealPhotos } = await collectMyData(USER);
  expect([tables.meal_logs, tables.meal_replies].map((rows) => rows.length)).toEqual([1001, 1001]);
  expect(mockFilters.filter((filter) => filter.table === 'meal_replies')).toEqual([{ table: 'meal_replies', column: 'client_id', value: USER }, { table: 'meal_replies', column: 'client_id', value: USER }]);
  expect([mockOrders.meal_logs, mockOrders.meal_replies]).toEqual(['id', 'meal_log_id']);
  expect(mealPhotos).toEqual([]);
});

describe('the photos of meals', () => {
  const mealPhoto = (meal: string, at = 1) => `${USER}/2026-11-30/${meal}_${at}.webp`;
  const logged = (meal_type: string, photo: string | null, photo_removed_at: string | null = null) => ({ id: meal_type, user_id: USER, date: '2026-11-30', meal_type, photo, photo_removed_at });
  const mealSigning = () => mockSign.mock.calls.filter(([, , bucket]) => bucket === 'meal_photos');

  it('have links for 24 hours; one that was deleted has none, and isn’t asked for', async () => {
    mockRows.meal_logs = [logged('Breakfast', mealPhoto('breakfast')), logged('Lunch', null), logged('Dinner', mealPhoto('dinner'), '2026-12-01T00:00:00Z')];
    const data = await collectMyData(USER);
    expect(data.mealPhotos).toEqual([{ date: '2026-11-30', meal: 'Breakfast', url: signed('meal_photos', mealPhoto('breakfast'), 86400).signedUrl }]);
    expect(mealSigning()).toEqual([[[mealPhoto('breakfast')], 86400, 'meal_photos']]);
    // What is known of the meal is still in the export.
    expect(data.tables.meal_logs).toHaveLength(3);
    expect(data.photos).toHaveLength(3);
  });

  it('are signed 100 at a time; one that is gone, or isn’t the client’s own, has no link', async () => {
    mockSign.mockImplementation(async (paths, seconds, bucket) => ({ data: paths.map((path) => (path === mealPhoto('lunch', 7) ? { path, signedUrl: null, error: 'Object not found' } : signed(bucket, path, seconds))), error: null }));
    mockRows.meal_logs = [logged('Dinner', '33333333-3333-4333-8333-333333333333/2026-11-30/dinner_1.webp'), ...Array.from({ length: 101 }, (_, i) => logged('Lunch', mealPhoto('lunch', i)))];
    const { mealPhotos } = await collectMyData(USER);
    expect(mealSigning().map(([paths]) => paths.length)).toEqual([100, 1]);
    expect(mealPhotos).toHaveLength(102);
    expect(mealPhotos.flatMap(({ url }, index) => (url ? [] : [index]))).toEqual([0, 8]);
  });

  it('can’t be signed: the export fails, as it does for the progress photos', async () => {
    mockRows.weekly_progress_photos = [];
    mockRows.meal_logs = [logged('Breakfast', mealPhoto('breakfast'))];
    mockSign.mockResolvedValueOnce({ data: null, error: { message: 'no signal' } });
    await expect(collectMyData(USER)).rejects.toBeTruthy();
  });
});

it('pages past 1000 rows', async () => {
  mockRows.daily_check_ins = Array.from({ length: 1001 }, (_, i) => ({ id: `c${i}`, user_id: USER }));
  const data = await collectMyData(USER);
  expect(data.tables.daily_check_ins).toHaveLength(1001);
});

it('turns workout content into JSON when it parses, and keeps text otherwise', async () => {
  const data = await collectMyData(USER);
  expect(data.tables.workout_logs.map((row) => row.content)).toEqual([{ version: 2, exercises: [] }, 'Old free-text log']);
});

it('signs photo links for 24 hours in batches of 100 and leaves unreadable references without a link', async () => {
  mockRows.weekly_progress_photos = [
    ...mockRows.weekly_progress_photos,
    ...Array.from({ length: 60 }, (_, i) => ({ id: `p${i + 2}`, user_id: USER, date: '2026-10-01', front_url: photoPath('2026-10-01', `front${i}`), back_url: photoPath('2026-10-01', `back${i}`), side_left_url: null, side_right_url: null })),
  ];
  const data = await collectMyData(USER);
  expect(mockSign.mock.calls.map(([paths, seconds]) => [paths.length, seconds])).toEqual([[100, 86400], [22, 86400]]);
  expect(data.photos.find((photo) => photo.date === '2026-11-29' && photo.angle === 'front')?.url).toContain('ttl=86400');
  expect(data.photos.find((photo) => photo.date === '2026-11-29' && photo.angle === 'side_left')).toEqual({ date: '2026-11-29', angle: 'side_left', url: null });
  expect(data.photos.some((photo) => photo.angle === 'back' && photo.date === '2026-11-29')).toBe(false);
});

it('fails without writing a file when a table cannot be read', async () => {
  mockFailTable = 'body_measurements';
  await expect(collectMyData(USER)).rejects.toBeTruthy();
  expect(mockFiles.size).toBe(0);
});

it('deletes the file after sharing, even when sharing fails', async () => {
  const data = await collectMyData(USER, new Date(2026, 11, 2, 9));
  await shareMyData(data, new Date(2026, 11, 2, 9));
  expect(Sharing.shareAsync).toHaveBeenCalledWith('file:///Caches/dawnage-my-data-2026-12-02.json', { mimeType: 'application/json', UTI: 'public.json', dialogTitle: 'Export my data' });
  expect(mockFiles.size).toBe(0);
  jest.mocked(Sharing.shareAsync).mockRejectedValueOnce(new Error('share failed'));
  await expect(shareMyData(data)).rejects.toThrow('share failed');
  expect(mockFiles.size).toBe(0);
});

it('writes no file when sharing is unavailable', async () => {
  jest.mocked(Sharing.isAvailableAsync).mockResolvedValueOnce(false);
  await expect(shareMyData({} as MyDataExport)).rejects.toBeTruthy();
  expect(mockFiles.size).toBe(0);
  expect(Sharing.shareAsync).not.toHaveBeenCalled();
});

it('shows one plain message when the export fails and ignores a second press while busy', async () => {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  mockFailTable = 'workout_logs';
  const { result } = await renderHook(useExportMyData);
  let first!: Promise<void>;
  await act(async () => {
    first = result.current.exportData();
    await result.current.exportData();
    await first;
  });
  expect(alert).toHaveBeenCalledTimes(1);
  expect(alert).toHaveBeenCalledWith('Couldn’t export your data', 'Check your connection and try again.');
  expect(result.current.exporting).toBe(false);
});

it('clears an export left behind by an app killed mid-share, and nothing else', () => {
  mockFiles.set('file:///Caches/dawnage-my-data-2026-11-30.json', '{}');
  mockFiles.set('file:///Caches/dawnage-gym-pack.json', '{}');
  clearExportFiles();
  expect([...mockFiles.keys()]).toEqual(['file:///Caches/dawnage-gym-pack.json']);
});
