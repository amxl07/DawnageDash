import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  coachView, LIMITS, phoneNumber, REPLY_HOURS, textLength, tidyLines, tidyText, type CoachCertificate, type CoachProfile, type ProfilePart,
} from '../shared/coach-profile';

const COACH = '11111111-1111-4111-8111-111111111111';
const TODAY = '2026-12-28';
const EMPTY: CoachProfile = {
  coach_id: COACH, title: null, photo: null, photo_small: null, face_x: null, face_y: null, coaching_since: null, clients_coached: null, reply_hours: null, specialties: [],
  about: null, approach: [], achievements: [], languages: [], availability: null, whatsapp: null, with_dawnage_since: null, revision: 1,
};
const PHOTO = { photo: `${COACH}/photo-a.jpg`, photo_small: `${COACH}/small-a.jpg`, face_x: 0.4, face_y: 0.3 };
let made = 0;
const certificate = (over: Partial<CoachCertificate> = {}): CoachCertificate => ({
  id: `certificate-${++made}`, coach_id: COACH, name: 'Certified Personal Trainer', issuer: null, year: null, credential_id: null, picture: null, checked_at: null, revision: 1, ...over,
});
const view = (profile: Partial<CoachProfile> | null, certificates: CoachCertificate[] = [], name: string | null = 'Riya Menon') => coachView(name, profile && { ...EMPTY, ...profile }, certificates, TODAY);
const part = <K extends ProfilePart['kind']>(parts: ProfilePart[], kind: K) => parts.find((one) => one.kind === kind) as Extract<ProfilePart, { kind: K }> | undefined;

test('only a name', () => {
  const top = { kind: 'top', name: 'Riya Menon', title: null, photo: null };
  assert.deepEqual(view(null), { name: 'Riya Menon', small: null, opens: false, parts: [top] });
  assert.deepEqual(view({}), view(null), 'an empty profile is the same as none');
  assert.deepEqual(view({ title: '  ', about: '\n\n', specialties: ['', ' '], achievements: [{ year: 2024, text: ' ' }], languages: ['\u200b'], whatsapp: 'x' }, [certificate({ name: ' ' })]), view(null), 'and so is one with nothing but blanks');
  for (const name of [null, '', '  ', '\u200b']) assert.deepEqual(view({ title: 'Coach', ...PHOTO }, [certificate()], name), { name: null, small: null, opens: false, parts: [] });
  assert.equal(view(null, [], ' Riya Menon ').name, 'Riya Menon');
});

test('a title, a photo or anything else is something to open', () => {
  assert.equal(view({ title: 'Strength coach' }).opens, true);
  assert.equal(view({ about: 'x' }).opens, true);
  assert.equal(view(null, [certificate()]).opens, true);
  const photo = view(PHOTO);
  assert.deepEqual([photo.opens, photo.small, part(photo.parts, 'top')!.photo], [true, PHOTO.photo_small, { path: PHOTO.photo, x: 0.4, y: 0.3 }]);
});

// The 14 things that can be filled in, and where each shows.
const THINGS: [string, Partial<CoachProfile>, (parts: ProfilePart[]) => boolean][] = [
  ['title', { title: 'Strength coach' }, (parts) => part(parts, 'top')?.title === 'Strength coach'],
  ['photo', PHOTO, (parts) => part(parts, 'top')?.photo?.path === PHOTO.photo],
  ['years', { coaching_since: 2020 }, (parts) => fact(parts, '6 years of coaching')],
  ['clients', { clients_coached: 140 }, (parts) => fact(parts, '140+ clients coached')],
  ['reply', { reply_hours: 4 }, (parts) => fact(parts, 'Replies in about 4 hours')],
  ['specialties', { specialties: ['Fat loss'] }, (parts) => part(parts, 'specialties')?.items[0] === 'Fat loss'],
  ['about', { about: 'Simple plans.' }, (parts) => part(parts, 'about')?.text === 'Simple plans.'],
  ['approach', { approach: ['Small changes'] }, (parts) => part(parts, 'approach')?.lines[0] === 'Small changes'],
  ['certificates', {}, (parts) => part(parts, 'certificates')?.items.length === 1 && part(parts, 'checked') !== undefined],
  ['achievements', { achievements: [{ year: 2024, text: 'Champion' }, { year: null, text: 'First' }] }, (parts) => part(parts, 'achievements')?.dated.length === 1 && part(parts, 'achievements')?.undated.length === 1],
  ['languages', { languages: ['Hindi'] }, (parts) => part(parts, 'practical')?.languages[0] === 'Hindi'],
  ['availability', { availability: 'Mon to Sat' }, (parts) => part(parts, 'practical')?.availability === 'Mon to Sat'],
  ['whatsapp', { whatsapp: '+15550100123' }, (parts) => part(parts, 'whatsapp')?.url === 'https://wa.me/15550100123'],
  ['since', { with_dawnage_since: '2026-03-01' }, (parts) => part(parts, 'since')?.text === 'Coaching with Dawnage since March 2026'],
];
function fact(parts: ProfilePart[], sentence: string): boolean {
  return part(parts, 'fact')?.text === sentence || part(parts, 'facts')?.tiles.some((tile) => tile.label === sentence) === true;
}
const ORDER: ProfilePart['kind'][] = ['top', 'checked', 'fact', 'facts', 'specialties', 'about', 'approach', 'certificates', 'achievements', 'practical', 'whatsapp', 'since'];
/** Whether there is something to see in a part. */
const isEmpty = (one: ProfilePart): boolean => {
  switch (one.kind) {
    case 'facts': return one.tiles.length < 2 || one.tiles.length > 3 || one.tiles.some((tile) => !tile.value || !tile.caption || !tile.label);
    case 'fact': case 'about': case 'since': return !one.text;
    case 'specialties': case 'certificates': return one.items.length === 0;
    case 'approach': return one.lines.length === 0;
    case 'achievements': return one.dated.length + one.undated.length === 0;
    case 'practical': return one.languages.length === 0 && one.availability === null;
    case 'whatsapp': return !one.url;
    default: return false;
  }
};

test('every mix', () => {
  const checked = [certificate({ checked_at: '2026-11-12T12:00:00Z' })];
  for (let mix = 0; mix < 2 ** THINGS.length; mix += 1) {
    const there = THINGS.filter((_, i) => mix & (1 << i));
    const missing = THINGS.filter((_, i) => !(mix & (1 << i)));
    const { parts, opens } = view(Object.assign({}, ...there.map(([, fields]) => fields)), there.some(([name]) => name === 'certificates') ? checked : []);
    const kinds = parts.map((one) => one.kind);
    const name = there.map(([what]) => what).join(', ') || 'nothing';
    if (parts.some(isEmpty)) assert.fail(`${name}: an empty part in ${JSON.stringify(parts)}`);
    if (new Set(kinds).size !== kinds.length || kinds.join() !== ORDER.filter((kind) => kinds.includes(kind)).join()) assert.fail(`${name}: ${kinds}`);
    for (const [what, , shows] of there) if (!shows(parts)) assert.fail(`${name}: ${what} is missing`);
    for (const [what, , shows] of missing) if (shows(parts)) assert.fail(`${name}: ${what} is there`);
    if (opens !== (mix !== 0)) assert.fail(`${name}: opens is ${opens}`);
  }
});

test('one, two and three facts', () => {
  assert.deepEqual(part(view({ coaching_since: 2020 }).parts, 'fact'), { kind: 'fact', text: '6 years of coaching' });
  const three = part(view({ coaching_since: 2020, clients_coached: 140, reply_hours: 4 }).parts, 'facts')!;
  assert.deepEqual(three.tiles, [
    { value: '6 yrs', caption: 'coaching', label: '6 years of coaching' },
    { value: '140+', caption: 'clients', label: '140+ clients coached' },
    { value: '~4 hrs', caption: 'Replies in', label: 'Replies in about 4 hours' },
  ]);
  assert.deepEqual(part(view({ clients_coached: 140, reply_hours: 4 }).parts, 'facts')!.tiles, three.tiles.slice(1));
  const replies = REPLY_HOURS.map((reply_hours) => [part(view({ reply_hours }).parts, 'fact')!.text, part(view({ reply_hours, clients_coached: 5 }).parts, 'facts')!.tiles[1].value]);
  assert.deepEqual(replies, [['Replies in about 1 hour', '~1 hr'], ['Replies in about 4 hours', '~4 hrs'], ['Replies in about 12 hours', '~12 hrs'], ['Replies in about 1 day', '~1 day'], ['Replies in about 2 days', '~2 days']]);
  assert.equal(part(view({ reply_hours: 7 }).parts, 'fact'), undefined, 'a time this version doesn’t know');
});

test('this year, last year, and a year to come', () => {
  assert.equal(part(view({ coaching_since: 2026 }).parts, 'fact')!.text, 'Coaching since 2026');
  assert.deepEqual(part(view({ coaching_since: 2026, clients_coached: 12 }).parts, 'facts')!.tiles[0], { value: '2026', caption: 'coaching since', label: 'Coaching since 2026' });
  assert.equal(part(view({ coaching_since: 2030 }).parts, 'fact')!.text, 'Coaching since 2026');
  assert.equal(part(view({ coaching_since: 2025 }).parts, 'fact')!.text, '1 year of coaching');
  assert.equal(part(view({ coaching_since: 2025, clients_coached: 12 }).parts, 'facts')!.tiles[0].value, '1 yr');
  assert.equal(part(view({ with_dawnage_since: '2027-05-01' }).parts, 'since')!.text, 'Coaching with Dawnage since December 2026');
});

test('9 and 10 clients', () => {
  const words = (clients_coached: number) => [part(view({ clients_coached }).parts, 'fact')?.text, part(view({ clients_coached, reply_hours: 1 }).parts, 'facts')?.tiles[0]];
  assert.deepEqual(words(9), ['9 clients coached', { value: '9', caption: 'clients', label: '9 clients coached' }]);
  assert.deepEqual(words(10), ['10+ clients coached', { value: '10+', caption: 'clients', label: '10+ clients coached' }]);
  assert.deepEqual(words(1), ['1 client coached', { value: '1', caption: 'client', label: '1 client coached' }]);
  assert.equal(words(12500)[0], '12,500+ clients coached');
  assert.equal(part(view({ clients_coached: 0 }).parts, 'fact'), undefined);
});

test('three of four certificates checked: each has its date, and the line for all of them isn’t there', () => {
  const list = ['A', 'B', 'C', 'D'].map((name) => certificate({ name, checked_at: name === 'B' ? null : '2026-11-12T12:00:00Z' }));
  const { parts } = view(null, list);
  assert.equal(part(parts, 'checked'), undefined);
  assert.deepEqual(part(parts, 'certificates')!.items.map((item) => item.checked), ['12 Nov 2026', null, '12 Nov 2026', '12 Nov 2026']);
  assert.ok(part(view(null, list.filter((one) => one.checked_at)).parts, 'checked'));
  // One that can't be shown doesn't count.
  assert.ok(part(view(null, [list[0], certificate({ name: ' ' })]).parts, 'checked'));
});

test('certificates: the newest first, then by name, and only what is there', () => {
  const list = [
    certificate({ name: 'Zumba' }), certificate({ name: 'First aid', year: 2019, issuer: 'Red Cross' }), certificate({ name: 'Anatomy' }), certificate({ name: 'Nutrition', year: 2024 }), certificate({ name: 'Barbell', year: 2019 }),
  ];
  const items = part(view(null, list).parts, 'certificates')!.items;
  assert.deepEqual(items.map((item) => [item.name, item.detail]), [['Nutrition', '2024'], ['Barbell', '2019'], ['First aid', 'Red Cross · 2019'], ['Anatomy', null], ['Zumba', null]]);
  assert.deepEqual(items[3], { id: list[2].id, name: 'Anatomy', detail: null, checked: null, credentialId: null, picture: null, opens: false });
  const opens = (over: Partial<CoachCertificate>) => part(view(null, [certificate(over)]).parts, 'certificates')!.items[0].opens;
  assert.deepEqual([opens({ picture: 'x.jpg' }), opens({ credential_id: 'ID-1' }), opens({ credential_id: ' ' }), opens({ issuer: 'Red Cross', year: 2020, checked_at: '2026-11-12T12:00:00Z' })], [true, true, false, false]);
});

test('achievements: those with a year newest first, then the others as they were typed', () => {
  const achievements = [{ year: null, text: 'Zeta' }, { year: 2020, text: 'Old' }, { year: 2024, text: 'New' }, { year: null, text: 'Alpha' }, { year: 2024, text: 'New too' }, { year: 2024, text: 'new' }];
  assert.deepEqual(part(view({ achievements }).parts, 'achievements'), {
    kind: 'achievements', dated: [{ year: 2024, text: 'New' }, { year: 2024, text: 'New too' }, { year: 2020, text: 'Old' }], undated: ['Zeta', 'Alpha'],
  });
});

test('tidying: spaces at the ends, empty lines, and the same thing twice', () => {
  assert.equal(tidyText('  Simple plans.  \r\n\r\n\r\n\r\n Steady progress.\t\n\n'), 'Simple plans.\n\nSteady progress.');
  assert.equal(tidyText('One\nTwo'), 'One\nTwo');
  assert.equal(tidyText('two  spaces  inside'), 'two  spaces  inside');
  assert.equal(tidyText('One\n\u200b\n \n\u00a0\nTwo'), 'One\n\nTwo', 'lines that only look empty');
  for (const nothing of ['', ' ', '\n\t\r\n', '\u200b', '\u00a0\u2060\ufeff', '\u200d\u200c', '\u3164', '\u2800', '\u0000']) assert.equal(tidyText(nothing), null, JSON.stringify(nothing));
  assert.equal(tidyText('a\u0000b'), 'ab', 'the one character a database can’t keep');
  assert.deepEqual(tidyLines([' Strength ', '', 'strength', 'Fat loss', '\u200b', 'STRENGTH']), ['Strength', 'Fat loss']);
});

test('other scripts and emoji are stored as typed, and counted as the database counts them', () => {
  // Malayalam and Hindi, a Malayalam letter written with a joiner at its end, and a family of joined emoji.
  for (const text of ['കരുത്ത്', 'शक्ति', 'അവന്\u200d', 'क्\u200dष', '👨‍👩‍👧‍👦', '🏋🏽‍♀️ Strength']) assert.equal(tidyText(text), text);
  assert.equal(textLength('👨‍👩‍👧‍👦'), 7);
  assert.equal(textLength('कोच'), 3);
  assert.equal(textLength('🏋'), 1);
  assert.deepEqual(tidyLines(['മലയാളം', 'हिन्दी', 'മലയാളം']), ['മലയാളം', 'हिन्दी']);
});

test('phoneNumber: with its country code, whatever stands between the digits', () => {
  for (const text of ['+91 98765 43210', '+91-98765-43210', '+91 (98765) 43210', '0091 98765 43210', ' +919876543210 ', '\u202a+91\u00a098765\u00a043210\u202c', '+91.98765.43210']) assert.equal(phoneNumber(text), '+919876543210', text);
  assert.equal(phoneNumber('+44 (0)20 7946 0958'), '+442079460958', 'the 0 that is only dialled at home');
  for (const text of ['98765 43210', '+91 12', '', '+', '+0 98765 43210', '+91 98765 43210 98765', '+91 98765 4321O', '09876543210', 'Riya']) assert.equal(phoneNumber(text), null, text);
});

test('the limits are those of the design and of migration 25', () => {
  assert.deepEqual(LIMITS, { title: 60, about: 1000, availability: 60, specialties: [8, 30], approach: [5, 80], languages: [8, 30], achievements: [10, 100], certificates: 12, certificate: 100, issuer: 100, credentialId: 60 });
});
