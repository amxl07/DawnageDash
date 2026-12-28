/** "My profile": a coach, or an admin for a coach, fills in what clients will see. The form, its pictures, saving, and two people at once. */
import { expect, test, type Page, type Route } from '@playwright/test';
import type { FakeFile } from './fake-coach-profiles';
import { fakeSupabase, type FakeFaults, type FakeWrite } from './fake-supabase';
import { ADMIN_ID, ASHA_ID, COACH_ID, NOW, OTHER_COACH_IDS, RIYA_CERTIFICATES, RIYA_PROFILE, authSession, type Row } from './fixtures';
import { pageErrors } from './page-errors';
import { CORNERS, draw, fromPhone, look } from './pictures';

const MINE = '/coach/profile';
const OF = (id: string) => `/admin/coaches/${id}/profile`;
const [DEV, MEERA] = OTHER_COACH_IDS;

let errors: string[];
let writes: FakeWrite[];
let tables: Record<string, Row[]>;
let faults: FakeFaults;
let files: Map<string, FakeFile>;

/** Signs in and opens a page. `data` changes this page's copy of the sample data first. */
async function open(page: Page, role: 'coach' | 'admin', path: string, data?: () => void) {
  errors = await pageErrors(page);
  await page.clock.setFixedTime(NOW);
  ({ writes, tables, faults, files } = await fakeSupabase(page, role));
  await page.addInitScript((session) => localStorage.setItem('sb-preview-auth-token', JSON.stringify(session)), authSession(role));
  data?.();
  await page.goto(path);
}
test.afterEach(() => { expect(errors, 'page errors').toEqual([]); });

const nothingYet = () => { tables.coach_profiles = []; tables.coach_certificates = []; };
const main = (page: Page) => page.getByRole('main');
/** A card has the name of its field in one case, so only what can be filled in counts. */
const field = (page: Page, label: string) => main(page).getByLabel(label, { exact: true }).and(page.locator('input, textarea, select'));
const button = (page: Page, name: string | RegExp) => main(page).getByRole('button', { name, exact: typeof name === 'string' });
const save = (page: Page) => button(page, 'Save').click();
const said = (page: Page, words: string | RegExp) => expect(page.getByRole('region', { name: /Notifications/ }).getByText(words).first()).toBeVisible();
const saved = (page: Page) => said(page, 'Profile saved');
const profileOf = (id: string) => tables.coach_profiles.find((row) => row.coach_id === id);
/** What was written, in order: "POST coach_media photo", "PATCH coach_profiles". */
const written = () => writes.map(({ method, table, body }) => [method, table, ...(table === 'coach_media' ? [body].flat().map((path) => /\/(\w+)-/.exec(String(path))?.[1]) : [])].join(' '));
const rowWrites = () => writes.filter((write) => write.table === 'coach_profiles');
const choose = (page: Page, buffer: Buffer, name = 'photo.jpg', mimeType = 'image/jpeg') => main(page).locator('input[type="file"]').first().setInputFiles({ name, mimeType, buffer });
const face = (page: Page) => main(page).getByRole('slider', { name: 'The face in the photo' });
const EMPTY = {
  title: null, photo: null, photo_small: null, face_x: null, face_y: null, coaching_since: null, clients_coached: null, reply_hours: null,
  specialties: [], about: null, approach: [], achievements: [], languages: [], availability: null, whatsapp: null, with_dawnage_since: null,
};
/** Somebody else saves the profile while the page is open. */
const meanwhile = (coachId: string, change: Row, by: string) => {
  const was = profileOf(coachId);
  const row = was ? { ...was, ...change, revision: Number(was.revision) + 1, updated_by: by } : { coach_id: coachId, ...EMPTY, ...change, revision: 1, updated_by: by };
  tables.coach_profiles = [...tables.coach_profiles.filter((one) => one.coach_id !== coachId), row];
};
/** Reads of a table don't arrive, until the returned call. */
async function failing(page: Page, table: string) {
  const match = (url: URL) => url.hostname === 'preview.invalid' && url.pathname === `/rest/v1/${table}`;
  const answer = (route: Route) => (route.request().method() === 'GET' ? route.abort('failed') : route.fallback());
  await page.route(match, answer);
  return () => page.unroute(match, answer);
}
/** The pictures the sample data has. */
const STORED = 4;

for (const width of [1440, 390]) {
  test.describe(`at ${width}`, () => {
    test.use({ viewport: { width, height: width === 1440 ? 900 : 844 }, hasTouch: width === 390 });

    test('a coach fills in everything, saves, and finds it again', async ({ page }) => {
      await open(page, 'coach', '/coach/today', nothingYet);
      await page.getByRole('button', { name: 'Account menu' }).click();
      await page.getByRole('menuitem', { name: 'My profile' }).click();
      await expect(page).toHaveURL(new RegExp(`${MINE}$`));
      await expect(main(page).getByRole('heading', { level: 1, name: 'My profile' })).toBeVisible();
      await expect(main(page)).toContainText('Clients can\'t see profiles yet. What you save now is there when they can.');

      await choose(page, await draw(page, { width: 800, height: 1000 }));
      await expect(face(page)).toBeVisible();
      await field(page, 'Title').fill('  Strength coach ');
      await field(page, 'About').fill('I start with what you eat.\n\n\n\nThen we lift.  ');
      await field(page, 'Coaching since').fill('2020');
      await field(page, 'Clients coached').fill('1,240+');
      await field(page, 'Replies within').selectOption('4 hours');
      await field(page, 'Month').selectOption('March');
      await field(page, 'Year').selectOption('2025');
      await field(page, 'Specialty 1').fill('Fat loss');
      await field(page, 'Specialty 1').press('Enter');
      await expect(field(page, 'Specialty 2')).toBeFocused();
      await field(page, 'Specialty 2').fill('ശക്തി 💪');
      await field(page, 'Point 1').fill('One change a week');
      await field(page, 'Achievement 1').fill('First in the state');
      await field(page, 'Year of achievement 1').fill('2023');
      await button(page, 'Add an achievement').click();
      await expect(field(page, 'Achievement 2')).toBeFocused();
      await field(page, 'Achievement 2').fill('Twelve half marathons');
      await field(page, 'Language 1').fill('Malayalam');
      await field(page, 'Availability').fill('Mon–Sat, 7 am – 8 pm');
      await field(page, 'WhatsApp number').fill('+91 98000 00000');
      expect(writes).toEqual([]);
      await save(page);
      await saved(page);

      expect(written().slice(0, 2).sort()).toEqual(['POST coach_media photo', 'POST coach_media small']);   // both at once, before the row
      expect(written().slice(2)).toEqual(['POST coach_profiles']);
      const { photo, photo_small, face_x, face_y, ...rest } = rowWrites()[0].body as Row;
      expect(rest).toEqual({
        coach_id: COACH_ID, title: 'Strength coach', coaching_since: 2020, clients_coached: 1240, reply_hours: 4, specialties: ['Fat loss', 'ശക്തി 💪'],
        about: 'I start with what you eat.\n\nThen we lift.', approach: ['One change a week'],
        achievements: [{ year: 2023, text: 'First in the state' }, { year: null, text: 'Twelve half marathons' }], languages: ['Malayalam'],
        availability: 'Mon–Sat, 7 am – 8 pm', whatsapp: '+919800000000', with_dawnage_since: '2025-03-01',
      });
      expect(files.has(String(photo)) && files.has(String(photo_small))).toBe(true);
      expect([typeof face_x, typeof face_y]).toEqual(['number', 'number']);

      await page.reload();
      await expect(field(page, 'Title')).toHaveValue('Strength coach');
      await expect(field(page, 'About')).toHaveValue('I start with what you eat.\n\nThen we lift.');
      await expect(field(page, 'Clients coached')).toHaveValue('1240');
      await expect(field(page, 'Replies within')).toHaveValue('4');
      await expect(field(page, 'Month')).toHaveValue('3');
      await expect(field(page, 'Year')).toHaveValue('2025');
      await expect(field(page, 'Specialty 2')).toHaveValue('ശക്തി 💪');
      await expect(field(page, 'Year of achievement 1')).toHaveValue('2023');
      await expect(field(page, 'WhatsApp number')).toHaveValue('+919800000000');
      await expect(main(page).getByRole('img', { name: 'Your photo' })).toBeVisible();
      await expect(button(page, 'Remove photo')).toBeVisible();
    });

    test('only a title', async ({ page }) => {
      await open(page, 'coach', MINE, nothingYet);
      await field(page, 'Title').fill('Running coach');
      await save(page);
      await saved(page);
      expect(rowWrites().map((write) => write.body)).toEqual([{ coach_id: COACH_ID, ...EMPTY, title: 'Running coach' }]);
      // Changed again without a reload: the second save knows the first.
      await field(page, 'Title').fill('Running and mobility coach');
      await save(page);
      await expect.poll(() => profileOf(COACH_ID)).toMatchObject({ title: 'Running and mobility coach', revision: 2 });
    });

    test('a full profile is emptied, and its pictures are deleted', async ({ page }) => {
      await open(page, 'coach', MINE);
      const { photo, photo_small } = RIYA_PROFILE;
      await expect(main(page).getByRole('img', { name: 'Your photo' })).toBeVisible();
      await button(page, 'Remove photo').click();
      await expect(button(page, 'Choose a photo')).toBeFocused();
      for (const label of ['Title', 'About', 'Coaching since', 'Clients coached', 'Availability', 'WhatsApp number']) await field(page, label).fill('');
      await field(page, 'Replies within').selectOption('');
      await field(page, 'Month').selectOption('');
      await field(page, 'Year').selectOption('');
      for (const line of [/^Remove (Fat loss|Strength|Women|Running base)/, /^Remove (One small|Food you|Every set)/, /^Remove (Dawnage coach|State power|Ran twelve)/, /^Remove (English|Hindi|Malayalam)/]) {
        while (await button(page, line).count()) await button(page, line).first().click();
      }
      await save(page);
      await saved(page);
      expect(rowWrites().map((write) => [write.method, write.body])).toEqual([['PATCH', EMPTY]]);
      await expect.poll(() => [files.has(String(photo)), files.has(String(photo_small))]).toEqual([false, false]);
      expect(written()).toEqual(['PATCH coach_profiles', 'DELETE coach_media photo small']);
    });

    test('blank lines and spaces are no change, and aren’t stored', async ({ page }) => {
      await open(page, 'coach', MINE, () => { tables.coach_profiles = [{ ...RIYA_PROFILE, ...EMPTY, title: 'Running coach', languages: ['Hindi'] }]; });
      await field(page, 'Title').fill('  Running coach ');
      await field(page, 'About').fill(' \n \n');
      await button(page, 'Add a language').click();
      await field(page, 'Language 2').fill('   ');
      await field(page, 'Specialty 1').fill('\u200b ');
      await save(page);
      await expect(main(page).getByRole('status').filter({ hasText: 'Nothing has changed' })).toBeVisible();
      expect(writes).toEqual([]);
      await field(page, 'Language 2').fill('  English ');
      await button(page, 'Add a language').click();
      await field(page, 'Language 3').fill('hindi');   // there already
      await save(page);
      await saved(page);
      expect(rowWrites()[0].body).toEqual({ ...EMPTY, title: 'Running coach', languages: ['Hindi', 'English'] });
      await expect(main(page).getByLabel(/^Language \d$/)).toHaveCount(2);   // the form shows what is stored
    });

    test('each limit is said when it is near, and what is wrong at its field', async ({ page }) => {
      await open(page, 'coach', MINE, nothingYet);
      await field(page, 'Title').fill('x'.repeat(40));
      await expect(main(page)).not.toContainText(/characters? (left|too many)/);
      await field(page, 'Title').fill('💪'.repeat(57));
      await expect(field(page, 'Title')).toHaveAccessibleDescription('3 characters left');
      await field(page, 'Title').fill('x'.repeat(61));
      await expect(field(page, 'Title')).toHaveAccessibleDescription('1 character too many');
      await field(page, 'About').fill('a'.repeat(1012));
      await expect(field(page, 'About')).toHaveAccessibleDescription('12 characters too many');
      await field(page, 'Specialty 1').fill('s'.repeat(32));
      await expect(field(page, 'Specialty 1')).toHaveAccessibleDescription('2 characters too many');
      // What isn't finished yet isn't called wrong before Save.
      await field(page, 'Coaching since').fill('20');
      await field(page, 'Clients coached').fill('many');
      await field(page, 'WhatsApp number').fill('98000 00000');
      await field(page, 'Month').selectOption('March');
      await field(page, 'Year of achievement 1').fill('2023');
      await expect(main(page)).not.toContainText('Give');
      await save(page);
      await expect(field(page, 'Title')).toBeFocused();
      await expect(field(page, 'Coaching since')).toHaveAccessibleDescription('Give a year from 1950 to 2026');
      await expect(field(page, 'Clients coached')).toHaveAccessibleDescription('Give a whole number from 1 to 99,999');
      await expect(field(page, 'WhatsApp number')).toHaveAccessibleDescription('Start with + and the country code');
      await expect(field(page, 'Year')).toHaveAccessibleDescription('Choose the year too');
      await expect(field(page, 'Achievement 1')).toHaveAccessibleDescription('Say what it was');
      expect(writes).toEqual([]);

      for (let n = 1; n <= 8; n++) {
        await field(page, `Specialty ${n}`).fill(`Specialty no. ${n}`);
        if (n < 8) await button(page, 'Add a specialty').click();
      }
      await expect(button(page, 'Add a specialty')).toHaveCount(0);
      await expect(main(page).getByRole('group', { name: 'Specialties' })).toContainText('8 is the most.');
      await field(page, 'Specialty 8').press('Enter');
      await expect(field(page, 'Specialty 9')).toHaveCount(0);

      await field(page, 'Title').fill('Coach');
      await field(page, 'About').fill('a'.repeat(1000));
      await field(page, 'Coaching since').fill('2026');
      await field(page, 'Clients coached').fill('99999');
      await field(page, 'WhatsApp number').fill('0091 (0)98000-00000');
      await field(page, 'Year').selectOption('2024');
      await field(page, 'Achievement 1').fill('é'.repeat(100));
      await save(page);
      await saved(page);
      expect(profileOf(COACH_ID)).toMatchObject({ coaching_since: 2026, clients_coached: 99999, whatsapp: '+919800000000', with_dawnage_since: '2024-03-01' });
    });

    test('an insert that finds a row already there', async ({ page }) => {
      await open(page, 'coach', MINE, nothingYet);
      await choose(page, await draw(page, { width: 400, height: 500 }));
      await field(page, 'Title').fill('Mine');
      await expect(face(page)).toBeVisible();
      meanwhile(COACH_ID, { title: 'An admin was first' }, ADMIN_ID);
      await save(page);
      await expect(main(page).getByRole('alert')).toContainText('An admin changed this profile meanwhile. Nothing was overwritten.');
      await expect(field(page, 'Title')).toHaveValue('Mine');
      expect(profileOf(COACH_ID)?.title).toBe('An admin was first');
      await expect.poll(() => files.size, 'the new pictures are deleted').toBe(STORED);
    });

    test('somebody else saved', async ({ page }) => {
      await open(page, 'coach', MINE);
      await field(page, 'Title').fill('What I typed');
      await field(page, 'About').fill('A long text I don\'t want to lose');
      meanwhile(COACH_ID, { title: 'What the admin saved' }, ADMIN_ID);
      await save(page);
      const alert = main(page).getByRole('alert');
      await expect(alert).toContainText('An admin changed this profile meanwhile. Nothing was overwritten.');
      expect(profileOf(COACH_ID)).toMatchObject({ title: 'What the admin saved', revision: 4 });
      await expect(field(page, 'About')).toHaveValue('A long text I don\'t want to lose');

      // Taking the newer one loses what was typed, so it asks.
      await alert.getByRole('button', { name: 'Load the newer one' }).click();
      const question = page.getByRole('alertdialog');
      await expect(question).toContainText('What you typed here is lost.');
      await question.getByRole('button', { name: 'Keep what I typed' }).click();
      await expect(alert.getByRole('button', { name: 'Load the newer one' })).toBeFocused();
      await expect(field(page, 'Title')).toHaveValue('What I typed');
      await alert.getByRole('button', { name: 'Load the newer one' }).click();
      await question.getByRole('button', { name: 'Load the newer one' }).click();
      await expect(field(page, 'Title')).toHaveValue('What the admin saved');
      await expect(field(page, 'About')).toHaveValue(String(RIYA_PROFILE.about));
      await expect(alert).toHaveCount(0);
      await field(page, 'Title').fill('Both of us');
      await save(page);
      await saved(page);
      expect(profileOf(COACH_ID)).toMatchObject({ title: 'Both of us', revision: 5 });
    });

    test('a lost answer: it was saved, and is not called failed', async ({ page }) => {
      await open(page, 'coach', MINE);
      await choose(page, await draw(page, { width: 400, height: 500 }));
      await expect(face(page)).toBeVisible();
      await field(page, 'Title').fill('Saved after all');
      faults.loseAnswer = 'coach_profiles';
      await save(page);
      await saved(page);
      await expect(main(page).getByRole('alert')).toHaveCount(0);
      const row = profileOf(COACH_ID)!;
      expect(row).toMatchObject({ title: 'Saved after all', revision: 4 });
      expect(files.has(String(row.photo)) && files.has(String(row.photo_small))).toBe(true);
      await expect.poll(() => files.has(String(RIYA_PROFILE.photo))).toBe(false);
    });

    test('leaving asks only when something would be lost', async ({ page }) => {
      await open(page, 'coach', MINE);
      const away = async () => {
        if (width === 390) await page.getByRole('button', { name: 'Open menu' }).click();
        await page.getByRole('link', { name: 'Today' }).first().click();
      };
      await expect(field(page, 'Title')).toHaveValue('Strength & nutrition coach');
      await field(page, 'Title').fill('Another title');
      await field(page, 'Title').fill('Strength & nutrition coach ');   // as it was
      await away();
      await expect(page).toHaveURL(/\/coach\/today$/);
      await page.goBack();
      await field(page, 'Title').fill('Another title');
      await away();
      const question = page.getByRole('alertdialog', { name: 'Leave without saving?' });
      await question.getByRole('button', { name: 'Keep editing' }).click();
      await expect(question).toHaveCount(0);
      if (width === 390) await page.keyboard.press('Escape');   // the menu, from which it was asked
      await expect(field(page, 'Title')).toHaveValue('Another title');
      await expect(page).toHaveURL(new RegExp(`${MINE}$`));
      await away();
      await question.getByRole('button', { name: 'Leave without saving' }).click();
      await expect(page).toHaveURL(/\/coach\/today$/);
      expect(writes.filter((write) => write.table !== 'notifications')).toEqual([]);
    });
  });
}

test.describe('what goes wrong', () => {
  test('a failed upload keeps the form and the old photo', async ({ page }) => {
    await open(page, 'coach', MINE);
    await choose(page, await draw(page, { width: 400, height: 500 }));
    await expect(face(page)).toBeVisible();
    await field(page, 'Title').fill('Typed');
    faults.upload = 'refuse';
    await save(page);
    await expect(main(page).getByRole('alert')).toContainText('Couldn\'t save your profile. Everything you typed is still here.');
    await expect(field(page, 'Title')).toHaveValue('Typed');
    expect(rowWrites()).toEqual([]);
    expect(profileOf(COACH_ID)).toEqual(RIYA_PROFILE);
    expect(files.has(String(RIYA_PROFILE.photo))).toBe(true);
    delete faults.upload;
    await save(page);
    await saved(page);
    await expect(main(page).getByRole('alert')).toHaveCount(0);
    expect(profileOf(COACH_ID)?.title).toBe('Typed');
  });

  test('an upload that was stored and whose answer got lost: the next try uses it', async ({ page }) => {
    await open(page, 'coach', MINE, nothingYet);
    await choose(page, await draw(page, { width: 400, height: 500 }));
    await expect(face(page)).toBeVisible();
    faults.upload = 'lose';
    await page.route('**/storage/v1/object/coach_media', (route) => (route.request().method() === 'DELETE' ? route.abort('failed') : route.fallback()));   // it can't be cleaned up either
    await save(page);
    await expect(main(page).getByRole('alert')).toContainText('Couldn\'t save your profile');
    delete faults.upload;
    await save(page);
    await saved(page);
    const row = profileOf(COACH_ID)!;
    expect(files.has(String(row.photo)) && files.has(String(row.photo_small))).toBe(true);
    expect(files.size).toBe(STORED + 2);
  });

  test('a row the database refuses: the new pictures are deleted, the old ones stay', async ({ page }) => {
    await open(page, 'coach', MINE);
    const before = Array.from(files.keys()).sort();
    await choose(page, await draw(page, { width: 400, height: 500 }));
    await expect(face(page)).toBeVisible();
    await page.route('**/rest/v1/coach_profiles?*', (route) => (route.request().method() === 'PATCH'
      ? route.fulfill({ status: 400, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ code: '23514', message: 'violates check constraint' }) }) : route.fallback()));
    await save(page);
    await expect(main(page).getByRole('alert')).toContainText('Couldn\'t save your profile');
    await expect.poll(() => Array.from(files.keys()).sort()).toEqual(before);
    await expect(face(page)).toBeVisible();   // the chosen picture is still in the form
  });

  test('saved, but neither the answer nor a second look arrives: Save again finds it, and nobody else is blamed', async ({ page }) => {
    await open(page, 'coach', MINE);
    await choose(page, await draw(page, { width: 400, height: 500 }));
    await expect(face(page)).toBeVisible();
    await field(page, 'Title').fill('Typed once');
    faults.loseAnswer = 'coach_profiles';
    const again = await failing(page, 'coach_profiles');
    await save(page);
    await expect(main(page).getByRole('alert')).toContainText('Couldn\'t save your profile');
    await again();
    await save(page);
    await saved(page);
    await expect(main(page).getByRole('alert')).toHaveCount(0);
    const row = profileOf(COACH_ID)!;
    expect(row).toMatchObject({ title: 'Typed once', revision: 4 });
    expect(files.has(String(row.photo)) && files.has(String(row.photo_small))).toBe(true);
    await expect.poll(() => files.size).toBe(STORED);   // the new two in place of the old two
  });

  test('a save that never arrived is said, and Save works once the connection is back', async ({ page }) => {
    await open(page, 'coach', MINE);
    await field(page, 'Title').fill('Typed');
    const patch = '**/rest/v1/coach_profiles?*';
    const drop = (route: Route) => (route.request().method() === 'PATCH' ? route.abort('failed') : route.fallback());
    await page.route(patch, drop);
    await save(page);
    await expect(main(page).getByRole('alert')).toContainText('Everything you typed is still here. Check your connection and try again.');
    await expect(button(page, 'Save')).toBeFocused();
    await page.unroute(patch, drop);
    await save(page);
    await saved(page);
    expect(profileOf(COACH_ID)).toMatchObject({ title: 'Typed', revision: 4 });
  });

  for (const table of ['coach_profiles', 'users', 'coach_certificates']) {
    test(`a failed read of ${table} shows Retry, and never an empty form`, async ({ page }) => {
      await open(page, 'admin', '/admin/problems');
      const again = await failing(page, table);
      await page.evaluate((path) => { history.pushState(null, '', path); }, OF(COACH_ID));
      await expect(main(page).getByRole('alert')).toContainText('Couldn\'t load the profile');
      await expect(main(page).getByRole('textbox')).toHaveCount(0);
      await expect(button(page, 'Save')).toHaveCount(0);
      await again();
      await button(page, 'Retry').click();
      await expect(field(page, 'Title')).toHaveValue('Strength & nutrition coach');
    });
  }

  test('a newer profile is shown when nothing was typed yet', async ({ page }) => {
    await open(page, 'coach', MINE);
    await expect(field(page, 'Title')).toHaveValue('Strength & nutrition coach');
    meanwhile(COACH_ID, { title: 'From another device' }, COACH_ID);
    const comeBack = () => page.evaluate(() => { window.dispatchEvent(new Event('visibilitychange')); });
    await comeBack();
    await expect(field(page, 'Title')).toHaveValue('From another device');
    await field(page, 'Title').fill('Typed here');
    meanwhile(COACH_ID, { title: 'And again from there' }, COACH_ID);
    const read = page.waitForResponse(/rest\/v1\/coach_profiles/);
    await comeBack();
    await read;
    await expect(field(page, 'Title')).toHaveValue('Typed here');
    await save(page);
    await expect(main(page).getByRole('alert')).toContainText('You changed this profile meanwhile. Nothing was overwritten.');
    await expect(field(page, 'Title')).toHaveValue('Typed here');
  });
});

test.describe('the number of the account', () => {
  const button1 = 'Use the number of my account';
  test('is in the profile only after the coach took it over and saved', async ({ page }) => {
    await open(page, 'coach', MINE, nothingYet);
    await expect(field(page, 'WhatsApp number')).toHaveValue('');
    await field(page, 'Title').fill('Coach');
    await save(page);
    await saved(page);
    expect(profileOf(COACH_ID)?.whatsapp).toBeNull();
    await button(page, button1).click();
    await expect(field(page, 'WhatsApp number')).toHaveValue('+919800000000');
    await expect(field(page, 'WhatsApp number')).toBeFocused();
    await expect(button(page, button1)).toHaveCount(0);
    expect(profileOf(COACH_ID)?.whatsapp).toBeNull();
    await save(page);
    await expect.poll(() => profileOf(COACH_ID)?.whatsapp).toBe('+919800000000');
  });
  test('an admin reads whose number it is, and an account without one offers nothing', async ({ page }) => {
    await open(page, 'admin', OF(MEERA));
    await expect(button(page, 'Use the number of Meera Joshi’s account')).toBeVisible();
    tables.users = tables.users.map((user) => (user.id === MEERA ? { ...user, phone_number: null } : user));
    await page.reload();
    await expect(field(page, 'WhatsApp number')).toBeVisible();
    await expect(button(page, /^Use the number/)).toHaveCount(0);
  });
});

test.describe('who opens it', () => {
  test('an admin fills it in for a coach', async ({ page }) => {
    await open(page, 'admin', OF(DEV));
    await expect(main(page).getByRole('heading', { level: 1, name: 'Dev Patel' })).toBeVisible();
    await field(page, 'Availability').fill('Evenings');
    await save(page);
    await saved(page);
    expect(profileOf(DEV)).toMatchObject({ title: 'Running coach', availability: 'Evenings', revision: 2, updated_by: ADMIN_ID });
    await field(page, 'Availability').fill('Mornings');
    meanwhile(DEV, { title: 'Dev was here' }, DEV);
    await save(page);
    await expect(main(page).getByRole('alert')).toContainText('Dev Patel changed this profile meanwhile. Nothing was overwritten.');
    await main(page).getByRole('link', { name: 'Coaches' }).click();
    await page.getByRole('button', { name: 'Leave without saving' }).click();
    await expect(page).toHaveURL(/\/admin\/coaches$/);
  });
  test('an admin who views as a coach is sent to that coach’s', async ({ page }) => {
    await page.addInitScript((id) => sessionStorage.setItem('dawnage_viewed_coach_id', id), DEV);
    await open(page, 'admin', MINE);
    await expect(page).toHaveURL(new RegExp(`${OF(DEV)}$`));
    await expect(field(page, 'Title')).toHaveValue('Running coach');
  });
  test('an admin without a coach goes to Coaches, and a coach to Today', async ({ page }) => {
    await open(page, 'admin', MINE);
    await expect(page).toHaveURL(/\/admin\/coaches$/);
  });
  test('a coach doesn’t open the admin’s address', async ({ page }) => {
    await open(page, 'coach', OF(DEV));
    await expect(page).toHaveURL(/\/coach\/today$/);
  });
  for (const [who, id] of [['nobody', '00000000-0000-4000-0001-000000000999'], ['a client', ASHA_ID], ['no id at all', 'riya']]) {
    test(`an address of ${who}`, async ({ page }) => {
      await open(page, 'admin', OF(id));
      await expect(main(page)).toContainText('This coach wasn\'t found');
      await expect(main(page).getByRole('textbox')).toHaveCount(0);
      await main(page).getByRole('link', { name: 'Coaches' }).click();
      await expect(page).toHaveURL(/\/admin\/coaches$/);
    });
  }
  test('an admin has no "My profile" in the menu', async ({ page }) => {
    await open(page, 'admin', '/admin/problems');
    await page.getByRole('button', { name: 'Account menu' }).click();
    await expect(page.getByRole('menuitem', { name: 'Sign out' })).toBeVisible();
    await expect(page.getByRole('menuitem', { name: 'My profile' })).toHaveCount(0);
  });
});

test('the form by keyboard alone', async ({ page }) => {
  await open(page, 'coach', MINE, nothingYet);
  await choose(page, await draw(page, { width: 400, height: 500 }));
  await expect(face(page)).toBeVisible();
  await page.getByRole('button', { name: 'Account menu' }).focus();
  /** Tab until the thing has the focus: it can be reached, and in this order. */
  const tabTo = async (target: ReturnType<typeof field>, key = 'Tab') => {
    for (let i = 0; i < 25; i++) {
      if (await target.evaluate((el) => el === document.activeElement).catch(() => false)) return;
      await page.keyboard.press(key);
    }
    await expect(target).toBeFocused();
  };
  await tabTo(face(page));
  await expect(face(page)).toHaveAttribute('aria-valuetext', '50% from the left, 35% from the top');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowUp');
  await expect(face(page)).toHaveAttribute('aria-valuetext', '54% from the left, 33% from the top');
  for (let i = 0; i < 30; i++) await page.keyboard.press('ArrowLeft');
  await expect(face(page)).toHaveAttribute('aria-valuetext', '0% from the left, 33% from the top');
  await tabTo(main(page).getByRole('slider', { name: 'Small picture' }));
  await page.keyboard.press('ArrowLeft');
  await tabTo(field(page, 'Title'));
  await page.keyboard.type('Coach');
  await tabTo(field(page, 'About'));
  await page.keyboard.type('Hello');
  await tabTo(field(page, 'Replies within'));
  await page.keyboard.type('1 d');
  await tabTo(field(page, 'Specialty 1'));
  await page.keyboard.type('Strength');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Running');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');   // the last line is empty: no more of them
  await expect(main(page).getByLabel(/^Specialty \d$/)).toHaveCount(3);
  await tabTo(button(page, 'Remove Running'), 'Shift+Tab');
  await page.keyboard.press('Enter');
  await expect(main(page).getByLabel(/^Specialty \d$/)).toHaveCount(2);
  await expect(field(page, 'Specialty 2')).toBeFocused();
  await field(page, 'Point 1').focus();
  await tabTo(button(page, 'Use the number of my account'));
  await tabTo(button(page, 'Save'));
  await page.keyboard.press('Enter');
  await saved(page);
  await expect(button(page, 'Save')).toBeFocused();
  expect(profileOf(COACH_ID)).toMatchObject({ title: 'Coach', about: 'Hello', reply_hours: 24, specialties: ['Strength'], face_x: 0, face_y: 0.33 });
});

test.describe('pictures from phones', () => {
  /** Chooses the picture, saves, and gives the two files that were stored. */
  const stored = async (page: Page, buffer: Buffer, name?: string, type?: string) => {
    await choose(page, buffer, name, type);
    await expect(face(page)).toBeVisible({ timeout: 40_000 });
    await save(page);
    await saved(page);
    const row = profileOf(COACH_ID)!;
    return { large: files.get(String(row.photo))!, small: files.get(String(row.photo_small))! };
  };
  test.beforeEach(async ({ page }) => { await open(page, 'coach', MINE, nothingYet); });

  test('one that lies on its side is upright, and nothing but the picture is stored', async ({ page }) => {
    const { large, small } = await stored(page, fromPhone(await draw(page, { width: 800, height: 600 }), 6));
    // Turned to the right: what was at the bottom left is at the top left.
    expect(await look(page, large.body, CORNERS)).toEqual({ width: 600, height: 800, colours: ['blue', 'red', 'yellow', 'green'] });
    for (const file of [large, small]) {
      expect(file.type).toBe('image/jpeg');
      expect(file.body.includes('Exif')).toBe(false);
      expect(file.body.indexOf(Buffer.from([0xff, 0xe1]))).toBe(-1);
    }
  });
  test('what one can look through becomes white', async ({ page }) => {
    const { large } = await stored(page, await draw(page, { width: 400, height: 500, type: 'image/png' }), 'logo.png', 'image/png');
    expect(await look(page, large.body, [[0.5, 0.5], [0.1, 0.1]])).toEqual({ width: 400, height: 500, colours: ['white', 'red'] });
  });
  test('24 megapixels become at most 1,600 px and 1 MB, also when every pixel is another', async ({ page }) => {
    const { large } = await stored(page, await draw(page, { width: 6000, height: 4000, noisy: true }));
    expect(large.body.length).toBeLessThanOrEqual(1048576);
    const { width, height } = await look(page, large.body, []);
    expect(Math.max(width, height)).toBeLessThanOrEqual(1600);
    expect(Math.max(width, height)).toBeGreaterThanOrEqual(800);
    expect(width / height).toBeCloseTo(1.5, 1);
  });
  test('the small picture is a square around the face, as wide as the slider says', async ({ page }) => {
    await choose(page, await draw(page, { width: 800, height: 1000 }));
    const box = (await face(page).locator('xpath=..').boundingBox())!;
    await page.mouse.click(box.x + box.width * 0.75, box.y + box.height * 0.75);
    await expect(face(page)).toHaveAttribute('aria-valuetext', '75% from the left, 75% from the top');
    const wide = main(page).getByRole('slider', { name: 'Small picture' });
    await wide.fill('20');
    await save(page);
    await saved(page);
    const row = profileOf(COACH_ID)!;
    expect([row.face_x, row.face_y]).toEqual([0.75, 0.75]);
    expect(await look(page, files.get(String(row.photo_small))!.body, CORNERS)).toEqual({ width: 256, height: 256, colours: ['yellow', 'yellow', 'yellow', 'yellow'] });
    // Wider, for the photo that is stored now: the large one stays, and only the small one is made again.
    await wide.fill('100');
    writes.length = 0;
    await save(page);
    await expect.poll(() => written()).toEqual(['POST coach_media small', 'PATCH coach_profiles', 'DELETE coach_media small']);
    const now = profileOf(COACH_ID)!;
    expect(now.photo).toBe(row.photo);
    expect((await look(page, files.get(String(now.photo_small))!.body, CORNERS)).colours).toEqual(['red', 'green', 'blue', 'yellow']);
  });
  test('both cuts are shown as clients see them', async ({ page }) => {
    await choose(page, await draw(page, { width: 800, height: 1000 }));
    const box = (await face(page).locator('xpath=..').boundingBox())!;
    await page.mouse.click(box.x + box.width * 0.25, box.y + box.height * 0.1);
    const large = main(page).getByTestId('photo-large');
    await expect(large).toHaveCSS('object-position', '25% 10%');
    const size = (await large.boundingBox())!;
    expect(size.width / size.height).toBeCloseTo(0.8, 2);
    const small = main(page).getByTestId('photo-small');
    await expect(small).toHaveJSProperty('naturalWidth', 256);
  });
  test('a file the browser can’t read is said, and what was there stays', async ({ page }) => {
    for (const [name, type, body] of [['IMG_0001.heic', 'image/heic', 'ftypheic, not for this browser'], ['empty.jpg', 'image/jpeg', ''], ['plan.pdf', 'application/pdf', '%PDF-1.4']]) {
      await choose(page, Buffer.from(body), name, type);
      await expect(main(page).getByRole('alert')).toHaveText('This picture can\'t be opened here. Choose a JPG or PNG.');
    }
    await expect(face(page)).toHaveCount(0);
    await choose(page, await draw(page, { width: 400, height: 500 }));
    await expect(face(page)).toBeVisible();
    await expect(main(page).getByRole('alert')).toHaveCount(0);
    await choose(page, Buffer.from('no'), 'b.heic', 'image/heic');
    await expect(main(page).getByRole('alert')).toBeVisible();
    await expect(face(page)).toBeVisible();
  });
  test('dropped on the card', async ({ page }) => {
    const picture = (await draw(page, { width: 400, height: 500 })).toString('base64');
    await main(page).getByRole('region', { name: 'Photo and title' }).evaluate((card, base64) => {
      const data = new DataTransfer();
      data.items.add(new File([Uint8Array.from(atob(base64), (sign) => sign.charCodeAt(0))], 'dropped.jpg', { type: 'image/jpeg' }));
      card.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: data }));
      card.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: data }));
    }, picture);
    await expect(face(page)).toBeVisible();
  });
  test('a stored photo that can’t be loaded is said, and can still be replaced', async ({ page }) => {
    tables.coach_profiles = [{ ...RIYA_PROFILE, photo: `${COACH_ID}/photo-00000000-0000-4000-0025-000000000099.jpg` }];
    await page.reload();
    await expect(main(page)).toContainText('The photo couldn\'t be loaded.');
    await expect(face(page)).toHaveCount(0);
    await choose(page, await draw(page, { width: 400, height: 500 }));
    await expect(face(page)).toBeVisible();
    await expect(main(page)).not.toContainText('The photo couldn\'t be loaded.');
  });
});

// ---------------------------------------------------------------------------------------------------------
// What your clients see
// ---------------------------------------------------------------------------------------------------------

/** The phone in the page: beside the form when there is room, else in the dialog. */
const phone = (page: Page) => page.getByTestId('phone').locator('visible=true');
const parts = (page: Page) => phone(page).getByTestId('profile-parts');
const checked = (certificate: Row): Row => ({ ...certificate, checked_at: '2026-11-12T06:30:00+00:00', checked_by: ADMIN_ID });
const onlyThis = (profile: Row | null, certificates: Row[] = []) => () => {
  tables.coach_profiles = profile ? [{ ...RIYA_PROFILE, ...EMPTY, ...profile }] : [];
  tables.coach_certificates = certificates;
};
/** Every element of the phone that reaches out of it, or is cut off at its side. */
const sticksOut = (page: Page) => phone(page).evaluate((screen) => {
  const { left, right } = screen.getBoundingClientRect();
  const out = Array.from(screen.querySelectorAll<HTMLElement>('*')).filter((one) => {
    const box = one.getBoundingClientRect();
    if (one.closest('.sr-only') || !box.width) return false;
    return box.left < left - 0.5 || box.right > right + 0.5 || (one.scrollWidth > one.clientWidth + 1 && getComputedStyle(one).display !== 'inline');
  });
  return out.map((one) => `${one.tagName} ${one.textContent?.slice(0, 30)}`);
});
const sideways = (page: Page) => page.evaluate(() => Math.max(document.documentElement.scrollWidth, document.querySelector('main')!.scrollWidth + (window.innerWidth - document.querySelector('main')!.clientWidth)) - window.innerWidth);

const MIXES: { mix: string; profile: Row | null; certificates?: Row[]; headings: string[]; says: string[]; photo?: boolean }[] = [
  {
    mix: 'everything', profile: { ...RIYA_PROFILE, availability: 'Monday to Saturday' }, certificates: RIYA_CERTIFICATES.map(checked), photo: true,
    headings: ['Riya Menon', 'Specialties', 'About', 'How I coach', 'Certifications', 'Achievements', 'Languages', 'Availability'],
    says: ['Strength & nutrition coach', 'Credentials checked by Dawnage', '6 yrs', '140+', '~4 hrs', 'Fat loss', 'One small change every week', 'First aid and CPR', 'English · Hindi · Malayalam', 'Message on WhatsApp', 'Coaching with Dawnage since March 2025'],
  },
  {
    mix: 'about half', profile: { title: 'Running coach', about: 'From your first 5 km to your first marathon.', specialties: ['Running', 'Mobility'], coaching_since: 2023, reply_hours: 24, achievements: [{ year: 2024, text: 'Ran a marathon' }, { year: null, text: 'Built a running club' }], languages: ['English'] },
    headings: ['Riya Menon', 'Specialties', 'About', 'Achievements', 'Languages'], says: ['Running coach', '3 yrs', '~1 day', '2024', 'Built a running club'],
  },
  { mix: 'only a photo', profile: { photo: RIYA_PROFILE.photo, photo_small: RIYA_PROFILE.photo_small, face_x: 0.5, face_y: 0.36 }, headings: ['Riya Menon'], says: [], photo: true },
  { mix: 'only a title', profile: { title: 'Strength coach' }, headings: ['Riya Menon'], says: ['Strength coach'] },
  { mix: 'one fact', profile: { clients_coached: 140 }, headings: ['Riya Menon'], says: ['140+ clients coached'] },
  { mix: 'one certificate', profile: null, certificates: [RIYA_CERTIFICATES[2]], headings: ['Riya Menon', 'Certifications'], says: ['First aid and CPR', '2024'] },
  { mix: 'only WhatsApp', profile: { whatsapp: '+919800000000' }, headings: ['Riya Menon'], says: ['Message on WhatsApp'] },
  { mix: 'only a name', profile: null, headings: [], says: [] },
];

test.describe('the preview in every mix', () => {
  test.use({ viewport: { width: 1440, height: 900 } });
  for (const { mix, profile, certificates, headings, says, photo } of MIXES) {
    test(mix, async ({ page }) => {
      await open(page, 'coach', MINE, onlyThis(profile, certificates));
      await expect(phone(page)).toContainText(/Your coach\s*Riya Menon/);
      const opens = mix !== 'only a name';
      await expect(parts(page)).toHaveCount(opens ? 1 : 0);
      await expect(main(page).getByText('With only your name there is nothing more to open.')).toHaveCount(opens ? 0 : 1);
      await expect(phone(page).getByTestId('home-arrow')).toHaveCount(opens ? 1 : 0);
      await expect(phone(page).getByRole('heading')).toHaveText(headings);
      for (const words of says) await expect(parts(page)).toContainText(words);
      await expect(phone(page).locator('img')).toHaveCount(photo ? 2 : 0);   // on Home, and on the profile

      // Nothing says that something is missing, and that sentence is not in the phone.
      expect(await phone(page).innerText()).not.toMatch(/[–—]|\badd(ed)?\b|\byet\b|missing|nothing/i);
      expect(await sticksOut(page)).toEqual([]);
      if (!opens) return;
      const seen = await parts(page).evaluate((all) => ({
        // How far below the top of its part the first thing in it begins: a space there would add to the gap.
        lower: Array.from(all.children).map((one) => {
          let first = one;
          const drawn = ({ backgroundColor, borderTopWidth }: CSSStyleDeclaration) => backgroundColor !== 'rgba(0, 0, 0, 0)' || borderTopWidth !== '0px';
          while (first.firstElementChild && !drawn(getComputedStyle(first))) first = first.firstElementChild;
          return Math.round(first.getBoundingClientRect().top - one.getBoundingClientRect().top);
        }),
        boxes: Array.from(all.children).map((one) => { const { top, bottom } = one.getBoundingClientRect(); return { top, bottom, empty: !(one as HTMLElement).innerText.trim() && !one.querySelector('img') }; }),
        // What stands under each heading, up to the end of its part.
        under: Array.from(all.querySelectorAll('h4')).map((heading) => ((heading.parentElement as HTMLElement).innerText.slice(heading.innerText.length).trim() ? '' : heading.innerText)).filter(Boolean),
      }));
      expect(seen.under, 'a heading with nothing under it').toEqual([]);
      expect(seen.boxes.filter((one) => one.empty || one.bottom - one.top < 16), 'an empty part').toEqual([]);
      expect(seen.boxes.slice(1).map((one, i) => Math.round(one.top - seen.boxes[i].bottom)), 'the gaps').toEqual(seen.boxes.slice(1).map(() => 24));
      expect(seen.lower.filter((by) => by > 1), 'a space on top of a part').toEqual([]);
    });
  }

  test('the seal over all stands only when every certificate is checked', async ({ page }) => {
    await open(page, 'coach', MINE);
    await expect(phone(page).getByText('First aid and CPR')).toBeVisible();
    await expect(phone(page).getByText('Credentials checked by Dawnage')).toHaveCount(0);
    await expect(phone(page).getByRole('img', { name: 'Checked by Dawnage' })).toHaveCount(2);
  });
});

test.describe('the preview', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('changes while it is typed, and stays in sight', async ({ page }) => {
    await open(page, 'coach', MINE, nothingYet);
    await expect(main(page).getByRole('heading', { name: 'What your clients see' })).toBeVisible();
    await expect(parts(page)).toHaveCount(0);
    await field(page, 'Title').fill('Strength coach');
    await expect(parts(page)).toContainText('Strength coach');
    await field(page, 'Specialty 1').fill('Fat loss');
    await expect(phone(page).getByRole('heading')).toHaveText(['Riya Menon', 'Specialties']);
    await field(page, 'Specialty 1').fill('   ');
    await expect(phone(page).getByRole('heading')).toHaveText(['Riya Menon']);
    await field(page, 'Clients coached').fill('many');   // not a number: clients see nothing of it
    await expect(parts(page)).not.toContainText('many');
    await field(page, 'Clients coached').fill('30');
    await expect(parts(page)).toContainText('30+ clients coached');

    await choose(page, await draw(page, { width: 400, height: 500 }));
    await expect(phone(page).locator('img')).toHaveCount(2);
    await button(page, 'Remove photo').click();
    await expect(phone(page).locator('img')).toHaveCount(0);

    await field(page, 'WhatsApp number').fill('+91 98000 00000');
    await field(page, 'WhatsApp number').scrollIntoViewIfNeeded();
    await expect(phone(page)).toBeInViewport({ ratio: 0.99 });
    expect(writes, 'nothing is stored before Save').toEqual([]);
  });

  test('a photo that can’t be loaded: the layout without one', async ({ page }) => {
    await open(page, 'coach', MINE, onlyThis({ ...RIYA_PROFILE, photo: `${COACH_ID}/photo-00000000-0000-4000-0025-000000000099.jpg`, photo_small: `${COACH_ID}/small-00000000-0000-4000-0025-000000000099.jpg` }));
    await expect(main(page)).toContainText('The photo couldn\'t be loaded.');
    await expect(phone(page).getByRole('heading', { name: 'Riya Menon' })).toBeVisible();
    await expect(phone(page).locator('img')).toHaveCount(0);
  });

  test('nothing in the phone can be pressed but the certificates and "Read more"', async ({ page }) => {
    const about = 'I start with what you already eat, and with how much time you really have. '.repeat(6).trim();
    await open(page, 'coach', MINE, onlyThis({ ...RIYA_PROFILE, about }, RIYA_CERTIFICATES));
    // The second has neither a picture nor an ID: there is nothing more to see of it.
    await expect(phone(page).locator('a, button, input, [role="button"]')).toHaveText([/Read more/, /First aid and CPR/, /Certified Personal Trainer/]);

    const more = phone(page).getByRole('button', { name: 'Read more' });
    const words = phone(page).getByText(about);
    const lines = () => words.evaluate((one) => Math.round(one.getBoundingClientRect().height / parseFloat(getComputedStyle(one).lineHeight)));
    expect(await lines()).toBe(5);
    await more.click();
    expect(await lines()).toBeGreaterThan(5);
    await phone(page).getByRole('button', { name: 'Read less' }).click();
    expect(await lines()).toBe(5);
    await field(page, 'About').fill('One line.\nTwo.\nThree.\nFour.\nFive.');
    await expect(more).toHaveCount(0);
    await field(page, 'About').fill('One line.\nTwo.\nThree.\nFour.\nFive.\nSix.');
    await expect(more).toBeVisible();

    const certificate = phone(page).getByRole('button', { name: /Certified Personal Trainer/ });
    await certificate.click();
    const view = page.getByRole('dialog', { name: 'Certified Personal Trainer' });
    await expect(view.getByRole('img', { name: 'Certified Personal Trainer, certificate' })).toBeVisible();
    for (const said of ['Example Council on Exercise · 2019', 'T-000001', 'Checked by Dawnage on 12 Nov 2026']) await expect(view).toContainText(said);
    await page.keyboard.press('Escape');
    await expect(view).toHaveCount(0);
    await expect(certificate).toBeFocused();

    await phone(page).getByRole('button', { name: /First aid and CPR/ }).click();
    const unchecked = page.getByRole('dialog', { name: 'First aid and CPR' });
    await expect(unchecked.getByRole('img', { name: 'First aid and CPR, certificate' })).toBeVisible();
    await expect(unchecked).not.toContainText(/Checked|ID/);
  });

  test('an admin reads whose clients it is about', async ({ page }) => {
    await open(page, 'admin', OF(MEERA));
    await expect(main(page).getByRole('heading', { name: 'What their clients see' })).toBeVisible();
    await expect(main(page).getByText('With only the name there is nothing more to open.')).toBeVisible();
  });

  test('without a name clients see nothing, and the page says so', async ({ page }) => {
    await open(page, 'admin', OF(DEV), () => { tables.users = tables.users.map((row) => (row.id === DEV ? { ...row, full_name: null } : row)); });
    await expect(main(page).getByText('Clients see nothing while the account has no name.')).toBeVisible();
    await expect(page.getByTestId('phone')).toHaveCount(0);
  });

  for (const [what, name, title] of [['a short name', 'Riya Menon', null], ['a long name and title', 'Riya Lakshmi Parvathy Menon Krishnankutty', 'Strength, nutrition and running coach for busy working people']] as const) {
    test(`${what} on a white photo can be read`, async ({ page }) => {
      await open(page, 'coach', MINE, () => {
        onlyThis(null)();
        tables.users = tables.users.map((row) => (row.id === COACH_ID ? { ...row, full_name: name } : row));
      });
      const white = await page.evaluate(async () => {
        const canvas = Object.assign(document.createElement('canvas'), { width: 400, height: 500 });
        const context = canvas.getContext('2d')!;
        context.fillStyle = 'white';
        context.fillRect(0, 0, 400, 500);
        return canvas.toDataURL('image/jpeg').split(',')[1];
      });
      await choose(page, Buffer.from(white, 'base64'));
      if (title) await field(page, 'Title').fill(title);
      await expect(phone(page).locator('img')).toHaveCount(2);
      const top = parts(page).locator('> *').first();
      for (const words of [name, ...(title ? [title] : [])]) {
        const line = top.getByText(words, { exact: true });
        await line.scrollIntoViewIfNeeded();
        const ink = await line.evaluate((one) => { const was = getComputedStyle(one).color; one.style.color = 'transparent'; return was; });
        const behind = await line.screenshot();
        const contrast = await page.evaluate(async ([base64, colour]) => {
          const image = await createImageBitmap(new Blob([Uint8Array.from(atob(base64), (one) => one.charCodeAt(0))]));
          const canvas = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height });
          const context = canvas.getContext('2d')!;
          context.drawImage(image, 0, 0);
          const light = (rgb: number[]) => rgb.slice(0, 3).map((one) => one / 255).map((one) => (one <= 0.04045 ? one / 12.92 : ((one + 0.055) / 1.055) ** 2.4)).reduce((sum, one, i) => sum + one * [0.2126, 0.7152, 0.0722][i], 0);
          const { data } = context.getImageData(0, 0, image.width, image.height);
          let most = 0;
          for (let i = 0; i < data.length; i += 4) most = Math.max(most, light([data[i], data[i + 1], data[i + 2]]));
          return (light(colour.match(/\d+/g)!.map(Number)) + 0.05) / (most + 0.05);
        }, [behind.toString('base64'), ink] as const);
        expect(contrast, words).toBeGreaterThanOrEqual(4.5);
      }
    });
  }
});

test.describe('the preview on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test('opens from a button, shows what is typed, and gives the focus back', async ({ page }) => {
    await open(page, 'coach', MINE, onlyThis(RIYA_PROFILE, RIYA_CERTIFICATES));
    await field(page, 'Title').fill('Another title');
    await expect(phone(page)).toHaveCount(0);
    const show = button(page, 'What your clients see');
    expect((await show.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await show.click();
    const dialog = page.getByRole('dialog', { name: 'What your clients see' });
    await expect(dialog).toBeVisible();
    await expect(parts(page)).toContainText('Another title');
    await phone(page).getByRole('button', { name: /Certified Personal Trainer/ }).click();
    await page.keyboard.press('Escape');   // closes the certificate, not the preview under it
    await expect(page.getByRole('dialog', { name: 'Certified Personal Trainer' })).toHaveCount(0);
    await expect(dialog).toBeVisible();
    const close = dialog.getByRole('button', { name: 'Close' });
    const box = (await close.boundingBox())!;
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
    await close.click();
    await expect(dialog).toHaveCount(0);
    await expect(show).toBeFocused();
    await expect(field(page, 'Title')).toHaveValue('Another title');
  });
});

test.describe('at 320', () => {
  test.use({ viewport: { width: 320, height: 640 }, hasTouch: true });

  for (const [what, word] of [['usual words', null], ['a word of 60 letters', 'Kraftausdauertrainingswissenschaftlerinnenvereinigungsmitglied'.slice(0, 60)], ['Malayalam', 'ശക്തിപരിശീലനവുംപോഷകാഹാരവുംഓട്ടവുംപഠിപ്പിക്കുന്നപരിശീലക']] as const) {
    test(`nothing scrolls sideways, with ${what}`, async ({ page }) => {
      const all = word ? {
        title: word, about: word, specialties: [word], approach: [word], languages: [word], availability: word, achievements: [{ year: 2020, text: word }, { year: null, text: word }],
      } : {};
      const certificates = RIYA_CERTIFICATES.map((row) => (word ? { ...row, name: word, issuer: word, credential_id: word } : row));
      await open(page, 'coach', MINE, () => {
        onlyThis({ ...RIYA_PROFILE, ...all }, certificates)();
        if (word) tables.users = tables.users.map((row) => (row.id === COACH_ID ? { ...row, full_name: word } : row));
      });
      await expect(button(page, 'What your clients see')).toBeVisible();
      expect(await sideways(page), 'the form').toBeLessThanOrEqual(0);
      await button(page, 'What your clients see').click();
      await expect(parts(page)).toBeVisible();
      await expect(phone(page).locator('img')).toHaveCount(2);
      expect(await sticksOut(page)).toEqual([]);
      const dialog = page.getByRole('dialog');
      expect(await dialog.evaluate((one) => one.scrollWidth - one.clientWidth), 'the preview').toBeLessThanOrEqual(0);
      await phone(page).getByRole('button', { name: word ?? /Certified Personal Trainer/ }).first().click();
      const certificate = page.getByRole('dialog', { name: word ?? 'Certified Personal Trainer' });
      await expect(certificate).toBeVisible();
      expect(await certificate.evaluate((one) => one.scrollWidth - one.clientWidth), 'the certificate').toBeLessThanOrEqual(0);
    });
  }
});
