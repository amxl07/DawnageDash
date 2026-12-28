/** Templates → Workouts: what each action sends (pinned against the page as it was), what each role sees, and failed reads. */
import { expect, test, type Page } from '@playwright/test';
import { coachPage } from './meal-page';
import { fakeSupabase, isReport } from './fake-supabase';
import { ADMIN_ID, COACH_ID, NOW, PRIYA_ID, authSession, type Row } from './fixtures';

const coach = coachPage();

const exercises = (row: Row) => (JSON.parse(row.exercises as string) as Row[]).map(({ id, ...rest }) => rest);
const own = (name: string) => coach.tables.workout_templates.filter((r) => r.template_name === name);
/** A shared template beside the coach's own two. */
const addShared = () => {
  coach.tables.workout_templates = [...coach.tables.workout_templates, ...[1, 2].map((n): Row => ({
    id: `shared-${n}`, coach_id: null, template_name: 'Gym starter', level: 'Beginner', workout_type: 'GYM_WORKOUT', sub_category: null, days_per_week: 2, day_number: n,
    focus: `Day ${n} focus`, exercises: JSON.stringify([{ id: `s-${n}`, name: `Shared move ${n}`, sets: '3', reps: '8-10', videoLink: 'https://youtu.be/fictional', notes: 'Slowly' }]), created_at: '2026-01-01T00:00:00Z',
  }))];
};

/** Every write as it left the page: the method, the table, the filters in the address and the body. */
const sent = async (page: Page) => {
  const all: { method: string; table: string; where: Record<string, string>; body: unknown }[] = [];
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (!url.pathname.startsWith('/rest/v1/') || ['GET', 'HEAD', 'OPTIONS'].includes(request.method()) || isReport(url)) return;
    all.push({ method: request.method(), table: url.pathname.split('/').at(-1)!, where: Object.fromEntries([...url.searchParams].filter(([k]) => k !== 'columns' && k !== 'select')), body: request.postData() ? JSON.parse(request.postData()!) : null });
  });
  return all;
};

const FULL = { level: 'eq.Beginner', workout_type: 'eq.GYM_WORKOUT', days_per_week: 'eq.3', sub_category: 'eq.0_EXPERIENCE', coach_id: `eq.${COACH_ID}`, template_name: 'eq.Riya full body' };
const rowOf = (row: Row, over: Row = {}) => ({
  coach_id: row.coach_id, template_name: row.template_name, level: row.level, workout_type: row.workout_type, sub_category: row.sub_category, days_per_week: row.days_per_week,
  day_number: row.day_number, focus: row.focus, exercises: JSON.stringify(exercises(row)), ...over,
});
/** The row it is written over, and a new time from the database's clock: which template counts goes by it. */
const overRow = (row: Row) => ({ id: row.id, created_at: 'now' });
const newId = { id: expect.stringMatching(/^[0-9a-f-]{36}$/) as unknown };

// --- how the page is used ---------------------------------------------------------------------------------
const list = (page: Page) => page.getByRole('region', { name: /^(Your|Shared) templates$/ });
const item = (page: Page, name: string) => list(page).getByRole('button', { name: new RegExp(`^${name}`) });
const open = async (page: Page, name: string) => { await item(page, name).click(); };
const showShared = async (page: Page) => { await page.getByRole('tab', { name: 'Shared' }).click(); };
const editor = (page: Page, name: string) => page.getByRole('region', { name, exact: true });
const day = (page: Page, n: number) => page.getByTestId(`template-day-${n}`);
const openDay = async (page: Page, n: number) => { await day(page, n).getByRole('button', { name: new RegExp(`^Day ${n}`) }).click(); };
const firstName = (page: Page) => page.getByRole('textbox', { name: 'Exercise name' }).first();
const saveButton = (page: Page) => page.getByRole('button', { name: 'Save template' });
const save = async (page: Page) => { await saveButton(page).click(); };
const removeTemplate = async (page: Page, name: string) => {
  await list(page).getByRole('button', { name: `Delete ${name}` }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete template' }).click();
};
const copy = async (page: Page, name: string) => {
  await page.getByRole('button', { name: 'Copy to your templates' }).click();
  await page.getByRole('dialog').getByRole('textbox', { name: 'Template name' }).fill(name);
  await page.getByRole('dialog').getByRole('button', { name: 'Copy', exact: true }).click();
};
const share = async (page: Page) => {
  await page.getByRole('button', { name: 'Share a copy with all coaches' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Share a copy' }).click();
};
const assign = async (page: Page, client: string) => {
  await page.getByRole('button', { name: 'Assign to clients' }).click();
  await page.getByRole('dialog').getByRole('checkbox', { name: client }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Assign to 1 client' }).click();
};
const newTemplate = async (page: Page, name: string, days: string) => {
  await page.getByRole('button', { name: 'New template' }).click();
  const dialog = page.getByRole('dialog', { name: 'New workout template' });
  await dialog.getByRole('textbox', { name: 'Template name' }).fill(name);
  await dialog.getByRole('combobox', { name: 'Workout type' }).click();
  await page.getByRole('option', { name: 'Gym Workout' }).click();
  await dialog.getByRole('spinbutton', { name: 'Days a week' }).fill(days);
  await dialog.getByRole('button', { name: 'Create' }).click();
};

// --- what each action sends -------------------------------------------------------------------------------
test('save writes the days over the template’s own, in one request', async ({ page }) => {
  coach.allow('workout_templates');
  const all = await sent(page);
  await page.goto('/coach/templates');
  await open(page, 'Riya full body');
  const before = own('Riya full body');
  await firstName(page).fill('Hack squat');
  await save(page);
  await toasted(page, 'Template saved');
  const [first, ...rest] = exercises(before[0]);
  expect(all).toEqual([
    { method: 'POST', table: 'workout_templates', where: {}, body: [rowOf(before[0], { ...overRow(before[0]), exercises: JSON.stringify([{ ...first, name: 'Hack squat' }, ...rest]) }), rowOf(before[1], overRow(before[1])), rowOf(before[2], overRow(before[2]))] },
  ]);
});

test('delete sends one delete for this template', async ({ page }) => {
  coach.allow('workout_templates');
  const all = await sent(page);
  await page.goto('/coach/templates');
  await removeTemplate(page, 'Riya full body');
  await expect.poll(() => all.length).toBe(1);
  expect(all).toEqual([{ method: 'DELETE', table: 'workout_templates', where: FULL, body: null }]);
});

test('copying a shared template inserts its rows as the coach’s own', async ({ page }) => {
  coach.allow('workout_templates');
  addShared();
  const all = await sent(page);
  await page.goto('/coach/templates');
  await showShared(page);
  await open(page, 'Gym starter');
  const source = own('Gym starter');
  await copy(page, 'My starter');
  await expect.poll(() => all.length).toBe(1);
  expect(all[0]).toEqual({ method: 'POST', table: 'workout_templates', where: {}, body: source.map(({ id, coach_id, created_at, template_name, ...rest }) => ({ ...rest, coach_id: COACH_ID, template_name: 'My starter' })) });
});

test('sharing a template replaces the shared one of the same name', async ({ page }) => {
  coach.allow('workout_templates');
  const all = await sent(page);
  await page.goto('/coach/templates');
  await open(page, 'Riya full body');
  const source = own('Riya full body');
  await share(page);
  await toasted(page, 'Shared with all coaches');
  const copied = source.map(({ id, coach_id, created_at, ...rest }) => ({ ...rest, coach_id: null }));
  expect(all).toEqual([{ method: 'POST', table: 'workout_templates', where: {}, body: copied.map((day) => ({ ...day, ...newId })) }]);
  const shared = own('Riya full body').filter((r) => r.coach_id === null);
  await page.keyboard.press('Escape');
  await share(page);
  await expect.poll(() => all.length).toBe(2);
  expect(all[1]).toEqual({ method: 'POST', table: 'workout_templates', where: {}, body: copied.map((day, n) => ({ ...day, id: shared[n].id })) });
  expect(own('Riya full body').filter((r) => r.coach_id === null)).toHaveLength(3);
});

test('assign replaces the client’s plan with the days on screen', async ({ page }) => {
  coach.allow('workout_plans', 'users');
  const all = await sent(page);
  await page.goto('/coach/templates');
  await open(page, 'Riya full body');
  const source = own('Riya full body');
  await expect(firstName(page)).toBeVisible();
  // What Priya has: a plan for another choice, and one day of this one.
  const priyas = (id: string, over: Row): Row => ({ id, user_id: PRIYA_ID, level: 'Beginner', workout_type: 'GYM_WORKOUT', sub_category: '0_EXPERIENCE', days_per_week: 3, day_number: 2, focus: 'Old', exercises: '[]', ...over });
  coach.tables.workout_plans = [...coach.tables.workout_plans, priyas('other', { level: 'Advanced' }), priyas('other-days', { days_per_week: 4 }), priyas('other-category', { sub_category: null }), priyas('same', {})];
  await assign(page, 'Priya Nair');
  await toasted(page, 'Assigned to 1 client');
  expect(all).toEqual([
    { method: 'POST', table: 'workout_plans', where: {}, body: source.map((row) => ({ ...(row.day_number === 2 ? { id: 'same' } : newId), user_id: PRIYA_ID, level: 'Beginner', workout_type: 'GYM_WORKOUT', sub_category: '0_EXPERIENCE', days_per_week: 3, day_number: row.day_number, focus: row.focus, exercises: JSON.stringify(exercises(row)) })) },
    { method: 'PATCH', table: 'users', where: { id: `eq.${PRIYA_ID}` }, body: { active_workout_plan: JSON.stringify({ level: 'Beginner', workoutType: 'GYM_WORKOUT', subCategory: '0_EXPERIENCE', daysPerWeek: 3 }) } },
    { method: 'DELETE', table: 'workout_plans', where: { id: 'in.(other,other-days,other-category)' }, body: null },
  ]);
});

test('a new template is saved as one row per day', async ({ page }) => {
  coach.allow('workout_templates');
  const all = await sent(page);
  await page.goto('/coach/templates');
  await newTemplate(page, 'Two day plan', '2');
  await save(page);
  await toasted(page, 'Template saved');
  const day = (n: number) => ({ ...newId, coach_id: COACH_ID, template_name: 'Two day plan', level: 'Beginner', workout_type: 'GYM_WORKOUT', sub_category: null, days_per_week: 2, day_number: n, focus: '', exercises: '[]' });
  expect(all).toEqual([{ method: 'POST', table: 'workout_templates', where: {}, body: [day(1), day(2)] }]);
});

for (const [what, table, method] of [['sharing', 'Share', 'POST'], ['saving', 'Save', 'POST'], ['deleting', 'Delete', 'DELETE']] as const) {
  test(`${what} is refused: said, and nothing has changed`, async ({ page }) => {
    coach.allow('workout_templates');
    const before = coach.tables.workout_templates;
    const all = await sent(page);
    await page.route('**/rest/v1/workout_templates**', (route) => (route.request().method() === method
      ? route.fulfill({ status: 500, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: '{"message":"boom"}' })
      : route.fallback()));
    await page.goto('/coach/templates');
    await open(page, 'Riya full body');
    if (table === 'Share') await share(page);
    if (table === 'Save') { await firstName(page).fill('Hack squat'); await save(page); }
    if (table === 'Delete') await removeTemplate(page, 'Riya full body');
    await expect(page.getByText('boom').first()).toBeVisible();
    expect(all.map((w) => w.method)).toEqual([method]);
    expect(coach.tables.workout_templates).toEqual(before);
  });
}

// --- the editor's small points ----------------------------------------------------------------------------
test('Sets takes “2-3” on a phone’s keyboard, and sharing names the category too', async ({ page }) => {
  await page.goto('/coach/templates');
  await open(page, 'Riya full body');
  await expect(page.getByRole('textbox', { name: 'Sets' }).first()).not.toHaveAttribute('inputmode', /.*/);
  await page.getByRole('button', { name: 'Share a copy with all coaches' }).click();
  const dialog = page.getByRole('alertdialog');
  await expect(dialog).toContainText('Clients on this level, type, category and number of days');
  await expect(dialog).toContainText('the same name, level, type, category and number of days is replaced');
});

test('a template that is gone leaves the list too', async ({ page }) => {
  await page.goto('/coach/templates');
  await expect(item(page, 'Riya full body')).toBeVisible();
  coach.tables.workout_templates = coach.tables.workout_templates.filter((r) => r.template_name !== 'Riya full body');   // deleted elsewhere
  await open(page, 'Riya full body');
  await expect(page.getByText('This template isn\'t there any more.', { exact: false })).toBeVisible();
  await expect(item(page, 'Riya full body')).toHaveCount(0);
});

test('a new template with the name and choice of one that is gone opens empty, ready to edit', async ({ page }) => {
  coach.tables.workout_templates = [...coach.tables.workout_templates, ...[1, 2].map((n): Row => ({
    id: `gone-${n}`, coach_id: COACH_ID, template_name: 'Two day plan', level: 'Beginner', workout_type: 'GYM_WORKOUT', sub_category: null, days_per_week: 2, day_number: n,
    focus: 'Old focus', exercises: '[]', created_at: '2026-01-01T00:00:00Z',
  }))];
  await page.goto('/coach/templates');
  await expect(item(page, 'Two day plan')).toBeVisible();
  coach.tables.workout_templates = coach.tables.workout_templates.filter((r) => r.template_name !== 'Two day plan');   // deleted elsewhere
  await open(page, 'Two day plan');
  await expect(page.getByText('This template isn\'t there any more.', { exact: false })).toBeVisible();
  await newTemplate(page, 'Two day plan', '2');
  await expect(editor(page, 'Two day plan')).toContainText('Not saved yet');
  await expect(day(page, 1)).toContainText('No exercises yet');
  await expect(day(page, 2)).toBeVisible();
  await expect(saveButton(page)).toBeEnabled();
  await expect(page.getByRole('status', { name: 'Loading the template' })).toHaveCount(0);
});

test('a day saved twice in one template: the editor and Assign take the newer row, as the Training tab does', async ({ page }) => {
  coach.allow('workout_plans', 'users');
  const first = own('Riya full body')[0];
  // Saved later, and its id is the lower one.
  coach.tables.workout_templates = [...coach.tables.workout_templates, { ...first, id: '00000000-0000-4000-0000-000000000001', focus: 'Saved later', created_at: '2026-12-01T09:00:00+00:00' }];
  await page.goto('/coach/templates');
  await open(page, 'Riya full body');
  await expect(day(page, 1)).toContainText('Saved later');
  await assign(page, 'Priya Nair');
  await toasted(page, 'Assigned to 1 client');
  expect((coach.writes.find((w) => w.table === 'workout_plans' && w.method === 'POST')!.body as Row[])[0].focus).toBe('Saved later');
});

test('a copy under a name already taken for this choice writes nothing and says so', async ({ page }) => {
  coach.allow('workout_templates');
  addShared();
  await page.goto('/coach/templates');
  await showShared(page);
  await open(page, 'Gym starter');
  await copy(page, 'Gym starter (Copy)');
  await toasted(page, 'Copied to your templates');
  await showShared(page);
  await open(page, 'Gym starter');
  const written = coach.writes.length;
  await copy(page, 'Gym starter (Copy)');
  await expect(page.getByText('You already have a template called “Gym starter (Copy)” for this choice. Choose another name.', { exact: true })).toBeVisible();
  await expect(page.getByRole('dialog').getByRole('textbox', { name: 'Template name' })).toHaveValue('Gym starter (Copy)');
  expect(coach.writes).toHaveLength(written);
});

test('what is typed while a save is on its way stays, and stays unsaved', async ({ page }) => {
  coach.allow('workout_templates');
  let release = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  await page.route('**/rest/v1/workout_templates**', async (route) => { if (route.request().method() === 'POST') await held; await route.fallback(); });
  await page.goto('/coach/templates');
  await open(page, 'Riya full body');
  await firstName(page).fill('Hack squat');
  await save(page);
  await expect(page.getByRole('button', { name: 'Saving…' })).toBeVisible();
  await firstName(page).fill('Front squat');
  const reread = page.waitForResponse((r) => r.request().method() === 'GET' && daysRead(new URL(r.url())));
  release();
  await toasted(page, 'Template saved');
  await reread;
  await page.waitForTimeout(300);
  await expect(firstName(page)).toHaveValue('Front squat');
  await expect(editor(page, 'Riya full body')).toContainText('Unsaved changes');
  await expect(saveButton(page)).toBeEnabled();
  await save(page);
  await expect(editor(page, 'Riya full body')).not.toContainText('Unsaved changes');
  expect(JSON.parse((coach.writes.at(-1)!.body as Row[])[0].exercises as string)[0].name).toBe('Front squat');
});

for (const who of ['a coach with the permission', 'an admin'] as const) {
  test(`${who} saves and deletes a shared template as a shared one`, async ({ page }) => {
    coach.allow('workout_templates');
    addShared();
    if (who === 'an admin') await page.addInitScript((id) => {
      const stored = JSON.parse(localStorage.getItem('sb-preview-auth-token')!);
      stored.user = { ...stored.user, id, app_metadata: { ...stored.user.app_metadata, role: 'admin' }, user_metadata: { ...stored.user.user_metadata, role: 'admin' } };
      localStorage.setItem('sb-preview-auth-token', JSON.stringify(stored));
    }, ADMIN_ID);
    const all = await sent(page);
    await page.goto('/coach/templates');
    await showShared(page);
    await open(page, 'Gym starter');
    const where = { level: 'eq.Beginner', workout_type: 'eq.GYM_WORKOUT', days_per_week: 'eq.2', sub_category: 'is.null', coach_id: 'is.null', template_name: 'eq.Gym starter' };
    const before = own('Gym starter');
    await firstName(page).fill('Hack squat');
    await save(page);
    await toasted(page, 'Template saved');
    const [first] = exercises(before[0]);
    expect(all).toEqual([
      { method: 'POST', table: 'workout_templates', where: {}, body: [rowOf(before[0], { ...overRow(before[0]), exercises: JSON.stringify([{ ...first, name: 'Hack squat' }]) }), rowOf(before[1], overRow(before[1]))] },
    ]);
    await removeTemplate(page, 'Gym starter');
    await expect.poll(() => all.length).toBe(2);
    expect(all[1]).toEqual({ method: 'DELETE', table: 'workout_templates', where, body: null });
  });
}

// --- the list ---------------------------------------------------------------------------------------------
const toasted = (page: Page, text: string) => expect(page.getByText(text, { exact: true }).first()).toBeVisible();
/** Every read of templates that this matches fails until `mend` is called. */
const breakReads = async (page: Page, match: (url: URL) => boolean) => {
  let broken = true;
  await page.route((url) => url.pathname.startsWith('/rest/v1/') && match(url), (route) => (broken && route.request().method() === 'GET'
    ? route.fulfill({ status: 500, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: '{"message":"boom"}' })
    : route.fallback()));
  return () => { broken = false; };
};
const listRead = (url: URL) => url.pathname.endsWith('/workout_templates') && (url.searchParams.get('select') ?? '').startsWith('level,');
const daysRead = (url: URL) => url.pathname.endsWith('/workout_templates') && url.searchParams.get('select') === '*';
const noActions = async (page: Page) => {
  for (const name of ['Assign to clients', 'Save template', 'Copy to your templates', 'Share a copy with all coaches', 'Add day', 'Add exercise']) {
    await expect(page.getByRole('button', { name })).toHaveCount(0);
  }
};

test('yours and shared, grouped by level and type, searched, and one chosen', async ({ page }) => {
  addShared();
  await page.goto('/coach/templates');
  await expect(page.getByRole('heading', { level: 1, name: 'Templates' })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Yours' })).toHaveAttribute('aria-selected', 'true');
  await expect(list(page).getByRole('heading')).toHaveText(['Beginner', 'Gym Workout, 0 Experience', 'Intermediate', 'Gym Workout']);
  await expect(item(page, 'Riya full body')).toContainText('3 days a week');
  await expect(page.getByText('Choose a template from the list to see its days.')).toBeVisible();

  await page.getByRole('textbox', { name: 'Search templates' }).fill('upper');
  await expect(item(page, 'Riya full body')).toHaveCount(0);
  await page.getByRole('textbox', { name: 'Search templates' }).fill('zzz');
  await expect(list(page)).toContainText('No templates match this search.');
  await list(page).getByRole('button', { name: 'Clear the search' }).click();

  await open(page, 'Riya full body');
  await expect(item(page, 'Riya full body')).toHaveAttribute('aria-current', 'true');
  await expect(item(page, 'Riya upper lower')).not.toHaveAttribute('aria-current', 'true');
  await expect(editor(page, 'Riya full body')).toContainText('Beginner · Gym Workout, 0 Experience · 3 days');
  await expect(editor(page, 'Riya full body')).toContainText('Yours');
  await expect(day(page, 1)).toContainText('Full body A');
  await expect(saveButton(page)).toBeDisabled();

  await showShared(page);
  await expect(item(page, 'Gym starter')).toBeVisible();
  await expect(item(page, 'Riya full body')).toHaveCount(0);
  await expect(editor(page, 'Riya full body')).toHaveCount(0);
});

test('a coach on their own template: everything, and Share only with that permission', async ({ page }) => {
  await page.goto('/coach/templates');
  await open(page, 'Riya full body');
  for (const name of ['New template', 'Assign to clients', 'Share a copy with all coaches', 'Save template', 'Add day', 'Add exercise', 'Delete Riya full body', 'Remove day 2']) {
    await expect(page.getByRole('button', { name })).toBeVisible();
  }
  await expect(page.getByRole('button', { name: 'Copy to your templates' })).toHaveCount(0);

  coach.tables.users = coach.tables.users.map((u) => (u.id === COACH_ID ? { ...u, can_edit_global_templates: false } : u));
  await page.reload();
  await open(page, 'Riya full body');
  await expect(saveButton(page)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Share a copy with all coaches' })).toHaveCount(0);
});

test('a coach who can’t change shared templates reads them: no fields, and only Assign and Copy', async ({ page }) => {
  addShared();
  coach.tables.users = coach.tables.users.map((u) => (u.id === COACH_ID ? { ...u, can_edit_global_templates: false } : u));
  await page.goto('/coach/templates');
  await showShared(page);
  await open(page, 'Gym starter');
  await expect(day(page, 1)).toContainText('Shared move 1');
  await expect(day(page, 1)).toContainText('3 × 8–10');
  await expect(day(page, 1)).toContainText('Slowly');
  await expect(day(page, 1).getByRole('link', { name: 'Watch video' })).toHaveAttribute('href', 'https://youtu.be/fictional');
  await expect(page.getByRole('button', { name: 'Assign to clients' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Copy to your templates' })).toBeVisible();
  for (const name of ['New template', 'Save template', 'Delete Gym starter', 'Add day', 'Add exercise', 'Remove day 1', 'Share a copy with all coaches']) {
    await expect(page.getByRole('button', { name })).toHaveCount(0);
  }
  await expect(page.getByRole('textbox', { name: 'Exercise name' })).toHaveCount(0);
});

test('a coach who may change shared templates gets the fields there too', async ({ page }) => {
  addShared();
  await page.goto('/coach/templates');
  await showShared(page);
  await open(page, 'Gym starter');
  await expect(firstName(page)).toHaveValue('Shared move 1');
  for (const name of ['New template', 'Assign to clients', 'Copy to your templates', 'Save template', 'Delete Gym starter']) await expect(page.getByRole('button', { name })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Share a copy with all coaches' })).toHaveCount(0);
});

test('delete asks first, says what happens, and Keep it sends nothing', async ({ page }) => {
  coach.allow('workout_templates');
  addShared();
  await page.goto('/coach/templates');
  const trash = list(page).getByRole('button', { name: 'Delete Riya full body' });
  await trash.click();
  const dialog = page.getByRole('alertdialog');
  await expect(dialog).toContainText('Delete Riya full body?');
  await expect(dialog).toContainText('Clients you assigned it to keep their plan. This can’t be undone.');
  await dialog.getByRole('button', { name: 'Keep it' }).click();
  await expect(trash).toBeFocused();
  expect(coach.writes).toEqual([]);

  await showShared(page);
  await list(page).getByRole('button', { name: 'Delete Gym starter' }).click();
  await expect(dialog).toContainText('Clients on Beginner · Gym Workout · 2 days a week who have no plan of their own may see it in the app');
  // A key pressed in the same instant the question appears, faster than a person can, is not yet heard.
  await expect(async () => {
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0, { timeout: 1000 });
  }).toPass();

  await page.getByRole('tab', { name: 'Yours' }).click();
  await open(page, 'Riya full body');
  await removeTemplate(page, 'Riya full body');
  await toasted(page, 'Template deleted');
  await expect(item(page, 'Riya full body')).toHaveCount(0);
  await expect(editor(page, 'Riya full body')).toHaveCount(0);
  await expect(page.getByRole('textbox', { name: 'Search templates' })).toBeFocused();
});

// --- the editor -------------------------------------------------------------------------------------------
test('days and exercises are added, moved and removed, and saved as they are on screen', async ({ page }) => {
  coach.allow('workout_templates');
  await page.goto('/coach/templates');
  await open(page, 'Riya full body');
  const before = own('Riya full body');
  const [first, second, ...rest] = exercises(before[0]);

  const handle = day(page, 1).getByRole('button', { name: `Move ${first.name}`, exact: true });
  await handle.focus();
  await page.keyboard.press('Space');
  await page.waitForTimeout(100);
  await page.keyboard.press('ArrowDown');
  await page.waitForTimeout(300);
  await page.keyboard.press('Space');
  await expect(firstName(page)).toHaveValue(second.name as string);
  await expect(editor(page, 'Riya full body')).toContainText('Unsaved changes');
  await day(page, 1).getByRole('button', { name: `Remove ${second.name}` }).click();
  await expect(day(page, 1).getByRole('button', { name: 'Add exercise' })).toBeFocused();

  await page.getByRole('button', { name: 'Remove day 2' }).click();
  await page.getByRole('button', { name: 'Add day' }).click();
  await day(page, 3).getByRole('textbox', { name: 'Focus of day 3' }).fill('Arms');
  await day(page, 3).getByRole('button', { name: 'Add exercise' }).click();
  await day(page, 3).getByRole('textbox', { name: 'Exercise name' }).fill('Curl');
  await day(page, 3).getByRole('textbox', { name: 'Video link' }).fill('https://youtu.be/fictional');
  await day(page, 3).getByRole('textbox', { name: 'Notes and instructions (optional)' }).fill('Elbows in');
  await save(page);
  await toasted(page, 'Template saved');

  const rows = coach.writes[0].body as Row[];
  expect(rows.map((r) => [r.day_number, r.focus, r.days_per_week])).toEqual([[1, before[0].focus, 3], [2, before[2].focus, 3], [3, 'Arms', 3]]);
  expect(JSON.parse(rows[0].exercises as string)).toEqual([first, ...rest]);
  expect(JSON.parse(rows[2].exercises as string)).toEqual([{ name: 'Curl', sets: '3', reps: '10', videoLink: 'https://youtu.be/fictional', notes: 'Elbows in' }]);
  await expect(saveButton(page)).toBeDisabled();
  await expect(editor(page, 'Riya full body')).not.toContainText('Unsaved changes');
});

test('a new template says it is not saved yet, and is in the list once it is', async ({ page }) => {
  coach.allow('workout_templates');
  await page.goto('/coach/templates');
  await newTemplate(page, 'Two day plan', '2');
  await expect(editor(page, 'Two day plan')).toContainText('Not saved yet');
  await expect(page.getByRole('heading', { name: 'Two day plan' })).toBeFocused();
  await expect(day(page, 1)).toContainText('No exercises yet');
  await expect(day(page, 2)).toBeVisible();
  expect(coach.writes).toEqual([]);
  await save(page);
  await toasted(page, 'Template saved');
  await expect(item(page, 'Two day plan')).toHaveAttribute('aria-current', 'true');
  await expect(editor(page, 'Two day plan')).not.toContainText('Not saved yet');
});

test('copy, share and assign say what happened in the tab’s words', async ({ page }) => {
  coach.allow('workout_templates', 'workout_plans', 'users');
  addShared();
  await page.goto('/coach/templates');
  await showShared(page);
  await open(page, 'Gym starter');
  await copy(page, 'My starter');
  await toasted(page, 'Copied to your templates');
  await expect(page.getByRole('tab', { name: 'Yours' })).toHaveAttribute('aria-selected', 'true');
  await expect(item(page, 'My starter')).toHaveAttribute('aria-current', 'true');
  await expect(firstName(page)).toHaveValue('Shared move 1');
  await share(page);
  await toasted(page, 'Shared with all coaches');
  await assign(page, 'Priya Nair');
  await toasted(page, 'Assigned to 1 client');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Assign to clients' })).toBeFocused();
});

test('the assign dialog: search, what each client follows, and the count', async ({ page }) => {
  await page.goto('/coach/templates');
  await open(page, 'Riya full body');
  await page.getByRole('button', { name: 'Assign to clients' }).click();
  const dialog = page.getByRole('dialog', { name: 'Assign to clients' });
  await expect(dialog).toContainText('“Riya full body (3-day)” replaces the workout plan of each client you choose.');
  await expect(dialog).not.toContainText('unsaved changes');
  await expect(dialog.getByRole('button', { name: 'Assign to clients' })).toBeDisabled();
  await dialog.getByRole('textbox', { name: 'Search clients' }).fill('Asha');
  await expect(dialog.getByRole('listitem')).toHaveCount(1);
  await expect(dialog.getByRole('listitem')).toContainText('Beginner · Gym Workout · 3 days a week');
  await dialog.getByRole('textbox', { name: 'Search clients' }).fill('');
  await dialog.getByRole('checkbox', { name: 'Asha Rao' }).click();
  await dialog.getByRole('checkbox', { name: 'Priya Nair' }).click();
  await expect(dialog.getByRole('button', { name: 'Assign to 2 clients' })).toBeEnabled();
});

// --- failed and slow reads --------------------------------------------------------------------------------
test('a list that can’t be read says so, and comes back on Retry', async ({ page }) => {
  const mend = await breakReads(page, listRead);
  await page.goto('/coach/templates');
  await expect(list(page).getByRole('alert')).toContainText('Couldn\'t load the templates.');
  await expect(list(page)).not.toContainText('No templates');
  mend();
  await list(page).getByRole('button', { name: 'Retry' }).click();
  await expect(item(page, 'Riya full body')).toBeVisible();
});

test('a template that can’t be read offers nothing to save or assign, and comes back on Retry', async ({ page }) => {
  const mend = await breakReads(page, daysRead);
  await page.goto('/coach/templates');
  await open(page, 'Riya full body');
  await expect(page.getByRole('alert').filter({ hasText: 'Couldn\'t load this template.' })).toBeVisible();
  await noActions(page);
  await expect(page.getByTestId('template-day-1')).toHaveCount(0);
  mend();
  await page.getByRole('button', { name: 'Retry' }).click();
  await expect(day(page, 1)).toContainText('Full body A');
  await expect(page.getByRole('button', { name: 'Assign to clients' })).toBeVisible();
});

test('the template shown before is not left under the name of one that can’t be read', async ({ page }) => {
  await page.goto('/coach/templates');
  await open(page, 'Riya full body');
  await expect(day(page, 1)).toContainText('Full body A');
  await breakReads(page, daysRead);
  await open(page, 'Riya upper lower');
  await expect(page.getByRole('alert').filter({ hasText: 'Couldn\'t load this template.' })).toBeVisible();
  await expect(page.getByTestId('template-day-1')).toHaveCount(0);
  await noActions(page);
});

test('after a save whose re-read failed, the old days are not shown again', async ({ page }) => {
  coach.allow('workout_templates');
  await page.goto('/coach/templates');
  await open(page, 'Riya full body');
  await firstName(page).fill('Hack squat');
  let saved = false;   // a save reads the days too, so the reads fail from its write on
  page.on('request', (r) => { if (r.method() === 'POST' && r.url().includes('/workout_templates')) saved = true; });
  const mend = await breakReads(page, (url) => saved && daysRead(url));
  await save(page);
  await toasted(page, 'Template saved');
  await open(page, 'Riya upper lower');
  await open(page, 'Riya full body');
  await expect(page.getByRole('alert').filter({ hasText: 'Couldn\'t load this template.' })).toBeVisible();
  await noActions(page);
  mend();
  await page.getByRole('button', { name: 'Retry' }).click();
  await expect(firstName(page)).toHaveValue('Hack squat');
});

test('a read waiting for a connection shows no editor, and reads once it is back', async ({ page, context }) => {
  await page.goto('/coach/templates');
  await expect(item(page, 'Riya full body')).toBeVisible();
  await context.setOffline(true);
  await open(page, 'Riya full body');
  await expect(page.getByText('Waiting for a connection.')).toBeVisible();
  await noActions(page);
  await context.setOffline(false);
  await expect(day(page, 1)).toContainText('Full body A');
});

test('a template that has gone is said to be gone, not shown empty', async ({ page }) => {
  await page.goto('/coach/templates');
  await expect(item(page, 'Riya full body')).toBeVisible();
  coach.tables.workout_templates = coach.tables.workout_templates.filter((r) => r.template_name !== 'Riya full body');
  await open(page, 'Riya full body');
  await expect(page.getByText('This template isn\'t there any more.')).toBeVisible();
  await noActions(page);
});

test('clients that can’t be read are not “no clients”', async ({ page }) => {
  await page.goto('/coach/templates');
  await open(page, 'Riya full body');
  const mend = await breakReads(page, (url) => url.pathname.endsWith('/users') && (url.searchParams.get('select') ?? '').includes('active_workout_plan'));
  await page.getByRole('button', { name: 'Assign to clients' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('alert')).toContainText('Couldn\'t load your clients.');
  await expect(dialog).not.toContainText('No clients');
  mend();
  await dialog.getByRole('button', { name: 'Retry' }).click();
  await expect(dialog.getByRole('checkbox', { name: 'Priya Nair' })).toBeVisible();
});

// --- phone and keyboard -----------------------------------------------------------------------------------
test('on a phone: choosing brings the template into view, its fields are all there, and Back goes to the list', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/coach/templates');
  const search = page.getByRole('textbox', { name: 'Search templates' });
  expect((await search.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await expect(page.getByText('Choose a template from the list to see its days.')).toBeHidden();
  await open(page, 'Riya full body');
  const title = page.getByRole('heading', { name: 'Riya full body' });
  await expect(title).toBeFocused();
  await expect(title).toBeInViewport();
  for (const name of ['Video link', 'Notes and instructions (optional)']) await expect(day(page, 1).getByRole('textbox', { name }).first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  for (const button of [item(page, 'Riya full body'), list(page).getByRole('button', { name: 'Delete Riya full body' }), page.getByRole('button', { name: 'Back to the list' }), page.getByRole('button', { name: 'Remove day 1' })]) {
    expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  }
  await page.getByRole('button', { name: 'Back to the list' }).click();
  await expect(item(page, 'Riya full body')).toBeFocused();
  await expect(item(page, 'Riya full body')).toBeInViewport();
});

test('with the keyboard: the scope, a template and a day', async ({ page }) => {
  addShared();
  await page.goto('/coach/templates');
  await page.getByRole('tab', { name: 'Yours' }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('tab', { name: 'Shared' })).toBeFocused();
  await item(page, 'Gym starter').focus();
  await page.keyboard.press('Enter');
  await expect(item(page, 'Gym starter')).toHaveAttribute('aria-current', 'true');
  const second = day(page, 2).getByRole('button', { name: /^Day 2/ });
  await second.focus();
  await page.keyboard.press('Enter');
  await expect(day(page, 2).getByRole('textbox', { name: 'Focus of day 2' })).toHaveValue('Day 2 focus');
});

test.describe('as an admin', () => {
  test('shared templates come first, and can be changed', async ({ browser }) => {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await page.clock.setFixedTime(NOW);
    const fake = await fakeSupabase(page, 'admin');
    fake.tables.workout_templates = [{ id: 'a-1', coach_id: null, template_name: 'Gym starter', level: 'Beginner', workout_type: 'GYM_WORKOUT', sub_category: null, days_per_week: 1, day_number: 1, focus: 'All', exercises: '[]' }];
    await page.addInitScript((session) => localStorage.setItem('sb-preview-auth-token', JSON.stringify(session)), authSession('admin'));
    await page.goto('/coach/templates');
    await expect(page.getByRole('tab', { name: 'Shared' })).toHaveAttribute('aria-selected', 'true');
    await open(page, 'Gym starter');
    for (const name of ['New template', 'Assign to clients', 'Copy to your templates', 'Save template', 'Delete Gym starter', 'Add day']) await expect(page.getByRole('button', { name })).toBeVisible();
    expect(fake.writes).toEqual([]);
    await page.close();
  });
});
