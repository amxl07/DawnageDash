/** Where a client's pages live in the URL: /clients/:id/:tab. Pure, so it can be unit-tested without the app. */
export const CLIENT_TABS = ['overview', 'check-ins', 'progress', 'training', 'nutrition', 'feedback', 'profile'] as const;
export type ClientTab = (typeof CLIENT_TABS)[number];
export const CLIENT_TAB_NAMES: Record<ClientTab, string> = {
  overview: 'Overview',
  'check-ins': 'Check-ins',
  progress: 'Progress',
  training: 'Training',
  nutrition: 'Nutrition',
  feedback: 'Weekly feedback',
  profile: 'Profile',
};

export function isClientTab(value: string | undefined): value is ClientTab {
  return !!value && (CLIENT_TABS as readonly string[]).includes(value);
}

export function clientPath(id: string, tab: ClientTab = 'overview'): string {
  return `/clients/${id}/${tab}`;
}

const LEGACY: Record<string, ClientTab> = {
  '/': 'overview',
  '/check-ins': 'check-ins',
  '/measurements': 'progress',
  '/media': 'progress',
  '/plans': 'training',
  '/workout-logs': 'training',
  '/weekly-feedback': 'feedback',
  '/profile': 'profile',
};

/** The tab a pre-redesign client route now belongs to, or null when the path is not a client route. */
export function legacyRouteToTab(path: string): ClientTab | null {
  return LEGACY[path] ?? null;
}
