/**
 * Getting in: signing in, creating an account, a forgotten password and its link, and the small pages beside them (privacy,
 * page not found, "the app has moved"). Exactly what is sent to Supabase auth is checked.
 */
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { FAKE_SUPABASE, fakeSupabase } from './fake-supabase';
import { NOW, authSession, recoveryPath } from './fixtures';
import { pageErrors } from './page-errors';

type Role = 'coach' | 'admin' | 'client';
type Fake = Awaited<ReturnType<typeof fakeSupabase>>;

const EMAIL = 'nisha.pillai@example.invalid';
let errors: string[] = [];
test.beforeEach(async ({ page }) => { errors = await pageErrors(page); });
test.afterEach(() => { expect(errors, 'page errors').toEqual([]); });

/** The fake behind the page, signed out unless `signedIn`. */
async function start(page: Page, role: Role = 'coach', signedIn = false): Promise<Fake> {
  await page.clock.setFixedTime(NOW);
  await page.setViewportSize({ width: 1440, height: 900 });
  const fake = await fakeSupabase(page, role);
  if (signedIn) await page.addInitScript((s) => localStorage.setItem('sb-preview-auth-token', s), JSON.stringify(authSession(role)));
  return fake;
}

/** Auth answers this call with an error instead. */
const refuse = (page: Page, path: string, status: number, message: string) => page.route(`${FAKE_SUPABASE}/auth/v1/${path}**`, (route) => (route.request().method() === 'OPTIONS'
  ? route.fallback()
  : route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ code: status, msg: message }) })));

const toasts = (page: Page) => page.getByRole('region', { name: /^Notifications/ });
const heading = (page: Page, name: string) => page.getByRole('heading', { level: 1, name });
const signIn = (page: Page) => page.getByRole('button', { name: /Sign in to Dawnage/i });
const email = (page: Page) => page.getByLabel('Email', { exact: true });
const password = (page: Page) => page.locator('#password');
const confirm = (page: Page) => page.locator('#confirmPassword');
const create = (page: Page) => page.getByRole('button', { name: /Create my account/i });
const proceed = (page: Page) => page.getByRole('button', { name: /Continue/ });
const backToSignIn = (page: Page) => page.getByRole('button', { name: /Back to (login|sign in)/i });
const sent = (fake: Fake, path: string) => fake.auth.filter((c) => c.path === path);

async function chooseCountry(page: Page, name: string) {
  await page.getByRole('combobox').click();
  await page.getByPlaceholder('Search country or code...').fill(name);
  await page.getByRole('option', { name: new RegExp(name) }).first().click();
}

async function fillAboutYou(page: Page) {
  await page.getByLabel('Full name').fill('Nisha Pillai');
  await chooseCountry(page, 'India');
  await page.getByLabel('WhatsApp number').fill('98000 00000');
  await proceed(page).click();
}

async function fillAccount(page: Page, secret = 'secret-123') {
  await email(page).fill(EMAIL);
  await password(page).fill(secret);
  await confirm(page).fill(secret);
}

const ACCOUNT = { full_name: 'Nisha Pillai', phone_number: '+919800000000', country: 'India' };

test.describe('signing in', () => {
  test('Enter in the password field signs in once', async ({ page }) => {
    const fake = await start(page);
    await page.goto('/login');
    await email(page).fill(EMAIL);
    await password(page).fill('secret-123');
    await password(page).press('Enter');
    await expect(page).toHaveURL(/\/coach\/today$/);
    expect(sent(fake, 'token')).toHaveLength(1);
  });

  test('a coach gets to Today, sending the address and password', async ({ page }) => {
    const fake = await start(page);
    await page.goto('/login');
    await expect(heading(page, 'Welcome back')).toBeVisible();
    await expect(email(page)).toBeFocused();
    await email(page).fill(EMAIL);
    await password(page).fill('secret-123');
    await signIn(page).click();
    await expect(page).toHaveURL(/\/coach\/today$/);
    await expect(toasts(page)).toContainText('Welcome back!');
    const [call] = sent(fake, 'token');
    expect(call.query).toEqual({ grant_type: 'password' });
    expect(call.body).toMatchObject({ email: EMAIL, password: 'secret-123' });
  });

  test('a client gets the page that says the app has moved, and can sign out again', async ({ page }) => {
    const fake = await start(page, 'client');
    await page.goto('/login');
    await email(page).fill(EMAIL);
    await password(page).fill('secret-123');
    await signIn(page).click();
    const moved = page.getByTestId('client-app-moved');
    await expect(moved.getByRole('heading', { name: 'Dawnage has a new home' })).toBeVisible();
    await expect(moved).toContainText('Your check-ins, training and nutrition now live in the Dawnage app. It works in this browser, and you can add it to your phone\'s home screen. Sign in there with the same email and password.');
    await expect(page.getByTestId('button-open-client-app')).toHaveAttribute('href', 'https://client.preview.invalid');
    await expect(page.getByTestId('button-open-client-app')).toHaveText('Open the Dawnage app');
    await page.getByTestId('button-moved-sign-out').click();
    await expect(signIn(page)).toBeVisible();
    expect(sent(fake, 'logout')).toHaveLength(1);
  });

  test('a wrong password says so in the same words and stays', async ({ page }) => {
    await start(page);
    await refuse(page, 'token', 400, 'Invalid login credentials');
    await page.goto('/login');
    await email(page).fill(EMAIL);
    await password(page).fill('not-this-one');
    await signIn(page).click();
    await expect(toasts(page)).toContainText('Error');
    await expect(toasts(page)).toContainText('Invalid login credentials');
    await expect(page).toHaveURL(/\/login$/);
    await expect(signIn(page)).toBeEnabled();
    await expect(email(page)).toHaveValue(EMAIL);
  });

  test('a page for people who are signed in shows sign-in instead', async ({ page }) => {
    await start(page);
    await page.goto('/coach/clients');
    await expect(signIn(page)).toBeVisible();
    await expect(page).toHaveURL(/\/login$/);
  });

  test('the password can be shown and hidden', async ({ page }) => {
    await start(page);
    await page.goto('/login');
    await password(page).fill('secret-123');
    await expect(password(page)).toHaveAttribute('type', 'password');
    await page.locator('#password + button').click();
    await expect(password(page)).toHaveAttribute('type', 'text');
    await page.locator('#password + button').click();
    await expect(password(page)).toHaveAttribute('type', 'password');
  });
});

test.describe('creating an account', () => {
  const open = async (page: Page) => {
    await page.goto('/login');
    await page.getByRole('button', { name: /Create an account/ }).click();
    await expect(heading(page, 'Let\'s get started')).toBeVisible();
    await expect(page.getByLabel('Full name')).toBeFocused();
  };

  test('the first step asks for a name, a country and a number, in that order', async ({ page }) => {
    const fake = await start(page);
    await open(page);
    await proceed(page).click();
    await expect(toasts(page)).toContainText('Name required');
    await page.getByLabel('Full name').fill('Nisha Pillai');
    await proceed(page).click();
    await expect(toasts(page)).toContainText('Country required');
    await chooseCountry(page, 'India');
    await proceed(page).click();
    await expect(toasts(page)).toContainText('Phone required');
    await expect(page.getByText('We\'ll use this to connect you with your AI coach on WhatsApp')).toBeVisible();
    await expect(confirm(page)).toHaveCount(0);
    expect(sent(fake, 'signup')).toEqual([]);
  });

  test('as a client: what is sent, and the way back to sign in', async ({ page }) => {
    const fake = await start(page);
    await open(page);
    await fillAboutYou(page);
    await expect(heading(page, 'Secure your account')).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Client' })).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('#accessKey')).toHaveCount(0);
    await email(page).fill(EMAIL);
    await password(page).fill('secret-123');
    await confirm(page).fill('secret-124');
    await expect(page.getByText('Passwords do not match')).toBeVisible();
    await expect(create(page)).toBeDisabled();
    await confirm(page).fill('secret-123');
    await create(page).click();
    await expect(heading(page, 'Check your email')).toBeVisible();
    await expect(page.getByText(`We've sent a verification link to ${EMAIL}. Please check your inbox and confirm your email to access the dashboard.`)).toBeVisible();
    await expect(toasts(page)).toContainText('Success! Please check your email.');
    await expect(toasts(page)).toContainText('We\'ve sent a verification link to your inbox.');
    const [call] = sent(fake, 'signup');
    expect(call.body).toMatchObject({ email: EMAIL, password: 'secret-123' });
    expect((call.body as { data: unknown }).data).toEqual({ ...ACCOUNT, role: 'client' });
    expect(sent(fake, 'signup')).toHaveLength(1);
    await backToSignIn(page).click();
    await expect(signIn(page)).toBeVisible();
  });

  test('as a coach: only with the access key, and told that an admin approves it', async ({ page }) => {
    const fake = await start(page);
    await open(page);
    await page.getByRole('tab', { name: 'Coach' }).click();
    await fillAboutYou(page);
    await fillAccount(page);
    await page.locator('#accessKey').fill('wrong-key');
    await create(page).click();
    await expect(toasts(page)).toContainText('Invalid Coach Access Key');
    expect(sent(fake, 'signup')).toEqual([]);
    await page.locator('#accessKey').fill('fictional-coach-key');
    await create(page).click();
    await expect(heading(page, 'Check your email')).toBeVisible();
    await expect(toasts(page)).toContainText('An admin will approve your coach access; until then you\'ll see the client view.');
    expect((sent(fake, 'signup')[0].body as { data: unknown }).data).toEqual({ ...ACCOUNT, role: 'coach' });
  });

  test('Back returns to the first step with what was typed, and Sign in leaves', async ({ page }) => {
    await start(page);
    await open(page);
    await fillAboutYou(page);
    await page.getByRole('button', { name: 'Back', exact: true }).click();
    await expect(page.getByLabel('Full name')).toHaveValue('Nisha Pillai');
    await expect(page.getByLabel('WhatsApp number')).toHaveValue('9800000000');
    await page.getByRole('button', { name: /Already have an account\?\s*Sign in/ }).click();
    await expect(signIn(page)).toBeVisible();
  });

  test('a double click on Continue or Back presses one button, not also the one that takes its place', async ({ page }) => {
    const fake = await start(page);
    await open(page);
    await fillAboutYou(page);
    await fillAccount(page);   // filled, so a second press on "Create my account" would send
    const back = page.getByRole('button', { name: 'Back', exact: true });
    await back.click();
    await proceed(page).dblclick();
    await expect(heading(page, 'Secure your account')).toBeVisible();
    await expect(create(page)).toBeEnabled();
    expect(sent(fake, 'signup')).toEqual([]);
    await back.dblclick();
    await expect(heading(page, 'Let\'s get started')).toBeVisible();
    await page.waitForTimeout(300);
    await expect(heading(page, 'Let\'s get started')).toBeVisible();
  });

  test('Enter in the first step sends nothing', async ({ page }) => {
    const fake = await start(page);
    await open(page);
    await page.getByLabel('Full name').fill('Nisha Pillai');
    await chooseCountry(page, 'India');
    await page.getByLabel('WhatsApp number').fill('98000 00000');
    await page.getByLabel('WhatsApp number').press('Enter');
    await page.getByLabel('Full name').press('Enter');
    await page.waitForTimeout(300);
    await expect(heading(page, 'Let\'s get started')).toBeVisible();
    expect(fake.auth.filter((c) => c.method === 'POST')).toEqual([]);
  });

  test('a refusal from auth is shown as it is', async ({ page }) => {
    await start(page);
    await refuse(page, 'signup', 422, 'User already registered');
    await open(page);
    await fillAboutYou(page);
    await fillAccount(page);
    await create(page).click();
    await expect(toasts(page)).toContainText('User already registered');
    await expect(create(page)).toBeEnabled();
  });
});

test.describe('a forgotten password', () => {
  const open = async (page: Page) => {
    await page.goto('/login');
    await page.getByRole('button', { name: /Forgot/ }).click();
    await expect(heading(page, 'Reset password')).toBeVisible();
    await expect(email(page)).toBeFocused();
  };
  const send = (page: Page) => page.getByRole('button', { name: /Send reset link/i });

  test('the link is asked for with the address it leads back to', async ({ page, baseURL }) => {
    const fake = await start(page);
    await open(page);
    await email(page).fill(EMAIL);
    await send(page).click();
    await expect(heading(page, 'Check your email')).toBeVisible();
    await expect(page.getByText(`We've sent a password reset link to ${EMAIL}. Click the link in the email to set a new password.`)).toBeVisible();
    const [call] = sent(fake, 'recover');
    expect(call.query).toEqual({ redirect_to: `${baseURL}/reset-password` });
    expect(call.body).toMatchObject({ email: EMAIL });
    await backToSignIn(page).click();
    await expect(signIn(page)).toBeVisible();
  });

  test('a failure is shown, and Back leaves without sending', async ({ page }) => {
    const fake = await start(page);
    await open(page);
    await email(page).fill(EMAIL);
    await backToSignIn(page).click();
    await expect(signIn(page)).toBeVisible();
    expect(sent(fake, 'recover')).toEqual([]);
    await refuse(page, 'recover', 429, 'Email rate limit exceeded');
    await page.getByRole('button', { name: /Forgot/ }).click();
    await email(page).fill(EMAIL);
    await send(page).click();
    await expect(toasts(page)).toContainText('Email rate limit exceeded');
    await expect(send(page)).toBeEnabled();
  });

  const reset = (page: Page) => page.getByRole('button', { name: /^Reset password$/i });

  test('the link from the email sets a new password and signs out', async ({ page }) => {
    const fake = await start(page);
    await page.goto(recoveryPath('coach'));
    await expect(heading(page, 'Set new password')).toBeVisible();
    await expect(page.locator('#new-password')).toBeFocused();
    await page.locator('#new-password').fill('secret-123');
    await page.locator('#confirm-password').fill('secret-124');
    await reset(page).click();
    await expect(toasts(page)).toContainText('Passwords don\'t match');
    expect(sent(fake, 'user').filter((c) => c.method === 'PUT')).toEqual([]);
    await page.locator('#new-password + button').click();
    await expect(page.locator('#new-password')).toHaveAttribute('type', 'text');
    await expect(page.locator('#confirm-password')).toHaveAttribute('type', 'text');
    await page.locator('#confirm-password').fill('secret-123');
    await reset(page).click();
    await expect.poll(() => sent(fake, 'logout').length).toBe(1);
    expect(sent(fake, 'user').filter((c) => c.method === 'PUT').map((c) => c.body)).toMatchObject([{ password: 'secret-123' }]);
    // Where the page goes next: the sign-in form, signed out.
    await expect(signIn(page)).toBeVisible();
    await expect(page).toHaveURL(/\/login$/);
    expect(await page.evaluate(() => [sessionStorage.getItem('dawnage_password_recovery'), localStorage.getItem('sb-preview-auth-token')])).toEqual([null, null]);
  });

  test('a refused password is shown and stays on the form', async ({ page }) => {
    await start(page);
    await page.route(`${FAKE_SUPABASE}/auth/v1/user`, (route) => (route.request().method() !== 'PUT' ? route.fallback()
      : route.fulfill({ status: 422, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ code: 422, msg: 'New password should be different from the old password.' }) })));
    await page.goto(recoveryPath('coach'));
    await page.locator('#new-password').fill('secret-123');
    await page.locator('#confirm-password').fill('secret-123');
    await reset(page).click();
    await expect(toasts(page)).toContainText('New password should be different from the old password.');
    await expect(reset(page)).toBeEnabled();
  });

  test('without a link the reset page goes to sign-in', async ({ page }) => {
    await start(page);
    await page.goto('/reset-password');
    await expect(signIn(page)).toBeVisible();
    await expect(page).toHaveURL(/\/login$/);
  });
});

/** The address the policy gives, read from the page's source: the one real address stays in one place. */
const CONTACT = readFileSync('client/src/pages/Privacy.tsx', 'utf8').match(/CONTACT_EMAIL = "([^"]+)"/)![1];

/** The policy, word for word: a legal text. */
const POLICY = [
  'Privacy policy',
  'Last updated 1 January 2027',
  'Who we are',
  'Dawnage is an online fitness coaching service. The Dawnage app and dashboard let you share your progress with your coach, who uses it to build and adjust your training and nutrition plan.',
  'What we collect',
  'Account details: your name, email address, phone number and country.',
  'Your onboarding questionnaire: goals, training background and the health information you choose to share with your coach.',
  'What you log: daily check-ins (such as weight, sleep, steps, food intake, water, energy, hunger, stress, digestion and notes), body measurements, workout logs, weekly feedback and progress photos.',
  'Meals you log: the foods and amounts, notes, and photos if you add them.',
  'Runs you log: distance, time, effort, notes, and heart rate or pain if you enter them.',
  'Notifications: if you allow them in the phone app, a code for your device and its time zone, so that we can send them.',
  'Apple Health and Health Connect: only if you allow it, the app reads your weight, steps, nutrition and water so you can choose to add them to a check-in. Values only leave your phone when you submit a check-in. We never write to Apple Health or Health Connect, and we never use health data for advertising.',
  'App diagnostics: if the app fails, it may send a technical error report. These reports exclude your answers, health values, photos and account identifiers.',
  'How we use it',
  'To provide your coaching: your coach reviews your logs, photos and feedback to plan and adjust your program.',
  'We do not sell your data, show you ads, or share your data with advertisers or data brokers.',
  'Who can see it',
  'You, the coach assigned to you, and Dawnage administrators. Progress photos and meal photos are stored privately and are shown only through short-lived links.',
  'Notifications travel through Expo and through Apple or Google.',
  'Your data is stored with our hosting provider, Supabase, in the Asia-Pacific (Sydney) region.',
  'How long we keep it, and deleting it',
  'We keep your data while your account is active.',
  'Photos of meals are deleted about 60 days after the meal. The foods and numbers stay.',
  'You can delete your account at any time in the app: You → Delete account. This permanently deletes your profile, check-ins, measurements, workouts, runs, meals, weekly feedback, progress photos and meal photos. Payment records are kept for accounting, without being linked to you.',
  `You can also ask us to access, correct or delete your data by emailing ${CONTACT}.`,
  'Children',
  'Dawnage is not intended for children.',
  'Changes',
  'If we change this policy we will update this page and the date below.',
  `Questions: ${CONTACT}`,
];

test.describe('the small pages', () => {
  const policy = (page: Page) => page.locator('h1', { hasText: 'Privacy policy' }).locator('xpath=..').locator('h1, h2, p');

  for (const [who, signedIn, role] of [['signed out', false, 'coach'], ['a coach', true, 'coach'], ['a client', true, 'client']] as const) {
    test(`the privacy policy, word for word: ${who}`, async ({ page }) => {
      await start(page, role, signedIn);
      await page.goto('/privacy');
      await expect(heading(page, 'Privacy policy')).toBeVisible();
      await expect(policy(page)).toHaveText(POLICY);
      await expect(page.getByRole('heading', { level: 2 })).toHaveCount(7);
    });
  }

  test('page not found, signed out: the link leads to sign-in', async ({ page }) => {
    await start(page);
    await page.goto('/does-not-exist');
    await expect(heading(page, 'Page not found')).toBeVisible();
    await page.getByRole('link', { name: 'Go to the home page' }).click();
    await expect(signIn(page)).toBeVisible();
  });

  test('page not found, inside the coach\'s shell: the link leads to Today', async ({ page }) => {
    await start(page, 'coach', true);
    await page.goto('/does-not-exist');
    await expect(heading(page, 'Page not found')).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
    await page.getByRole('link', { name: 'Go to the home page' }).click();
    await expect(page).toHaveURL(/\/coach\/today$/);
  });
});

test.describe('on a phone, and for screen readers and password managers', () => {
  const phone = async (page: Page, width = 390, height = 844) => page.setViewportSize({ width, height });
  const tall = async (page: Page, ...controls: ReturnType<Page['locator']>[]) => {
    for (const control of controls) {
      const box = (await control.boundingBox())!;
      expect(box.height, await control.evaluate((el) => el.outerHTML.slice(0, 120))).toBeGreaterThanOrEqual(43.5);
    }
  };
  const readable = async (page: Page) => {
    for (const input of await page.locator('input:visible').all()) await expect(input).toHaveCSS('font-size', '16px');
  };
  const noSideways = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);

  test('sign-in: named show-password button, autocomplete, 44px targets, 16px inputs, no sideways scroll at 320', async ({ page }) => {
    await start(page);
    await phone(page, 320, 700);
    await page.goto('/login');
    await expect(heading(page, 'Welcome back')).toBeVisible();
    await expect(email(page)).toHaveAttribute('autocomplete', 'email');
    await expect(password(page)).toHaveAttribute('autocomplete', 'current-password');
    const show = page.getByRole('button', { name: 'Show password' });
    await tall(page, signIn(page), show, email(page), password(page), page.getByRole('button', { name: /Forgot/ }), page.getByRole('button', { name: /Create an account/ }));
    expect((await show.boundingBox())!.width).toBeGreaterThanOrEqual(43.5);
    await show.click();
    await expect(password(page)).toHaveAttribute('type', 'text');
    await page.getByRole('button', { name: 'Hide password' }).click();
    await expect(password(page)).toHaveAttribute('type', 'password');
    await readable(page);
    await noSideways(page);
  });

  test('sign-in with the keyboard open: the button can be scrolled to and pressed', async ({ page }) => {
    const fake = await start(page);
    await phone(page, 320, 320);
    await page.goto('/login');
    await email(page).fill(EMAIL);
    await password(page).fill('secret-123');
    await signIn(page).scrollIntoViewIfNeeded();
    await expect(signIn(page)).toBeInViewport({ ratio: 1 });
    await signIn(page).click();
    await expect.poll(() => sent(fake, 'token').length).toBe(1);
  });

  test('creating an account: labelled fields, autocomplete and targets on both steps', async ({ page }) => {
    await start(page);
    await phone(page, 320, 700);
    await page.goto('/login');
    await page.getByRole('button', { name: /Create an account/ }).click();
    await expect(page.getByLabel('Full name')).toHaveAttribute('autocomplete', 'name');
    await expect(page.getByLabel('WhatsApp number')).toHaveAttribute('autocomplete', 'tel-national');
    await expect(page.getByRole('combobox', { name: 'Country' })).toBeVisible();
    await expect(page.getByRole('textbox', { name: 'Country code' })).toBeVisible();
    await tall(page, proceed(page), page.getByRole('combobox'), page.getByRole('tab', { name: 'Client' }), page.getByRole('tab', { name: 'Coach' }));
    await readable(page);
    await noSideways(page);
    await fillAboutYou(page);
    await expect(email(page)).toHaveAttribute('autocomplete', 'email');
    await expect(password(page)).toHaveAttribute('autocomplete', 'new-password');
    await expect(confirm(page)).toHaveAttribute('autocomplete', 'new-password');
    await confirm(page).fill('x');
    await expect(confirm(page)).toHaveAccessibleDescription('Passwords do not match');
    await page.getByRole('tab', { name: 'Coach' }).click();
    const back = page.getByRole('button', { name: 'Back', exact: true });
    await tall(page, back, create(page), page.locator('#accessKey'), page.getByRole('button', { name: 'Show password' }));
    expect((await back.boundingBox())!.width).toBeGreaterThanOrEqual(43.5);
    await readable(page);
    await noSideways(page);
  });

  test('forgotten password and reset: sentence case, targets, named show-password', async ({ page }) => {
    await start(page);
    await phone(page);
    await page.goto('/login');
    await page.getByRole('button', { name: /Forgot/ }).click();
    const back = page.getByRole('button', { name: 'Back to sign in', exact: true });
    await tall(page, back, page.getByRole('button', { name: 'Send reset link', exact: true }));
    await email(page).fill(EMAIL);
    await page.getByRole('button', { name: 'Send reset link', exact: true }).click();
    // The confirmation, not the form on its way out: that one's button is gone while it is being measured.
    await expect(heading(page, 'Check your email')).toBeVisible();
    await tall(page, back);
    await page.goto(recoveryPath('coach'));
    await expect(page.locator('#new-password')).toHaveAttribute('autocomplete', 'new-password');
    await expect(page.locator('#confirm-password')).toHaveAttribute('autocomplete', 'new-password');
    await tall(page, page.getByRole('button', { name: 'Reset password', exact: true }), page.getByRole('button', { name: 'Show password' }));
    await readable(page);
    await noSideways(page);
  });

  test('the privacy policy is a card no wider than 720px', async ({ page }) => {
    await start(page);
    await page.goto('/privacy');
    const card = page.locator('h1', { hasText: 'Privacy policy' }).locator('xpath=..');
    await expect(card).not.toHaveCSS('box-shadow', 'none');
    expect((await card.boundingBox())!.width).toBeLessThanOrEqual(720);
    await phone(page, 320, 700);
    await noSideways(page);
  });

  test('page not found and the moved app: 44px targets', async ({ page }) => {
    await start(page, 'client');
    await phone(page);
    await page.goto('/does-not-exist');
    await tall(page, page.getByRole('link', { name: 'Go to the home page' }));
    await page.goto('/login');
    await email(page).fill(EMAIL);
    await password(page).fill('secret-123');
    await signIn(page).click();
    await tall(page, page.getByTestId('button-moved-sign-out'), page.getByTestId('button-open-client-app'));
  });
});
