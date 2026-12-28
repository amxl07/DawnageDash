/** Coach profiles, certificates and their pictures as migration 25 guards them, for the fictional Supabase: who may write what, and what is refused. */
import { tidyText } from '../../shared/coach-profile';
import { isCoachMediaPath } from '../../shared/coach-media';
import { TABLES, type Row } from './fixtures';

export interface FakeFile { type: string; body: Buffer }
interface Refused { status: number; body: Row }
interface Written { rows: Row[]; echoed: Row[] }

const refused = (status: number, code: string, message: string): Refused => ({ status, body: { code, details: null, hint: null, message } });
const storageRefused = (status: string, error: string, message: string): Refused => ({ status: 400, body: { statusCode: status, error, message } });

const PROFILE = ['title', 'photo', 'photo_small', 'face_x', 'face_y', 'coaching_since', 'clients_coached', 'reply_hours', 'specialties', 'about', 'approach', 'achievements', 'languages', 'availability', 'whatsapp', 'with_dawnage_since'];
const CERTIFICATE = ['name', 'issuer', 'year', 'credential_id', 'picture'];

type Check = (value: unknown, coachId: string) => boolean;
const text = (most: number): Check => (value) => value === null || (typeof value === 'string' && Array.from(value).length <= most && value === tidyText(value));
const lines = (most: number, longest: number): Check => (value, id) => Array.isArray(value) && value.length <= most && value.every((line) => line !== null && text(longest)(line, id));
const whole = (from: number, to: number): Check => (value) => value === null || (Number.isInteger(value) && Number(value) >= from && Number(value) <= to);
const share: Check = (value) => value === null || (typeof value === 'number' && value >= 0 && value <= 1 && Number(value.toFixed(3)) === value);
const file = (kind: string): Check => (value, id) => value === null || (isCoachMediaPath(String(value), id) && String(value).startsWith(`${id}/${kind}-`));
const CHECKS: Record<string, Record<string, Check>> = {
  coach_profiles: {
    title: text(60), photo: file('photo'), photo_small: file('small'), face_x: share, face_y: share, coaching_since: whole(1950, 2099), clients_coached: whole(1, 99999),
    reply_hours: (value) => value === null || [1, 4, 12, 24, 48].includes(Number(value)), specialties: lines(8, 30), about: text(1000), approach: lines(5, 80),
    achievements: (value, id) => Array.isArray(value) && value.length <= 10 && value.every((one: Row) => Object.keys(one).sort().join() === 'text,year' && one.text !== null && text(100)(one.text, id) && whole(1950, 2099)(one.year, id)),
    languages: lines(8, 30), availability: text(60), whatsapp: (value) => value === null || /^\+[1-9][0-9]{7,14}$/.test(String(value)),
    with_dawnage_since: (value) => value === null || /^20\d\d-(0[1-9]|1[0-2])-01$/.test(String(value)),
  },
  coach_certificates: { name: (value, id) => value !== null && text(100)(value, id), issuer: text(100), year: whole(1950, 2099), credential_id: text(60), picture: file('certificate') },
};
const NEW: Record<string, Row> = {
  coach_profiles: { ...Object.fromEntries(PROFILE.map((column) => [column, null])), specialties: [], approach: [], achievements: [], languages: [] },
  coach_certificates: { ...Object.fromEntries(CERTIFICATE.map((column) => [column, null])), checked_at: null, checked_by: null },
};

/** A plain drawing in place of each picture the fixtures name. */
const drawn = (path: string): FakeFile => ({
  type: 'image/svg+xml',
  body: Buffer.from(path.includes('/certificate-')
    ? '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600"><rect width="800" height="600" fill="#f4f1ea"/><rect x="30" y="30" width="740" height="540" fill="none" stroke="#8a8a8a" stroke-width="6"/><path d="M200 180h400M150 270h500M150 320h500M250 370h300" stroke="#8a8a8a" stroke-width="14"/><circle cx="620" cy="470" r="44" fill="#c98a6b"/></svg>'
    : `<svg xmlns="http://www.w3.org/2000/svg" width="${path.includes('/small-') ? 256 : 960}" height="${path.includes('/small-') ? 256 : 1200}" viewBox="${path.includes('/small-') ? '230 180 500 500' : '0 0 960 1200'}"><rect width="960" height="1200" fill="#c9c4bb"/><path d="M0 0h380L120 1200H0z" fill="#d8d4cc"/><path d="M150 1200c0-300 120-430 330-430s330 130 330 430z" fill="#5a6b66"/><path d="M400 600h160v190a80 60 0 0 1-160 0z" fill="#a98f7d"/><ellipse cx="480" cy="432" rx="150" ry="190" fill="#bda390"/><path d="M320 450c-20-190 60-270 160-270s180 80 160 270c-30-110-80-150-160-150s-130 40-160 150z" fill="#3d3a38"/></svg>`),
});

export function fakeCoachProfiles(role: 'coach' | 'admin' | 'client', userId: string, tables: Record<string, Row[]>) {
  const files = new Map<string, FakeFile>();
  for (const row of [...TABLES.coach_profiles, ...TABLES.coach_certificates]) for (const path of [row.photo, row.photo_small, row.picture]) if (path) files.set(String(path), drawn(String(path)));

  const mayEdit = (coachId: unknown) => role === 'admin' || (role === 'coach' && coachId === userId);
  const myCoach = () => tables.users.find((user) => user.id === userId)?.coach_id;
  const mayRead = (row: Row) => mayEdit(row.coach_id) || (row.coach_id != null && row.coach_id === myCoach());
  const inUse = (path: string) => tables.coach_profiles.some((row) => row.photo === path || row.photo_small === path) || tables.coach_certificates.some((row) => row.picture === path);

  /** What the checks of the table say to the row. */
  const fault = (table: string, row: Row): Refused | null => {
    const bad = Object.entries(CHECKS[table]).find(([column, check]) => !check(row[column], String(row.coach_id)))?.[0]
      ?? (table === 'coach_profiles' && ![0, 4].includes(['photo', 'photo_small', 'face_x', 'face_y'].filter((column) => row[column] !== null).length) ? 'check' : undefined);
    return bad ? refused(400, '23514', `new row for relation "${table}" violates check constraint "${table}_${bad}_check"`) : null;
  };

  return {
    files,
    owns: (table: string) => table === 'coach_profiles' || table === 'coach_certificates',
    readable: (rows: Row[]) => rows.filter(mayRead),
    /** The rows after an insert, or what the database answers instead. `id` is the one the database makes up. */
    insert(table: string, sent: Row, now: string, id: string): Written | Refused {
      const columns = table === 'coach_profiles' ? PROFILE : CERTIFICATE;
      if (Object.keys(sent).some((column) => column !== 'coach_id' && !columns.includes(column))) return refused(403, '42501', `permission denied for table ${table}`);
      if (!mayEdit(sent.coach_id)) return refused(403, '42501', `new row violates row-level security policy for table "${table}"`);
      const row: Row = { ...NEW[table], ...sent, revision: 1, created_at: now, updated_at: now, ...(table === 'coach_profiles' ? { updated_by: userId } : { id }) };
      const wrong = fault(table, row);
      if (wrong) return wrong;
      if (table === 'coach_profiles' && tables[table].some((one) => one.coach_id === sent.coach_id)) return refused(409, '23505', 'duplicate key value violates unique constraint "coach_profiles_pkey"');
      if (table === 'coach_certificates' && tables[table].filter((one) => one.coach_id === sent.coach_id).length >= 12) return refused(400, '23514', 'A profile has at most 12 certificates');
      return { rows: [...tables[table], row], echoed: [row] };
    },
    /** The rows after a change of those that were found and may be changed. */
    update(table: string, found: Row[], change: Row, now: string): Written | Refused {
      const columns = table === 'coach_profiles' ? PROFILE : CERTIFICATE;
      if (Object.keys(change).some((column) => !columns.includes(column))) return refused(403, '42501', `permission denied for table ${table}`);
      const mine = found.filter((row) => mayEdit(row.coach_id));
      const echoed: Row[] = [];
      for (const row of mine) {
        const next: Row = { ...row, ...change };
        const wrong = fault(table, next);
        if (wrong) return wrong;
        if (table === 'coach_profiles') Object.assign(next, { revision: Number(row.revision) + 1, updated_at: now, updated_by: userId });
        else if (CERTIFICATE.some((column) => next[column] !== row[column])) Object.assign(next, { revision: Number(row.revision) + 1, updated_at: now, checked_at: null, checked_by: null });
        echoed.push(next);
      }
      return { rows: tables[table].map((row) => echoed[mine.indexOf(row)] ?? row), echoed };
    },
    remove(table: string, found: Row[]): Written | Refused {
      if (table === 'coach_profiles') return refused(403, '42501', `permission denied for table ${table}`);
      const mine = found.filter((row) => mayEdit(row.coach_id));
      return { rows: tables[table].filter((row) => !mine.includes(row)), echoed: mine };
    },
    /** The function check_certificate: an admin, and only for the revision they looked at. */
    check(args: Row, now: string): Written | Refused {
      if (role !== 'admin') return refused(403, '42501', 'Only an admin can check a certificate');
      const row = tables.coach_certificates.find((one) => one.id === args.p_id && one.revision === args.p_revision);
      if (!row) return refused(400, '55000', 'This certificate changed meanwhile');
      const next: Row = { ...row, checked_at: args.p_checked ? now : null, checked_by: args.p_checked ? userId : null };
      return { rows: tables.coach_certificates.map((one) => (one === row ? next : one)), echoed: [next] };
    },

    upload(path: string, sent: FakeFile): Refused | null {
      const coachId = path.split('/')[0];
      if (sent.type !== 'image/jpeg') return storageRefused('415', 'invalid_mime_type', `mime type ${sent.type} is not supported`);
      if (sent.body.length > 1048576) return storageRefused('413', 'Payload too large', 'The object exceeded the maximum allowed size');
      if (!isCoachMediaPath(path, coachId) || !mayEdit(coachId) || inUse(path)) return storageRefused('403', 'Unauthorized', 'new row violates row-level security policy');
      if (files.has(path)) return storageRefused('409', 'Duplicate', 'The resource already exists');
      files.set(path, sent);
      return null;
    },
    sign: (paths: string[]) => paths.map((path) => {
      const coachId = path.split('/')[0];
      const there = files.has(path) && (mayEdit(coachId) || (coachId === myCoach() && inUse(path)));
      return there ? { error: null, path, signedURL: `/object/sign/coach_media/${path}?token=fictional` } : { error: 'Either the object does not exist or you do not have access to it', path, signedURL: null };
    }),
    deleteFiles: (paths: string[]) => paths.filter((path) => files.has(path) && mayEdit(path.split('/')[0]) && !inUse(path) && files.delete(path)).map((name) => ({ name })),
  };
}

/** The picture in a form as the storage client sends it. */
export function fileOf(contentType: string, sent: Buffer): FakeFile {
  const boundary = `--${/boundary=(.+)$/.exec(contentType)?.[1]}`;
  const raw = sent.toString('latin1');
  const part = raw.split(boundary).find((one) => /name=""/.test(one)) ?? '';
  const start = part.indexOf('\r\n\r\n') + 4;
  return { type: /Content-Type: (\S+)/i.exec(part)?.[1] ?? '', body: Buffer.from(part.slice(start, -2), 'latin1') };
}
