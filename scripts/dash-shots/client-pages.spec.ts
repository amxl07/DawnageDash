/** A client's own pages around the meal plan: the list of clients after a publish, the private note, and the Profile tab. */
import { expect, test, type Page } from '@playwright/test';
import { ASHA_ID, OTHER_COACH_IDS, PRIYA_ID, authSession } from './fixtures';
import { addFood, amount, coachPage, open, publishAnyway, startBlank, status } from './meal-page';
import { addNotCurrent, designClient, designRoster, DHRUV, ISHAAN, takeOn } from './today-data';

const coach = coachPage();
const clientsLink = (page: Page) => page.getByRole('navigation').getByRole('link', { name: 'Clients', exact: true });
const summary = (page: Page) => page.getByRole('region', { name: /summary$/ });
const noteField = (page: Page) => page.getByRole('textbox', { name: 'Private note' });
/** From the list of clients to a client's page, without loading the app again. */
const openFromList = async (page: Page, name: string) => {
  await page.getByRole('row').filter({ hasText: name }).getByRole('link', { name, exact: true }).click();
};
const NOTES = '**/rest/v1/coach_notes*';

test('M1: the list of clients shows the plan that was just published', async ({ page }) => {
  coach.allow('rpc/save_meal_plan');
  await page.goto('/coach/clients');
  const neha = page.getByRole('row').filter({ hasText: 'Neha Kapoor' });
  await expect(neha).toContainText('Standard · No plan yet');
  await openFromList(page, 'Neha Kapoor');
  await page.getByRole('tab', { name: 'Nutrition', exact: true }).click();
  await startBlank(page, '1400', 'Vegetarian');
  await addFood(page, 'Lunch', 'rice');
  await page.getByRole('button', { name: 'Publish to Neha' }).click();
  await publishAnyway(page);
  await expect(status(page)).toContainText('Published');
  await clientsLink(page).click();
  await expect(neha).toContainText('Standard · Tone up');
});

test('the private note: when it can’t be read again, no old note is offered for editing', async ({ page }) => {
  coach.allow('coach_notes');
  coach.tables.coach_notes = [{ client_id: PRIYA_ID, note: 'Old note', updated_at: '2026-12-10T00:00:00Z' }];
  await open(page, PRIYA_ID, 'Rice, raw');
  await expect(summary(page)).toContainText('Old note');
  // Someone writes a newer one, and this browser can't read it.
  coach.tables.coach_notes = [{ client_id: PRIYA_ID, note: 'Newer note, from the phone', updated_at: '2026-12-19T00:00:00Z' }];
  await page.route(NOTES, (route) => route.abort('failed'));
  await summary(page).getByRole('button', { name: 'Edit', exact: true }).click();
  await expect(summary(page).getByRole('alert')).toHaveText("Couldn't read the latest note, so it can't be edited yet.");
  await expect(noteField(page)).toHaveCount(0);
  await page.unroute(NOTES);
  await summary(page).getByRole('button', { name: 'Try again' }).click();
  await expect(noteField(page)).toHaveValue('Newer note, from the phone');
  await expect(summary(page).getByRole('alert')).toHaveCount(0);
});

test('the private note: one that was never read isn’t called empty, also without a connection', async ({ page, context }) => {
  coach.tables.coach_notes = [{ client_id: PRIYA_ID, note: 'Knee surgery in March', updated_at: '2026-12-10T00:00:00Z' }];
  await page.route(NOTES, (route) => route.abort('failed'));
  await open(page, PRIYA_ID, 'Rice, raw');
  await expect(summary(page).getByRole('alert')).toHaveText("Couldn't read the note.");
  await expect(summary(page)).not.toContainText('No note yet.');
  await context.setOffline(true);
  // It doesn't wait for the connection in silence. The read has to fail before the test goes on: a late one would get the note.
  const readAgain = page.waitForEvent('requestfailed', (r) => r.url().includes('/rest/v1/coach_notes'));
  await summary(page).getByRole('button', { name: 'Try again' }).click();
  await readAgain;
  await expect(summary(page).getByRole('alert')).toBeVisible();
  await expect(summary(page).getByRole('button', { name: 'Try again' })).toBeEnabled();
  await context.setOffline(false);
  await page.unroute(NOTES);
  await summary(page).getByRole('button', { name: 'Try again' }).click();
  await expect(summary(page)).toContainText('Knee surgery in March');
  await summary(page).getByRole('button', { name: 'Edit', exact: true }).click();
  await expect(noteField(page)).toHaveValue('Knee surgery in March');
});

test('a client with two assessments: the Profile tab opens with the latest, and saving changes that one', async ({ page }) => {
  coach.allow('users', 'onboarding_questionnaire');
  const mine = coach.tables.onboarding_questionnaire.find((r) => r.user_id === ASHA_ID)!;
  const second = { ...mine, id: '00000000-0000-4000-8000-0000000000aa', answers: JSON.stringify({ q14: 'Run 10 km', q64: 'Cashews' }), completed_sections: JSON.stringify([]), created_at: '2026-12-15T00:00:00Z' };
  coach.tables.onboarding_questionnaire = [...coach.tables.onboarding_questionnaire, second];
  await page.goto(`/clients/${ASHA_ID}/profile`);
  await expect(page.getByTestId('button-edit-profile')).toBeVisible();
  await expect(page.getByRole('main')).toContainText('Run 10 km');
  await page.getByTestId('button-edit-profile').click();
  await expect(page.getByTestId('input-allergies')).toHaveValue('Cashews');
  await page.getByTestId('input-allergies').fill('Cashews and milk');
  await page.getByTestId('button-edit-profile').click();
  await expect(page.getByRole('region', { name: /^Notifications/ })).toContainText('Profile saved to your account.');
  const answers = (id: unknown) => JSON.parse(coach.tables.onboarding_questionnaire.find((r) => r.id === id)!.answers as string);
  expect([answers(second.id).q64, answers(second.id).q14, answers(mine.id).q64]).toEqual(['Cashews and milk', 'Run 10 km', 'Allergic to peanuts and prawns']);
});

/** One labelled fact of the Profile tab. */
const fact = (page: Page, label: string) => page.getByRole('main').locator('dl > div').filter({ has: page.locator('dt').getByText(label, { exact: true }) });
const group = (page: Page, name: string) => page.getByRole('region', { name, exact: true });
const userRow = (id: string) => coach.tables.users.find((r) => r.id === id)!;
const setUser = (id: string, over: Record<string, unknown>) => { coach.tables.users = coach.tables.users.map((r) => (r.id === id ? { ...r, ...over } : r)); };
const save = async (page: Page) => {
  await page.getByTestId('button-edit-profile').click();
  await expect(notices(page)).toContainText('Profile saved to your account.');
};

test('the Profile tab shows the medical conditions, and the day the client joined with the start date', async ({ page }) => {
  setUser(ASHA_ID, { created_at: '2026-10-20T09:00:00Z' });
  setUser(PRIYA_ID, { created_at: null });
  await page.goto(`/clients/${ASHA_ID}/profile`);
  await expect(fact(page, 'Medical conditions')).toContainText('Mild asthma, carries an inhaler');
  await expect(fact(page, 'Joined')).toContainText('20 Oct 2026');
  await expect(group(page, 'Program').locator('dt')).toHaveText(['Joined', 'Start date', 'End date']);
  await page.goto(`/clients/${PRIYA_ID}/profile`);
  await expect(fact(page, 'Medical conditions')).toContainText('Not filled in');
  await expect(fact(page, 'Joined')).toContainText('Not filled in');
  // Joined is only read.
  await page.getByTestId('button-edit-profile').click();
  await expect(fact(page, 'Joined').getByRole('textbox')).toHaveCount(0);
  await expect(page.getByTestId('input-medicalCondition')).toHaveValue('');
});

test('an edited medical condition is saved in the profile data, and nothing else changes', async ({ page }) => {
  coach.allow('users', 'onboarding_questionnaire');
  const before = structuredClone(userRow(ASHA_ID));
  const assessment = () => coach.tables.onboarding_questionnaire.find((r) => r.user_id === ASHA_ID)!;
  answer(ASHA_ID, { q62: 'Migraine' });   // shown beside the field, and never written into it
  const answersBefore = JSON.parse(assessment().answers as string);
  await page.goto(`/clients/${ASHA_ID}/profile`);
  await page.getByTestId('button-edit-profile').click();
  await expect(page.getByLabel('Medical conditions')).toHaveValue('Mild asthma, carries an inhaler');
  await page.getByLabel('Medical conditions').fill('Asthma and low blood pressure');
  await save(page);
  const data = { ...(before.profile_data as object), medicalCondition: 'Asthma and low blood pressure' };
  expect(coach.writes.filter((w) => w.table === 'users').map((w) => w.body)).toEqual([{ profile_data: data }]);
  expect(userRow(ASHA_ID)).toEqual({ ...before, profile_data: data });
  expect(JSON.parse(assessment().answers as string)).toEqual(answersBefore);
  await expect(fact(page, 'Medical conditions')).toContainText('Asthma and low blood pressure');
});

const answer = (id: string, answers: Record<string, string>) => {
  coach.tables.onboarding_questionnaire = coach.tables.onboarding_questionnaire.map((r) =>
    (r.user_id === id ? { ...r, answers: JSON.stringify({ ...JSON.parse(r.answers as string), ...answers }) } : r));
};
const pointer = (page: Page) => fact(page, 'Medical conditions').getByText('The assessment also answers');

test('medical conditions not filled in, but the assessment has a health issue: the Profile tab points to it', async ({ page }) => {
  answer(PRIYA_ID, { q62: 'Underactive thyroid' });
  await page.goto(`/clients/${PRIYA_ID}/profile`);
  await expect(fact(page, 'Medical conditions')).toContainText('Not filled in');
  await expect(pointer(page)).toHaveText('The assessment also answers: Current health issues.');
  await page.getByRole('button', { name: 'Open assessment' }).click();
  await expect(page.getByRole('tab', { name: 'Assessment', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('tab', { name: 'Assessment', exact: true })).toBeFocused();
  await expect(page.getByRole('button', { name: /^Health/ })).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByRole('main')).toContainText('Underactive thyroid');
});

test('medical conditions filled in and assessment answers: both', async ({ page }) => {
  answer(ASHA_ID, { q62: 'Migraine', q61: 'Vitamin D', q68: 'Inhaler, 3 years' });
  await page.goto(`/clients/${ASHA_ID}/profile`);
  await expect(fact(page, 'Medical conditions')).toContainText('Mild asthma, carries an inhaler');
  await expect(pointer(page)).toHaveText('The assessment also answers: Current health issues, Hormonal or vitamin deficiencies, Medications.');
});

test('neither medical conditions nor health answers: nothing to point to', async ({ page }) => {
  answer(PRIYA_ID, { q62: '  ' });
  await page.goto(`/clients/${PRIYA_ID}/profile`);
  await expect(fact(page, 'Medical conditions')).toContainText('Not filled in');
  await expect(page.getByRole('button', { name: 'Open assessment' })).toHaveCount(0);
});

test('a save that doesn’t touch the medical conditions leaves them as they were', async ({ page }) => {
  coach.allow('users', 'onboarding_questionnaire');
  for (const [id, stored] of [[ASHA_ID, 'Mild asthma, carries an inhaler'], [PRIYA_ID, null]] as const) {
    const before = structuredClone(userRow(id).profile_data);
    await page.goto(`/clients/${id}/profile`);
    await page.getByTestId('button-edit-profile').click();
    await save(page);
    expect(userRow(id).profile_data).toEqual(before);
    expect((userRow(id).profile_data as { medicalCondition: unknown }).medicalCondition).toBe(stored);
  }
});

test('Cancel puts the form back and sends nothing; a later save writes only what was changed then', async ({ page }) => {
  coach.allow('users', 'onboarding_questionnaire');
  await page.goto(`/clients/${ASHA_ID}/profile`);
  await expect(page.getByRole('button', { name: 'Cancel' })).toHaveCount(0);
  await page.getByTestId('button-edit-profile').click();
  await page.getByTestId('input-allergies').fill('Sesame');
  await page.getByLabel('Country').fill('Nepal');
  const reads: string[] = [];
  page.on('request', (r) => { if (r.url().includes('/rest/v1/onboarding_questionnaire')) reads.push(r.method()); });
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByTestId('button-edit-profile')).toHaveText('Edit profile');
  await expect(page.getByTestId('button-edit-profile')).toBeFocused();
  await expect(fact(page, 'Food allergies')).toContainText('Allergic to peanuts and prawns');
  await expect(fact(page, 'Country')).toContainText('Not filled in');
  expect(coach.writes).toEqual([]);
  expect(reads).toEqual([]);
  await page.getByTestId('button-edit-profile').click();
  await expect(page.getByTestId('input-allergies')).toHaveValue('Allergic to peanuts and prawns');
  await expect(page.getByTestId('input-country')).toHaveValue('');
  await page.getByLabel('Country').fill('India');
  await save(page);
  expect(coach.writes[0].body).toMatchObject({ country: 'India' });
  expect(JSON.stringify(coach.writes)).not.toMatch(/Sesame|Nepal/);
});

test('Cancel after a save that failed reads the profile again, and focus is back on Edit', async ({ page }) => {
  coach.allow('users', 'onboarding_questionnaire');
  await page.route('**/rest/v1/users?*', (route) => (route.request().method() === 'PATCH' ? route.abort('failed') : route.fallback()));
  await page.goto(`/clients/${ASHA_ID}/profile`);
  await page.getByTestId('button-edit-profile').click();
  await page.getByLabel('Country').fill('Nepal');
  await page.getByTestId('button-edit-profile').click();
  await expect(notices(page)).toContainText('Could not finish saving');
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByTestId('button-edit-profile')).toHaveText('Edit profile');
  await expect(page.getByTestId('button-edit-profile')).toBeFocused();
});

test('what isn’t filled in says so: no allergies is not “none reported”', async ({ page }) => {
  setUser(PRIYA_ID, { profile_data: {}, country: null, phone_number: null, package_start_date: null, package_duration: null });
  coach.tables.onboarding_questionnaire = coach.tables.onboarding_questionnaire.map((r) => (r.user_id === PRIYA_ID ? { ...r, answers: '{}' } : r));
  await page.goto(`/clients/${PRIYA_ID}/profile`);
  for (const label of ['Phone number', 'Country', 'Primary goal', 'Injuries', 'Medical conditions', 'Food allergies', 'Workout days per week', 'Start date', 'End date']) {
    await expect(fact(page, label).locator('dd')).toHaveText('Not filled in');
  }
  await expect(page.getByRole('main')).not.toContainText('None reported');
});

test('a profile that can’t be read says so, and Retry brings it back', async ({ page }) => {
  const assessment = '**/rest/v1/onboarding_questionnaire?*';
  await page.route(assessment, (route) => route.abort('failed'));
  await page.goto(`/clients/${ASHA_ID}/profile`);
  await expect(page.getByRole('alert').filter({ hasText: "Couldn't load this profile" })).toBeVisible();
  await expect(page.getByTestId('button-edit-profile')).toHaveCount(0);
  await page.unroute(assessment);
  await page.getByRole('alert').filter({ hasText: "Couldn't load this profile" }).getByRole('button', { name: 'Retry' }).click();
  await expect(fact(page, 'Food allergies')).toContainText('Allergic to peanuts and prawns');
});

test('the assessment a coach reads: sections open from the keyboard, several at once, and what wasn’t answered says so', async ({ page }) => {
  await page.goto(`/clients/${ASHA_ID}/profile`);
  await page.getByRole('tab', { name: 'Assessment', exact: true }).click();
  const main = page.getByRole('main');
  await expect(main.getByRole('heading', { name: "Asha's answers" })).toBeVisible();
  await expect(main).toContainText('In progress');
  await expect(main).toContainText('0 of 10 sections done');
  await expect(main).not.toContainText('Your answers');
  await expect(page.getByRole('button', { name: 'Edit answers' })).toHaveCount(0);      // it did nothing for a coach
  const about = page.getByRole('button', { name: /^About you/ });
  const health = page.getByRole('button', { name: /^Health/ });
  await expect(about).toHaveAttribute('aria-expanded', 'true');
  await expect(about).toContainText('2 of 7 answered');
  await expect(health).toHaveAttribute('aria-expanded', 'false');
  await expect(main.locator('dl > div').filter({ hasText: 'Your Name?' }).locator('dd')).toHaveText('Not answered');
  await expect(main.locator('dl > div').filter({ hasText: 'Your Age?' }).locator('dd')).toHaveText('29');
  await health.focus();
  await page.keyboard.press('Enter');
  await expect(health).toHaveAttribute('aria-expanded', 'true');
  await expect(about).toHaveAttribute('aria-expanded', 'true');
  await expect(main.locator('dl > div').filter({ hasText: 'known food allergies' }).locator('dd')).toHaveText('Allergic to peanuts and prawns');
  await page.keyboard.press('Space');
  await expect(health).toHaveAttribute('aria-expanded', 'false');
});

test('an admin reads a finished assessment by name, and Edit answers opens the form', async ({ page }) => {
  answer(PRIYA_ID, { q1: 'Priya Nair', q2: '31', q3: '160', q4: '60', q7: '+910000000000', q14: 'Run 5 km' });
  const all = ['basic_details', 'body_measurements', 'goals', 'lifestyle', 'training_history', 'nutrition_history', 'health_medical', 'daily_activity', 'sleep_recovery', 'stress_gut'];
  coach.tables.onboarding_questionnaire = coach.tables.onboarding_questionnaire.map((r) => (r.user_id === PRIYA_ID ? { ...r, completed_sections: JSON.stringify(all) } : r));
  await page.addInitScript((session) => localStorage.setItem('sb-preview-auth-token', JSON.stringify(session)), authSession('admin'));
  await page.route('**/auth/v1/user', (route) => route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: JSON.stringify(authSession('admin').user) }));
  await page.goto(`/clients/${PRIYA_ID}/profile`);
  await page.getByRole('tab', { name: 'Assessment', exact: true }).click();
  await expect(page.getByRole('heading', { name: "Priya's answers" })).toBeVisible();
  await expect(page.getByRole('main')).toContainText('10 of 10 sections done');
  await page.getByRole('button', { name: 'Edit answers' }).click();
  await expect(page.getByRole('main').getByRole('textbox').first()).toHaveValue('Priya Nair');
});

test('a client sees their own words, and Edit answers opens the form', async ({ page }) => {
  answer(ASHA_ID, { q1: 'Asha Rao', q4: '68', q7: '+910000000000', q14: 'Run 5 km' });
  const all = ['basic_details', 'body_measurements', 'goals', 'lifestyle', 'training_history', 'nutrition_history', 'health_medical', 'daily_activity', 'sleep_recovery', 'stress_gut'];
  coach.tables.onboarding_questionnaire = coach.tables.onboarding_questionnaire.map((r) => (r.user_id === ASHA_ID ? { ...r, completed_sections: JSON.stringify(all) } : r));
  // The shots build sends a client's sign-in to the new app; a role that is neither coach's nor admin's gets their own pages.
  const session = authSession('client');
  const user = { ...session.user, app_metadata: { ...session.user.app_metadata, role: 'trial' }, user_metadata: { ...session.user.user_metadata, role: 'trial' } };
  await page.addInitScript((value) => localStorage.setItem('sb-preview-auth-token', JSON.stringify(value)), { ...session, user });
  await page.route('**/auth/v1/user', (route) => route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: JSON.stringify(user) }));
  await page.goto('/profile');
  const main = page.getByRole('main');
  await expect(main.getByRole('heading', { level: 1, name: 'Profile' })).toBeVisible();
  await expect(main).toContainText('Manage your personal information and complete your onboarding assessment');
  await page.getByRole('tab', { name: 'Assessment', exact: true }).click();
  await expect(main.getByRole('heading', { level: 2, name: 'Your answers' })).toBeVisible();
  await expect(main).toContainText('Your answers help build your plan. You can update them any time.');
  await expect(main).not.toContainText("Asha's");
  await page.getByRole('button', { name: 'Edit answers' }).click();
  await expect(main.getByRole('textbox').first()).toHaveValue('Asha Rao');
});

test('Cancel after a save that failed half way reads the profile again and writes nothing', async ({ page }) => {
  await failAssessment(page);
  coach.allow('users', 'onboarding_questionnaire');
  await page.goto(`/clients/${PRIYA_ID}/profile`);
  await page.getByTestId('button-edit-profile').click();
  await page.getByTestId('input-phone').fill('+910000000001');
  await page.getByTestId('input-allergies').fill('Paneer');
  await page.getByTestId('button-edit-profile').click();
  await expect(notices(page)).toContainText('Your edits are still here.');
  const written = coach.writes.length;                                     // the phone number is saved, the assessment isn't
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(fact(page, 'Phone number')).toContainText('+910000000001');
  await expect(page.getByTestId('button-edit-profile')).toHaveText('Edit profile');
  expect(coach.writes).toHaveLength(written);
});

for (const elsewhere of [false, true]) {
  test(`Cancel that reads the profile again: ${elsewhere ? 'focus moved meanwhile stays where it is' : 'the focus comes back to Edit'}`, async ({ page }) => {
    await failAssessment(page);
    coach.allow('users', 'onboarding_questionnaire');
    await page.goto(`/clients/${PRIYA_ID}/profile`);
    await page.getByTestId('button-edit-profile').click();
    await page.getByTestId('input-allergies').fill('Paneer');
    await page.getByTestId('button-edit-profile').click();
    await expect(notices(page)).toContainText('Your edits are still here.');
    let release = () => {};
    const held = new Promise<void>((resolve) => { release = resolve; });
    await page.route(/\/rest\/v1\/onboarding_questionnaire\?select=answers/, async (route) => { await held; await route.fallback(); });
    await page.getByRole('button', { name: 'Cancel' }).click();
    await expect(page.getByRole('status', { name: 'Loading profile' })).toBeVisible();
    if (elsewhere) await clientsLink(page).focus();
    release();
    await expect(page.getByTestId('button-edit-profile')).toBeVisible();
    await expect(elsewhere ? clientsLink(page) : page.getByTestId('button-edit-profile')).toBeFocused();
  });
}

test('what the medical-conditions link opened is not carried to the next client', async ({ page }) => {
  answer(PRIYA_ID, { q62: 'Underactive thyroid' });
  await page.goto(`/clients/${PRIYA_ID}/profile`);
  await page.getByRole('button', { name: 'Open assessment' }).click();
  await expect(page.getByRole('button', { name: /^Health/ })).toHaveAttribute('aria-expanded', 'true');
  await clientsLink(page).click();
  await openFromList(page, 'Asha Rao');
  await page.getByRole('tab', { name: 'Profile', exact: true }).click();
  await page.getByRole('tab', { name: 'Assessment', exact: true }).click();
  await expect(page.getByRole('button', { name: /^About you/ })).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByRole('button', { name: /^Health/ })).toHaveAttribute('aria-expanded', 'false');
});

test('a publish that fails because the connection is gone: the client’s page stays, with the changes and Retry', async ({ page }) => {
  coach.allow('rpc/save_meal_plan');
  // The browser can't keep the changes, so they are only on the screen.
  await page.addInitScript(() => {
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key: string, value: string) {
      if (key.startsWith('dawnage-meal-draft')) throw new DOMException('full', 'QuotaExceededError');
      return set.call(this, key, value);
    };
  });
  await open(page, PRIYA_ID, 'Rice, raw');
  await amount(page, 'Rice, raw').fill('80');
  const gone = '**/rest/v1/**';
  await page.route(gone, (route) => route.abort('failed'));
  const readAgain = page.waitForEvent('requestfailed', (r) => r.method() === 'GET' && r.url().includes('/rest/v1/users?') && r.url().includes(PRIYA_ID));
  await page.getByRole('button', { name: 'Publish to Priya' }).click();
  await readAgain;
  await expect(page.getByRole('main').getByRole('alert')).toContainText("Couldn't publish.");
  await page.waitForTimeout(1500);                                          // whatever is read again has failed by now
  await expect(page.getByText("Couldn't load this client")).toHaveCount(0);
  await expect(summary(page)).toBeVisible();
  await expect(amount(page, 'Rice, raw')).toHaveValue('80');
  await page.unroute(gone);
  await page.getByRole('button', { name: 'Retry' }).click();
  await expect(status(page)).toContainText('Published');
  expect(coach.writes).toHaveLength(1);
});

test('the package isn’t edited from old data when it can’t be read again', async ({ page }) => {
  await open(page, PRIYA_ID, 'Rice, raw');
  const row = (url: URL) => url.pathname.endsWith('/rest/v1/users') && url.search.includes(PRIYA_ID);
  await page.route(row, (route) => route.abort('failed'));
  await summary(page).getByRole('button', { name: 'Edit package' }).click();
  await expect(page.getByRole('region', { name: /^Notifications/ })).toContainText("Couldn't read the package");
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(amount(page, 'Rice, raw')).toBeVisible();
  await page.unroute(row);
  await summary(page).getByRole('button', { name: 'Edit package' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
});

test('a client who can’t be loaded at all says so, and Retry opens the page', async ({ page }) => {
  const row = (url: URL) => url.pathname.endsWith('/rest/v1/users') && url.search.includes(PRIYA_ID);
  await page.route(row, (route) => route.abort('failed'));
  await page.goto(`/clients/${PRIYA_ID}/nutrition`);
  await expect(page.getByRole('alert')).toContainText("Couldn't load this client");
  await page.unroute(row);
  await page.getByRole('button', { name: 'Retry' }).click();
  await expect(amount(page, 'Rice, raw')).toBeVisible();
});

// ------------------------------------------------------------------------- a Profile save goes on when the coach leaves

const notices = (page: Page) => page.getByRole('region', { name: /^Notifications/ });
const allergiesOf = (id: string) => {
  const user = coach.tables.users.find((r) => r.id === id)!;
  const assessment = coach.tables.onboarding_questionnaire.find((r) => r.user_id === id)!;
  return [(user.profile_data as { allergies?: string } | null)?.allergies ?? null, (JSON.parse(assessment.answers as string) as { q64?: string }).q64 ?? null];
};
/** Holds the first write of the save, as a slow connection does, and says with whose sign-in each request of the save was sent. */
const slowSave = async (page: Page) => {
  let release = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  const signedAs: string[] = [];
  await page.route(/\/rest\/v1\/(users|onboarding_questionnaire)\?/, async (route) => {
    if (route.request().method() !== 'PATCH') return route.fallback();
    signedAs.push(route.request().headers().authorization);
    if (new URL(route.request().url()).pathname.endsWith('/users')) await held;
    await route.fallback();
  });
  return { release: () => release(), signedAs };
};
const failAssessment = (page: Page) => page.route('**/rest/v1/onboarding_questionnaire?*', (route) => (route.request().method() === 'PATCH' ? route.abort('failed') : route.fallback()));
/** Types a new allergy on the client's Profile tab and presses Save. */
const saveAllergy = async (page: Page, id: string, allergy: string) => {
  coach.allow('users', 'onboarding_questionnaire');
  await page.goto(`/clients/${id}/profile`);
  await page.getByTestId('button-edit-profile').click();
  await page.getByTestId('input-allergies').fill(allergy);
  const sent = page.waitForRequest((r) => r.method() === 'PATCH' && r.url().includes('/rest/v1/users'));
  await page.getByTestId('button-edit-profile').click();
  await sent;
};

test('leaving right after Save on a slow connection: both places get the new allergy, and the assign step warns for it', async ({ page }) => {
  const { release } = await slowSave(page);
  await saveAllergy(page, PRIYA_ID, 'Paneer');
  await page.getByRole('tab', { name: 'Nutrition', exact: true }).click();
  await expect(amount(page, 'Rice, raw')).toBeVisible();
  release();
  await expect.poll(() => allergiesOf(PRIYA_ID)).toEqual(['Paneer', 'Paneer']);
  await expect(summary(page)).toContainText('Paneer');                    // the header, which was there all along
  await expect(page.getByRole('region', { name: 'About Priya' })).toContainText('Paneer');
  await expect(notices(page)).not.toContainText('profile');
  await page.getByRole('navigation').getByRole('link', { name: 'Templates' }).click();
  await page.getByRole('tab', { name: 'Meal Plan' }).click();
  await page.getByRole('tab', { name: 'Yours' }).click();
  await page.getByRole('list', { name: 'Templates' }).getByRole('button', { name: 'Riya lean 1400' }).click();
  await page.getByRole('button', { name: 'Assign to clients' }).click();
  await page.getByRole('dialog').getByRole('checkbox', { name: 'Priya Nair' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Check 1 client' }).click();
  await expect(page.getByRole('region', { name: /^Check these first/ })).toContainText('Paneer');
});

test('switching to another client during the save changes nothing of theirs', async ({ page }) => {
  const { release } = await slowSave(page);
  const theirs = allergiesOf(ASHA_ID);
  await saveAllergy(page, PRIYA_ID, 'Paneer');
  await clientsLink(page).click();
  await openFromList(page, 'Asha Rao');
  await page.getByRole('tab', { name: 'Profile', exact: true }).click();
  await expect(page.getByTestId('button-edit-profile')).toHaveText('Edit profile');
  release();
  await expect.poll(() => allergiesOf(PRIYA_ID)).toEqual(['Paneer', 'Paneer']);
  expect(allergiesOf(ASHA_ID)).toEqual(theirs);
  await expect(page.getByTestId('button-edit-profile')).toHaveText('Edit profile');
  await expect(notices(page)).not.toContainText('Saved');                  // it would read as Asha's
});

test('signing out during the save: it is finished in the name of the coach who made it', async ({ page }) => {
  const { release, signedAs } = await slowSave(page);
  await saveAllergy(page, PRIYA_ID, 'Paneer');
  await page.getByRole('button', { name: 'Account menu' }).click();
  await page.getByRole('menuitem', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/login/);
  release();
  await expect.poll(() => allergiesOf(PRIYA_ID)).toEqual(['Paneer', 'Paneer']);
  expect(signedAs).toEqual([1, 2].map(() => `Bearer ${authSession('coach').access_token}`));
});

test('the second part fails after the coach has left: a message that stays, with the client’s name', async ({ page }) => {
  const { release } = await slowSave(page);
  await failAssessment(page);
  await saveAllergy(page, PRIYA_ID, 'Paneer');
  await page.getByRole('tab', { name: 'Nutrition', exact: true }).click();
  await expect(amount(page, 'Rice, raw')).toBeVisible();
  release();
  await expect(notices(page)).toContainText("Couldn't finish saving Priya's profile.");
  await expect(notices(page)).toContainText('Allergy warnings may still use the old answer. Open Profile again, enter the changes and save.');
  expect(allergiesOf(PRIYA_ID)[1]).not.toBe('Paneer');
  await page.waitForTimeout(6000);
  await expect(notices(page)).toContainText("Couldn't finish saving Priya's profile.");
  await page.unroute('**/rest/v1/onboarding_questionnaire?*');
  await page.getByRole('tab', { name: 'Profile', exact: true }).click();
  await page.getByTestId('button-edit-profile').click();
  await page.getByTestId('input-allergies').fill('Paneer, cashews');
  await page.getByTestId('button-edit-profile').click();
  await expect(notices(page)).toContainText('Profile saved to your account.');
  await expect(notices(page)).not.toContainText("Couldn't finish");         // it is saved now
});

test('it fails after signing out: the message names nobody', async ({ page }) => {
  const { release } = await slowSave(page);
  await failAssessment(page);
  await saveAllergy(page, PRIYA_ID, 'Paneer');
  await page.getByRole('button', { name: 'Account menu' }).click();
  await page.getByRole('menuitem', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/login/);
  release();
  await expect(notices(page)).toContainText("Couldn't finish saving a profile.");
  await expect(notices(page)).not.toContainText('Priya');
});

test('a new name of one’s own never lands on the account of whoever signs in next', async ({ page }) => {
  coach.allow('users', 'onboarding_questionnaire');
  await page.goto('/profile');
  await page.getByTestId('button-edit-profile').click();
  await page.getByTestId('input-name').fill('Riya Renamed');
  let release = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  await page.route('**/rest/v1/onboarding_questionnaire?*', async (route) => { await held; await route.fallback(); });
  const renamed: string[] = [];
  await page.route('**/auth/v1/**', async (route) => {
    const [method, path] = [route.request().method(), new URL(route.request().url()).pathname];
    if (method === 'PUT') renamed.push(route.request().headers().authorization);
    if (method === 'OPTIONS' || path.endsWith('/logout')) return route.fallback();
    await route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: JSON.stringify(path.endsWith('/user') ? authSession('admin').user : authSession('admin')) });
  });
  const asked = page.waitForRequest((r) => r.url().includes('/rest/v1/onboarding_questionnaire'));
  await page.getByTestId('button-edit-profile').click();
  await asked;
  await page.getByRole('button', { name: 'Account menu' }).click();
  await page.getByRole('menuitem', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/login/);
  await page.getByLabel(/email/i).fill('admin@preview.invalid');
  await page.locator('input[type=password]').fill('fictional');
  await page.getByRole('button', { name: /sign in/i }).click();
  await expect(page).toHaveURL(/\/admin/);
  release();
  await expect(notices(page)).toContainText("Couldn't finish saving a profile.");
  expect(renamed).toEqual([]);
  expect(coach.writes).toEqual([]);
});

test('coming back to Profile during the save: it waits, and shows what was saved', async ({ page }) => {
  const { release } = await slowSave(page);
  await saveAllergy(page, PRIYA_ID, 'Paneer');
  await page.getByRole('tab', { name: 'Check-ins', exact: true }).click();
  await expect(page.getByTestId('button-edit-profile')).toHaveCount(0);    // really gone, not only out of sight
  await page.getByRole('tab', { name: 'Profile', exact: true }).click();
  await expect(page.getByRole('status', { name: 'Loading profile' })).toBeVisible();
  release();
  await page.getByTestId('button-edit-profile').click();
  await expect(page.getByTestId('input-allergies')).toHaveValue('Paneer');
});

test('it fails while the coach is still there: the edits stay in the form, and Save tries again', async ({ page }) => {
  const { release } = await slowSave(page);
  await failAssessment(page);
  release();
  await saveAllergy(page, PRIYA_ID, 'Paneer');
  await expect(notices(page)).toContainText('Your edits are still here.');
  await expect(page.getByTestId('input-allergies')).toHaveValue('Paneer');
  await page.unroute('**/rest/v1/onboarding_questionnaire?*');
  await page.getByTestId('button-edit-profile').click();
  await expect.poll(() => allergiesOf(PRIYA_ID)).toEqual(['Paneer', 'Paneer']);
});

test('the assessment of a client with two assessments: it opens with the latest, and saving changes that one', async ({ page }) => {
  coach.allow('onboarding_questionnaire');
  const mine = coach.tables.onboarding_questionnaire.find((r) => r.user_id === PRIYA_ID)!;
  const second = { ...mine, id: '00000000-0000-4000-8000-0000000000bb', answers: JSON.stringify({ q1: 'Priya from the newer one' }), completed_sections: JSON.stringify([]), created_at: '2026-12-15T00:00:00Z' };
  coach.tables.onboarding_questionnaire = [...coach.tables.onboarding_questionnaire, second];
  // An admin gets the assessment as the form.
  await page.addInitScript((session) => localStorage.setItem('sb-preview-auth-token', JSON.stringify(session)), authSession('admin'));
  await page.route('**/auth/v1/user', (route) => route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: JSON.stringify(authSession('admin').user) }));
  await page.goto(`/clients/${PRIYA_ID}/profile`);
  await page.getByRole('tab', { name: 'Assessment', exact: true }).click();
  await expect(page.getByRole('main')).not.toContainText('Could not load your assessment.');
  const name = page.getByRole('main').getByRole('textbox').first();
  await expect(name).toHaveValue('Priya from the newer one');
  await name.fill('Priya, corrected');
  await page.getByRole('button', { name: 'Save Draft' }).click();
  await expect(notices(page)).toContainText('Your answers have been saved to your account.');
  const answers = (id: unknown) => JSON.parse(coach.tables.onboarding_questionnaire.find((r) => r.id === id)!.answers as string);
  expect(answers(second.id).q1).toBe('Priya, corrected');
  expect(answers(mine.id).q1).toBeUndefined();
});

test('the client header: reasons in the words of Today and Clients, and the diet as the builder says it', async ({ page }) => {
  coach.tables.users = coach.tables.users.map((u) => (u.id === PRIYA_ID ? { ...u, active_meal_plan: JSON.stringify({ calories: 1750, dietType: 'Non-Vegetarian' }) } : u));
  coach.tables.daily_check_ins = coach.tables.daily_check_ins.filter((r) => r.user_id !== PRIYA_ID || String(r.date) < '2026-12-12');
  await page.goto(`/clients/${PRIYA_ID}/profile`);
  await expect(summary(page)).toContainText('Non-vegetarian');
  await expect(summary(page)).not.toContainText('Non-Vegetarian');
  await expect(summary(page).getByTestId('attention-reasons')).toContainText(/No check-in in \d+ days/);
  await expect(summary(page)).not.toContainText('No check-in in 5+ days');
});

const listed = (page: Page, name: string) => page.getByRole('row').filter({ has: page.getByRole('link', { name, exact: true }) });
/** The one chip of the header that names a status. */
const STATUSES = /^(Needs attention|Watch|On track|Not started|Finished)$/;

test('the header says what the list says', async ({ page }) => {
  designRoster(coach.tables);
  addNotCurrent(coach.tables);
  // Another coach took Ishaan on last week: neither the list nor the page of this coach counts that.
  takeOn(coach.tables, ISHAAN, '2026-12-12T10:00:00+05:30', OTHER_COACH_IDS[0]);
  for (const [name, status, reason] of [
    ['Vikram Shah', 'Needs attention', 'Joint pain: Left knee, sharp on squats · No check-in in 6 days'], ['Rahul Iyer', 'Watch', 'Missed sessions: 2 (travel) · No measurements in 18 days'],
    ['Arjun Mehta', 'On track', null], ['Ishaan Bhat', 'Not started', null], ['Dhruv Pillai', 'Finished', null],
  ] as const) {
    await page.goto('/coach/clients');
    await expect(listed(page, name).getByText(STATUSES)).toHaveText([status]);
    await openFromList(page, name);
    await expect(summary(page).getByRole('heading', { name })).toBeVisible();
    await expect(summary(page).getByText(STATUSES)).toHaveText([status]);
    if (reason) await expect(summary(page).getByTestId('attention-reasons')).toHaveText(reason);
    else await expect(summary(page).getByTestId('attention-reasons')).toHaveCount(0);
    await expect(summary(page).getByRole('button', { name: new RegExp(`^${status}`) })).toHaveCount(reason ? 1 : 0);
  }
});

test('a finished client who logs a workout reads “Needs attention” in both places', async ({ page }) => {
  designRoster(coach.tables);
  addNotCurrent(coach.tables);
  coach.tables.workout_logs = [...coach.tables.workout_logs, { id: 'back', user_id: DHRUV.id, date: '2026-12-18', title: 'Full body', content: '{}' }];
  await page.goto('/coach/clients');
  await expect(listed(page, 'Dhruv Pillai').getByText(STATUSES)).toHaveText(['Needs attention']);
  await openFromList(page, 'Dhruv Pillai');
  await expect(summary(page).getByText(STATUSES)).toHaveText(['Needs attention']);
});

test('a client renewed early who then goes quiet is on Today, in the list and on their page', async ({ page }) => {
  designRoster(coach.tables);
  const priya = designClient('Priya').id;
  coach.tables.users = coach.tables.users.map((u) => (u.id === priya ? { ...u, package_start_date: '2027-01-10', package_duration: 6 } : u));   // in 22 days
  coach.tables.daily_check_ins = coach.tables.daily_check_ins.filter((r) => r.user_id !== priya || String(r.date) <= '2026-12-04');
  coach.tables.weekly_check_ins = coach.tables.weekly_check_ins.filter((r) => r.user_id !== priya);
  coach.tables.workout_logs = coach.tables.workout_logs.filter((r) => r.user_id !== priya);
  await page.goto('/coach/today');
  await expect(page.getByRole('region', { name: 'Needs you' }).getByRole('button', { name: /^Show \d+ more/ })).toBeVisible();
  await page.getByRole('button', { name: /^Show \d+ more/ }).click();
  await expect(page.getByRole('article', { name: 'Priya Nair' })).toContainText('No check-in in 15 days');
  await expect(page.getByRole('main')).not.toContainText('started yet');
  await clientsLink(page).click();
  await expect(listed(page, 'Priya Nair')).toContainText('15 days ago');
  const status = await listed(page, 'Priya Nair').getByText(STATUSES).innerText();
  expect(status).toMatch(/^(Needs attention|Watch)$/);
  await openFromList(page, 'Priya Nair');
  await expect(summary(page).getByText(STATUSES)).toHaveText([status]);
  await expect(summary(page).getByTestId('attention-reasons')).toContainText('No check-in in 15 days');
});

test('a client this coach took on last week is current on their page too', async ({ page }) => {
  designRoster(coach.tables);
  addNotCurrent(coach.tables);
  takeOn(coach.tables, ISHAAN, '2026-12-12T10:00:00+05:30');
  await page.goto(`/clients/${ISHAAN.id}/overview`);
  await expect(summary(page).getByText(STATUSES)).toHaveText(['Needs attention']);
});

for (const table of ['workout_logs', 'run_logs', 'meal_logs', 'coach_client_history']) {
  test(`the header gives no status while ${table} can’t be read`, async ({ page }) => {
    designRoster(coach.tables);
    addNotCurrent(coach.tables);
    await page.route(`**/rest/v1/${table}*`, (route) => route.abort('failed'));
    const failed = page.waitForEvent('requestfailed', (r) => r.url().includes(`/rest/v1/${table}`));
    await page.goto(`/clients/${DHRUV.id}/profile`);
    await failed;
    await expect(summary(page).getByRole('heading', { name: 'Dhruv Pillai' })).toBeVisible();
    await page.waitForTimeout(500);   // the other reads have come by now
    await expect(summary(page).getByText(STATUSES)).toHaveCount(0);
  });
}
