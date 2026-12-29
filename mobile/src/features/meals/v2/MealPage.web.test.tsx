import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { MealScreen } from './MealPage.web';

/** The file of the page: each question for it is answered by the test, because jest can't load a file with `import()`. That it comes is seen in a browser. */
const mockAsked: { comes: () => void; fails: () => void }[] = [];
let mockHere: unknown = null;
const mockRouter = { canGoBack: jest.fn(() => true), back: jest.fn(), replace: jest.fn() };
let mockParams: Record<string, string>;
jest.mock('./mealFile', () => {
  const { Text } = jest.requireActual('react-native');
  const file = { MealScreen: () => <Text>the meal</Text> };
  return {
    mealFileHere: () => (mockHere ? file : null),
    loadMealFile: () => new Promise((resolve, reject) => { mockAsked.push({ comes: () => resolve(file), fails: () => reject(new Error('404')) }); }),
  };
});
jest.mock('expo-router', () => {
  const { Text } = jest.requireActual('react-native');
  return { useRouter: () => mockRouter, useLocalSearchParams: () => mockParams, useFocusEffect: (effect: () => () => void) => { const isSeen = mockIsSeen; jest.requireActual('react').useEffect(() => (isSeen ? effect() : undefined), [effect, isSeen]); }, Redirect: ({ href }: { href: string }) => <Text>{`to ${href}`}</Text> };
});
/** Whether this is the page that the client is looking at: it stays below another one that was opened from it. */
let mockIsSeen: boolean;
const mockFocus = jest.fn();
jest.mock('@/lib/focusHeader', () => ({ focusHeader: (part: unknown) => mockFocus(part) }));
jest.mock('expo-router/react-navigation', () => ({ useScrollToTop: () => undefined }));
jest.mock('@react-native-async-storage/async-storage', () => ({ __esModule: true, default: { getItem: async () => null, setItem: async () => undefined } }));
jest.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: '11111111-1111-4111-8111-111111111111' } }) }));
jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('@/lib/offline-state', () => ({ useAppOffline: () => false, useInlineOfflineNotice: () => false }));
jest.mock('@/theme', () => ({ ...jest.requireActual('@/theme'), useTheme: () => ({ isDark: false }), useMotion: () => ({ reduced: true, enabled: false }) }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));

const reload = jest.fn();
const server = jest.fn<Promise<{ ok: boolean }>, unknown[]>();
const turn = (what: () => void) => act(async () => { what(); for (let turns = 0; turns < 10; turns += 1) await Promise.resolve(); });
const tryAgain = async () => { await fireEvent.press(screen.getByRole('button', { name: 'Try again' })); };
const isLoading = () => screen.queryByTestId('meal-loading', { includeHiddenElements: true }) !== null;
const FAILED = 'This page couldn’t be loaded';

beforeEach(() => {
  jest.clearAllMocks();
  jest.useFakeTimers({ now: new Date(2026, 11, 29, 18) });
  mockAsked.length = 0;
  mockHere = null;
  mockIsSeen = true;
  mockParams = { day: '2026-12-29', meal: 'Lunch' };
  global.fetch = server as unknown as typeof fetch;
  Object.defineProperty(globalThis, 'location', { configurable: true, value: { href: 'https://app.invalid/meal?day=2026-12-29&meal=Lunch', reload } });
});
afterEach(() => { jest.useRealTimers(); });

it('while its file is on the way the page has its heading and Back, and then it is there', async () => {
  await render(<MealScreen />);
  expect(screen.getByText('Lunch')).toBeOnTheScreen();
  expect(screen.getByText('Meal check-in')).toBeOnTheScreen();
  expect(isLoading()).toBe(true);
  await fireEvent.press(screen.getByRole('button', { name: 'Back' }));
  expect(mockRouter.back).toHaveBeenCalledTimes(1);
  await turn(mockAsked[0].comes);
  expect(screen.getByText('the meal')).toBeOnTheScreen();
});

it('it is there at once when it was loaded ahead', async () => {
  mockHere = true;
  await render(<MealScreen />);
  expect(screen.getByText('the meal')).toBeOnTheScreen();
  expect(mockAsked).toEqual([]);
});

it('its file doesn’t come: the page says so and keeps its way back, and "Try again" asks for the file again', async () => {
  await render(<MealScreen />);
  await turn(mockAsked[0].fails);
  expect(screen.getByText(FAILED)).toBeOnTheScreen();
  expect(screen.getByText('Lunch')).toBeOnTheScreen();
  expect(screen.getByRole('button', { name: 'Back' })).toBeOnTheScreen();
  expect(isLoading()).toBe(false);
  expect(mockFocus).not.toHaveBeenCalled();
  await tryAgain();
  expect(mockFocus).toHaveBeenCalledWith(expect.anything());   // its button is gone, so a reader goes on at the heading
  expect(mockAsked).toHaveLength(2);
  expect(isLoading()).toBe(true);
  await turn(mockAsked[1].comes);
  expect(screen.getByText('the meal')).toBeOnTheScreen();
  expect(reload).not.toHaveBeenCalled();
});

it('it still doesn’t come, but the server answers: the file is of an older version, and the page is loaded anew', async () => {
  server.mockResolvedValue({ ok: true });
  await render(<MealScreen />);
  await turn(mockAsked[0].fails);
  expect(reload).not.toHaveBeenCalled();   // never by itself
  await tryAgain();
  await turn(mockAsked[1].fails);
  expect(server).toHaveBeenCalledWith('https://app.invalid/meal?day=2026-12-29&meal=Lunch', { method: 'HEAD', cache: 'no-store' });
  expect(reload).toHaveBeenCalledTimes(1);
  expect(screen.queryByText(FAILED)).toBeNull();
});

it.each<[string, () => void]>([['nobody answers', () => server.mockRejectedValue(new TypeError('Failed to fetch'))], ['the server has a trouble of its own', () => server.mockResolvedValue({ ok: false })]])('it still doesn’t come and %s: the page stays, because after loading it anew there might be none at all', async (_name, trouble) => {
  trouble();
  await render(<MealScreen />);
  await turn(mockAsked[0].fails);
  await tryAgain();
  await turn(mockAsked[1].fails);
  expect(reload).not.toHaveBeenCalled();
  expect(screen.getByText(FAILED)).toBeOnTheScreen();
  await tryAgain();
  expect(mockAsked).toHaveLength(3);
});

describe('the client is somewhere else by the time that it is known: the app isn’t loaded anew under them', () => {
  let answers: () => void;
  beforeEach(() => { server.mockReturnValue(new Promise((resolve) => { answers = () => resolve({ ok: true }); })); });
  const triedAgain = async () => {
    const page = await render(<MealScreen />);
    await turn(mockAsked[0].fails);
    await tryAgain();
    return page;
  };

  it('left before the file failed again', async () => {
    const { unmount } = await triedAgain();
    await unmount();
    await turn(mockAsked[1].fails);
    await turn(answers);
    expect(reload).not.toHaveBeenCalled();
  });

  it('left between that and the server’s answer', async () => {
    const { unmount } = await triedAgain();
    await turn(mockAsked[1].fails);
    expect(server).toHaveBeenCalledTimes(1);
    await unmount();
    await turn(answers);
    expect(reload).not.toHaveBeenCalled();
  });

  it('another page lies above this one: it says that it couldn’t be loaded, for when they come back', async () => {
    const { rerender } = await triedAgain();
    await turn(mockAsked[1].fails);
    mockIsSeen = false;
    await rerender(<MealScreen />);
    await turn(answers);
    expect(reload).not.toHaveBeenCalled();
    mockIsSeen = true;
    await rerender(<MealScreen />);
    expect(screen.getByText(FAILED)).toBeOnTheScreen();
    await tryAgain();
    await turn(mockAsked[2].fails);
    expect(reload).toHaveBeenCalledTimes(1);
  });
});

it('a strange address leads to Nutrition without waiting for the file', async () => {
  mockParams = { day: '2026-12-29', meal: 'Brunch' };
  await render(<MealScreen />);
  expect(screen.getByText('to /(app)/(tabs)/nutrition')).toBeOnTheScreen();
});
