/** A client's Progress tab: measurements and photos as a coach sees them, comparing, what fails, and the client's own pages. */
import { expect, test, type Page } from '@playwright/test';
import { ASHA_ID, authSession } from './fixtures';
import { coachPage } from './meal-page';
import { FAKE_SUPABASE } from './fake-supabase';

const coach = coachPage();
const tab = `/clients/${ASHA_ID}/progress`;
const measurements = (page: Page) => page.getByRole('region', { name: 'Measurements' });
const photos = (page: Page) => page.getByRole('region', { name: 'Progress photos' });
const tile = (page: Page, label: string) => measurements(page).getByRole('group', { name: label });
const compare = (page: Page) => page.getByRole('button', { name: 'Compare' });
const ashas = (table: string) => coach.tables[table].filter((r) => r.user_id === ASHA_ID);

// The shots build sends a client's sign-in to the new app. A role that is neither coach's nor admin's gets the same pages a client
// gets without that setting, so their own pages can be opened.
const signInAsClient = async (page: Page) => {
  const session = authSession('client');
  const user = { ...session.user, app_metadata: { ...session.user.app_metadata, role: 'trial' }, user_metadata: { ...session.user.user_metadata, role: 'trial' } };
  await page.addInitScript((value) => localStorage.setItem('sb-preview-auth-token', JSON.stringify(value)), { ...session, user });
  await page.route('**/auth/v1/user', (route) => route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: JSON.stringify(user) }));
};

test('both sections: latest values with the change, one history table, photo sets by week, and nothing to upload', async ({ page }) => {
  await page.goto(tab);
  await expect(page.getByRole('heading', { level: 2, name: 'Measurements' })).toBeVisible();
  await expect(tile(page, 'Waist')).toContainText('80 cm');
  await expect(tile(page, 'Waist')).toContainText('−3.3 cm since 5 Nov');
  await expect(tile(page, 'Arms')).toContainText('No change since 5 Nov');
  const table = measurements(page).getByRole('table');
  await expect(table.getByRole('columnheader')).toHaveText(['Date', 'Chest', 'Waist', 'Hips', 'Thighs', 'Arms']);
  await expect(table.locator('tbody th')).toHaveText(['17 Dec 2026', '3 Dec 2026', '19 Nov 2026', '5 Nov 2026']);
  await expect(measurements(page).getByRole('list', { name: 'Legend' })).toHaveText('ChestWaistHipsThighsArms');
  await expect(photos(page).getByRole('heading', { level: 3 })).toHaveText(['Week 9 · 17 Dec 2026', 'Week 7 · 3 Dec 2026', 'Week 5 · 19 Nov 2026']);
  await expect(photos(page)).toContainText('2 of 4 photos');
  await expect(photos(page).getByText('Not added')).toHaveCount(2);
  await expect(photos(page).getByRole('link', { name: 'Download front photo, 17 Dec' })).toHaveCount(1);
  await expect(page.getByRole('button', { name: /log |add |upload|edit the/i })).toHaveCount(0);
  await expect(page.getByRole('main')).not.toContainText('Total Weight Lost');
});

test('the download link shows when it has the keyboard focus', async ({ page }) => {
  await page.goto(tab);
  const link = photos(page).getByRole('link', { name: 'Download front photo, 17 Dec' });
  await expect(link).toHaveCSS('opacity', '0');
  await link.focus();
  await expect(link).toHaveCSS('opacity', '1');
  // The ring is on the circle inside: the link sits in the corner of a box that cuts off whatever is drawn outside it.
  await expect(link.locator('span')).not.toHaveCSS('box-shadow', 'none');
  await expect(link).toHaveCSS('box-shadow', 'none');
});

test('a part never entered, and a day without one: “–”, not 0', async ({ page }) => {
  coach.tables.body_measurements = coach.tables.body_measurements.map((r) => (r.user_id === ASHA_ID ? { ...r, hips: null } : r));
  await page.goto(tab);
  await expect(tile(page, 'Hips')).toContainText('–');
  await expect(tile(page, 'Hips')).toContainText('Not measured');
  await expect(measurements(page).locator('tbody tr').first().locator('td').nth(2)).toHaveText('–');
});

test('Compare opens with the first and latest sets; angle and set can be changed; focus comes back', async ({ page }) => {
  await page.goto(tab);
  await compare(page).press('Enter');
  const dialog = page.getByRole('dialog', { name: "Compare Asha's photos" });
  const captions = dialog.locator('figcaption');
  await expect(captions).toHaveText(['Week 5 · 19 Nov 2026', 'Week 9 · 17 Dec 2026']);
  await expect(dialog.getByRole('img', { name: /^Front photo/ })).toHaveCount(2);
  await dialog.getByRole('tab', { name: 'Back' }).click();
  await expect(dialog.getByRole('img', { name: /^Back photo/ })).toHaveCount(1);
  await expect(dialog).toContainText('Not added');
  await dialog.getByRole('combobox', { name: 'From' }).click();
  await page.getByRole('option', { name: 'Week 7 · 3 Dec 2026' }).click();
  await expect(captions).toHaveText(['Week 7 · 3 Dec 2026', 'Week 9 · 17 Dec 2026']);
  await expect(dialog.getByRole('img', { name: /^Back photo/ })).toHaveCount(2);
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(compare(page)).toBeFocused();
});

test('one set: nothing to compare with', async ({ page }) => {
  coach.tables.weekly_progress_photos = [ashas('weekly_progress_photos')[0]];
  await page.goto(tab);
  await expect(photos(page).getByRole('heading', { level: 3 })).toHaveCount(1);
  await expect(compare(page)).toHaveCount(0);
});

for (const [what, table, failed, other] of [
  ['photos', 'weekly_progress_photos', "Couldn't load Asha's progress photos", 'Measurements'],
  ['measurements', 'body_measurements', "Couldn't load Asha's measurements", 'Progress photos'],
]) {
  test(`${what} can’t be read: it says so, the other section stays, and Retry reads again`, async ({ page }) => {
    let fail = true;
    // The section's own read; the header's reads of the same table go through.
    await page.route(`${FAKE_SUPABASE}/rest/v1/${table}?*`, (route) => (fail && new URL(route.request().url()).searchParams.get('select') === '*' ? route.abort('failed') : route.fallback()));
    await page.goto(tab);
    const alert = page.getByRole('alert').filter({ hasText: failed });
    await expect(alert).toBeVisible();
    await expect(page.getByRole('region', { name: other }).getByRole('heading', { level: 3 }).first()).toBeVisible();
    await expect(page.getByRole('main')).not.toContainText(/No measurements yet|No progress photos yet/);
    fail = false;
    await alert.getByRole('button', { name: 'Retry' }).click();
    await expect(alert).toHaveCount(0);
    const back = page.getByRole('region', { name: what === 'photos' ? 'Progress photos' : 'Measurements' });
    await expect(back).toContainText(what === 'photos' ? 'Week 9 · 17 Dec 2026' : '80 cm');
  });
}

test('nothing entered: the coach is told whose are missing', async ({ page }) => {
  coach.tables.body_measurements = coach.tables.body_measurements.filter((r) => r.user_id !== ASHA_ID);
  coach.tables.weekly_progress_photos = coach.tables.weekly_progress_photos.filter((r) => r.user_id !== ASHA_ID);
  await page.goto(tab);
  await expect(measurements(page)).toContainText('No measurements yet');
  await expect(measurements(page)).toContainText("Asha hasn't added any.");
  await expect(photos(page)).toContainText('No progress photos yet');
  await expect(photos(page)).toContainText("Asha hasn't added any.");
});

for (const width of [1440, 1024, 390]) {
  test(`${width} wide: the page doesn’t scroll sideways`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(tab);
    await expect(photos(page).getByRole('heading', { level: 3 }).first()).toBeVisible();
    expect(await page.evaluate(() => { const main = document.querySelector('main')!; return main.scrollWidth - main.clientWidth; })).toBe(0);
  });
}

test('a client’s own measurements page keeps its buttons, and a missing part reads “–”', async ({ page }) => {
  coach.tables.body_measurements = coach.tables.body_measurements.map((r) => (r.user_id === ASHA_ID ? { ...r, hips: null } : r));
  await signInAsClient(page);
  await page.goto('/measurements');
  await expect(page.getByTestId('text-measurements-title')).toBeVisible();
  await expect(page.getByTestId('card-measurement-comparison')).toContainText('Not measured');
  await expect(page.getByTestId('card-measurement-comparison')).not.toContainText(/NaN|Week \d/);
  await expect(page.getByTestId('card-measurement-week-0')).toContainText('5 Nov 2026');
  await page.getByTestId('button-log-measurement').click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Edit the measurements for 17 Dec 2026' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
});

test('a client’s own photos page keeps its buttons', async ({ page }) => {
  await signInAsClient(page);
  await page.goto('/media');
  await expect(page.getByTestId('text-media-title')).toBeVisible();
  await page.getByRole('button', { name: 'Log New Photos' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Edit the photos of 17 Dec 2026' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
});

test.describe('on a touch screen', () => {
  test.use({ hasTouch: true, isMobile: true });
  test('the download button is always there, small over the picture and 44px to press', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(tab);
    const link = photos(page).getByRole('link', { name: 'Download front photo, 17 Dec' });
    await expect(link).toHaveCSS('opacity', '1');
    const area = (await link.boundingBox())!;
    expect([area.width, area.height]).toEqual([44, 44]);
    await expect(link).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    expect((await link.locator('span').boundingBox())!.width).toBeLessThanOrEqual(30);
  });
});
