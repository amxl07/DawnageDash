import { expect, type Page } from '@playwright/test';

/** What the tests of the signed-in app share. */

export async function signIn(page: Page) {
  await page.goto('/');
  await page.getByRole('textbox', { name: 'Email' }).fill('alex@example.invalid');
  await page.getByRole('textbox', { name: 'Password' }).fill('fictional-password');
  await page.getByTestId('auth-submit').click();
  await expect(page.getByTestId('home-screen')).toBeVisible();
}

/** What is read or tapped and stands beyond the edge of the screen, but for a row that scrolls by itself. */
export const beyondTheEdge = (page: Page) => page.evaluate(() => {
  const out = [...document.querySelectorAll<HTMLElement>('body *')].filter((element) => {
    const { width, left, right } = element.getBoundingClientRect();
    const says = element.matches('input, textarea, button, [role]') || [...element.childNodes].some((node) => node.nodeType === Node.TEXT_NODE && node.textContent?.trim());
    if (!says || !width || (right <= window.innerWidth + 1 && left >= -1)) return false;
    for (let parent = element.parentElement; parent; parent = parent.parentElement) if (['auto', 'scroll'].includes(getComputedStyle(parent).overflowX)) return false;
    return true;
  }).map((element) => element.getAttribute('aria-label') ?? element.textContent?.slice(0, 40) ?? element.tagName);
  return document.documentElement.scrollWidth > window.innerWidth ? [...out, 'the page itself'] : out;
});
