import { installMode, installStore, startInstallPromptCapture, type InstallEnv } from './install-state';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1';
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
const DESKTOP = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const env = (over: Partial<InstallEnv>): InstallEnv => ({ userAgent: IPHONE, standalone: false, canPrompt: false, ...over });

test('iPhone Safari, not installed: the Add to Home Screen card', () => {
  expect(installMode(env({}))).toBe('ios-safari');
  expect(installMode(env({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', platform: 'MacIntel', maxTouchPoints: 5 }))).toBe('ios-safari');
});

test('opened from the Home Screen (standalone): nothing', () => {
  expect(installMode(env({ standalone: true }))).toBeNull();
  expect(installMode(env({ userAgent: ANDROID, standalone: true, canPrompt: true }))).toBeNull();
});

test('Android Chrome offers its own install prompt once it has fired; desktop shows nothing', () => {
  expect(installMode(env({ userAgent: ANDROID, canPrompt: true }))).toBe('android-prompt');
  expect(installMode(env({ userAgent: ANDROID, canPrompt: false }))).toBeNull();
  expect(installMode(env({ userAgent: DESKTOP, canPrompt: true }))).toBeNull();
});

test('the captured prompt is shown once, and accepting it hides the card', async () => {
  const handlers: Record<string, (event: Event) => void> = {};
  startInstallPromptCapture({ addEventListener: ((type: string, handler: (event: Event) => void) => { handlers[type] = handler; }) as Window['addEventListener'] });
  const event = Object.assign(new Event('beforeinstallprompt'), {
    prompt: jest.fn(async () => undefined), userChoice: Promise.resolve({ outcome: 'accepted' as const }),
  });
  const preventDefault = jest.spyOn(event, 'preventDefault');
  handlers.beforeinstallprompt(event);
  expect(preventDefault).toHaveBeenCalled();
  expect(installStore.canPrompt()).toBe(true);
  await expect(installStore.prompt()).resolves.toBe(true);
  expect(event.prompt).toHaveBeenCalledTimes(1);
  expect(installStore.canPrompt()).toBe(false);
  expect(installStore.installed()).toBe(true);
});
