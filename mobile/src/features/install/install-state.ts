/**
 * Whether the web app offers to be installed, and how. iPhone: Safari has no install prompt, so a card
 * explains Share → Add to Home Screen; the Home Screen copy keeps its own storage, so the client signs in
 * there. Android Chrome: its own install prompt, captured early (beforeinstallprompt fires once). Nothing
 * shows once the app runs installed (standalone), after it is dismissed, or anywhere else.
 */

export type InstallEnv = { userAgent: string; platform?: string; maxTouchPoints?: number; standalone: boolean; canPrompt: boolean };
export type InstallMode = 'ios-safari' | 'android-prompt' | null;

export const INSTALL_DISMISSED_KEY = 'dawnage-install-dismissed';
export const IOS_INSTALL_COPY = 'Add Dawnage to your Home Screen: Share → Add to Home Screen, then sign in there.';

export function installMode(env: InstallEnv): InstallMode {
  if (env.standalone) return null;
  const ios = /iPhone|iPod|iPad/.test(env.userAgent) || (env.platform === 'MacIntel' && (env.maxTouchPoints ?? 0) > 1);
  if (ios) return 'ios-safari';
  if (/Android/.test(env.userAgent) && env.canPrompt) return 'android-prompt';
  return null;
}

type InstallPromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> };

let deferred: InstallPromptEvent | null = null;
let installed = false;
let version = 0;
const listeners = new Set<() => void>();
const emit = () => { version += 1; listeners.forEach((listener) => listener()); };

export const installStore = {
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  },
  version: () => version,
  canPrompt: () => deferred !== null,
  installed: () => installed,
  /** Shows Chrome's install prompt; true when the client accepted. */
  async prompt(): Promise<boolean> {
    const event = deferred;
    if (!event) return false;
    deferred = null;
    emit();
    await event.prompt();
    const { outcome } = await event.userChoice;
    if (outcome === 'accepted') { installed = true; emit(); }
    return outcome === 'accepted';
  },
};

/** Call once at start-up on web, before the browser fires beforeinstallprompt. */
export function startInstallPromptCapture(target: Pick<Window, 'addEventListener'> | undefined = typeof window === 'undefined' ? undefined : window): void {
  if (!target || typeof target.addEventListener !== 'function') return;
  target.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault(); // keep Chrome's mini-infobar away; the card offers it instead
    deferred = event as InstallPromptEvent;
    emit();
  });
  target.addEventListener('appinstalled', () => {
    deferred = null;
    installed = true;
    emit();
  });
}
