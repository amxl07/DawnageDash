import { StorageClient } from '@supabase/storage-js';

import { CLIENT, TODAY } from './mealFixture';

/** Photos for tests: a phone that keeps files, and a storage with the rules of the bucket meal_photos (migration 24). No real picture is needed. */
export const PROJECT = 'https://fixture.supabase.co';
export const photoPath = (file = 'breakfast_1.webp', owner = CLIENT) => `${owner}/${TODAY}/${file}`;
export const signedAddress = (path: string, project = PROJECT) => `${project}/storage/v1/object/sign/meal_photos/${path}?token=fictional`;

type PhotoCall = { what: 'upload' | 'info' | 'remove' | 'sign'; paths: string[] };
/**
 * Nothing arrives; it arrives and only the answer is lost; a page that isn't the storage's answers, as in some hotels, or says no, as a filter
 * that blocks uploads does; the number of a refusal; or a refusal in the storage's newer way, by a word.
 */
type PhotoTrouble = 'no signal' | 'answer lost' | 'another page' | 'a page that says no' | number | { status: number; code: string };
type Answer = Pick<Response, 'ok' | 'status' | 'json'> & { statusText?: string };
const says = (status: number, body: unknown): Answer => ({ ok: status < 300, status, json: async () => body });
/** The storage answers 400 to everything it refuses, and says the number that is meant beside it. */
const refused = (statusCode: number, error: string, message: string) => says(400, { statusCode: String(statusCode), error, message });
const NAME = /^[0-9a-f-]{36}\/[0-9]{4}-[0-9]{2}-[0-9]{2}\/[a-z_]+_[0-9]+\.(jpg|webp)$/;

/** The real client of the storage talks to it, so that its errors look as they do in the app. Put `storage` into the mock of '@/lib/supabase'. */
export function photoServer() {
  const server = {
    photos: new Map<string, { type: string; bytes: number }>(), calls: [] as PhotoCall[],
    /** While the sign-in has run out, nothing is there for this client, and nothing may be put there. */
    signedIn: true,
    trouble: (_call: PhotoCall): PhotoTrouble | null | Promise<PhotoTrouble | null> => null,
    storage: new StorageClient(`${PROJECT}/storage/v1`, {}, (async (url: string, init: RequestInit) => {
      const call = read(url, init);
      server.calls.push(call);
      const trouble = await server.trouble(call);
      if (trouble === 'no signal') throw new TypeError('Network request failed');
      if (trouble === 'another page') return { ok: true, status: 200, json: async () => JSON.parse('<html>') as unknown };
      if (trouble === 'a page that says no') return { ok: false, status: 403, statusText: 'Forbidden', json: async () => JSON.parse('<html>') as unknown };
      if (typeof trouble === 'object' && trouble) return says(trouble.status, { code: trouble.code, message: 'private text' });
      if (typeof trouble === 'number') return trouble >= 500 ? says(trouble, { statusCode: String(trouble), error: 'Internal', message: 'private text' }) : refused(trouble, 'Refused', 'private text');
      const answered = work(call, init);
      if (trouble === 'answer lost') throw new TypeError('Network request failed');
      return answered;
    }) as unknown as typeof fetch),
  };

  const read = (url: string, { method, body }: RequestInit): PhotoCall => {
    const path = new URL(url).pathname.replace(/^\/storage\/v1\/object\//, '');
    if (method === 'DELETE' && path === 'meal_photos') return { what: 'remove', paths: (JSON.parse(String(body)) as { prefixes: string[] }).prefixes };
    if (method === 'POST' && path === 'sign/meal_photos') return { what: 'sign', paths: (JSON.parse(String(body)) as { paths: string[] }).paths };
    if (method === 'GET' && path.startsWith('info/meal_photos/')) return { what: 'info', paths: [path.slice('info/meal_photos/'.length)] };
    if (method === 'POST' && path.startsWith('meal_photos/')) return { what: 'upload', paths: [path.slice('meal_photos/'.length)] };
    throw new Error(`Unexpected request ${method} ${path}`);
  };

  const work = ({ what, paths }: PhotoCall, { body, headers }: RequestInit): Answer => {
    const [path] = paths;
    const mine = (each: string) => server.signedIn && each.startsWith(`${CLIENT}/`);
    if (what === 'upload') {
      const sent = new Headers(headers);
      const type = sent.get('content-type') ?? '';
      const bytes = (body as unknown as ArrayBuffer).byteLength;
      if (!mine(path) || !NAME.test(path) || sent.get('x-upsert') === 'true') return refused(403, 'Unauthorized', 'new row violates row-level security policy');
      if (!['image/jpeg', 'image/webp'].includes(type)) return refused(415, 'invalid_mime_type', `mime type ${type} is not supported`);
      if (bytes > 1_048_576) return refused(413, 'Payload too large', 'The object exceeded the maximum allowed size');
      if (server.photos.has(path)) return refused(409, 'Duplicate', 'The resource already exists');
      server.photos.set(path, { type, bytes });
      return says(200, { Id: 'fictional', Key: `meal_photos/${path}` });
    }
    if (what === 'info') return mine(path) && server.photos.has(path) ? says(200, { name: path }) : refused(404, 'not_found', 'Object not found');
    if (what === 'remove') return says(200, paths.filter((each) => mine(each) && server.photos.delete(each)).map((name) => ({ name })));
    return says(200, paths.map((each) => (mine(each) && server.photos.has(each)
      ? { path: each, signedURL: `/object/sign/meal_photos/${each}?token=fictional`, error: null }
      : { path: each, signedURL: null, error: 'Either the object does not exist or you do not have access to it' })));
  };
  return server;
}

type Files = typeof import('expo-file-system');
/** The files of a phone, by the names of what is in them. `files` is expo-file-system, which keeps them in memory in a test. */
export function photoPhone({ File, Directory, Paths }: Files) {
  const namesIn = (folder: InstanceType<Files['Directory']>): string[] => (folder.exists ? folder.list().flatMap((entry) => (entry instanceof Directory ? namesIn(entry) : [entry.name])) : []);
  return {
    /** A picture as the picker or the maker of small photos leaves it, in its folder of the cache. */
    temporary: (folder: 'ImagePicker' | 'ImageManipulator', name: string, bytes = 100): string => {
      new Directory(Paths.cache, folder).create({ intermediates: true, idempotent: true });
      const file = new File(Paths.cache, folder, name);
      file.write(new Uint8Array(bytes));
      return file.uri;
    },
    kept: () => namesIn(Paths.document),
    temporaries: () => namesIn(Paths.cache),
    empty: () => { for (const folder of [Paths.document, Paths.cache]) for (const entry of folder.list()) entry.delete(); },
    /** How the app reads a file. As on a phone, one that is gone doesn't fail: it answers 404, with a few words. The network is never touched. */
    fetch: async (uri: string) => {
      if (!uri.startsWith('file:')) throw new TypeError('Network request failed');
      const file = new File(uri);
      const bytes = file.exists ? file.bytesSync() : new TextEncoder().encode('File not found');
      return { ok: file.exists, status: file.exists ? 200 : 404, arrayBuffer: async () => bytes.slice().buffer };
    },
  };
}
