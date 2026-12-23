import type { Page } from '@playwright/test';

/**
 * Collects what went wrong on this page: errors nobody caught, and pages that couldn't be drawn. The app catches those itself and says
 * "Something went wrong" in place of the page (PageBoundary), so they never reach `pageerror`.
 */
export async function pageErrors(page: Page): Promise<string[]> {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.exposeFunction('pageNotDrawn', (path: string) => { errors.push(`${path} said "${NOT_DRAWN}"`); });
  await page.addInitScript((text) => {
    let said = false;
    new MutationObserver(() => {
      const says = Array.from(document.querySelectorAll('[role="alert"] p')).some((p) => p.textContent === text);
      if (says && !said) (window as unknown as { pageNotDrawn: (path: string) => void }).pageNotDrawn(location.pathname);
      said = says;
    }).observe(document, { childList: true, subtree: true, characterData: true });
  }, NOT_DRAWN);
  return errors;
}
export const NOT_DRAWN = 'Something went wrong';
