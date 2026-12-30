import { act, renderHook, waitFor } from '@testing-library/react-native';

import { registerCheckInExitGuard } from '@/features/checkin/checkInExitGuard';
import { useNotificationRouting } from './useNotificationRouting';

const mockPush = jest.fn();
const mockReplace = jest.fn();
const mockLastResponse = jest.fn();
let responseListener: ((response: any) => void) | undefined;
let mockToday = '2026-09-16';

const mockRouter = { push: mockPush, replace: mockReplace };
jest.mock('expo-router', () => ({ useRouter: () => mockRouter }));
jest.mock('expo-notifications', () => ({
  setNotificationHandler: jest.fn(),
  getLastNotificationResponseAsync: (...args: unknown[]) => mockLastResponse(...args),
  addNotificationResponseReceivedListener: (listener: (response: any) => void) => {
    responseListener = listener;
    return { remove: jest.fn() };
  },
}));
jest.mock('@/lib/reminders', () => ({ reconcile: jest.fn(async () => undefined) }));
jest.mock('@/lib/dates', () => ({ ...jest.requireActual('@/lib/dates'), localDateString: () => mockToday }));

const response = (url: string, more: Record<string, unknown> = {}) => ({ notification: { request: { content: { data: { url, ...more } } } } });

beforeEach(() => {
  jest.clearAllMocks();
  responseListener = undefined;
  mockToday = '2026-09-16';
  mockLastResponse.mockResolvedValue(null);
});

it('opens a cold-start daily reminder for the local date handled', async () => {
  mockLastResponse.mockResolvedValue(response('/check-in'));
  const view = await renderHook(() => useNotificationRouting(true));

  await waitFor(() => expect(mockPush).toHaveBeenCalledWith({
    pathname: '/(app)/daily-check-in',
    params: { date: '2026-09-16' },
  }));
  await view.unmount();
});

it('retains the live daily reminder date through a delayed editor exit', async () => {
  let replay: (() => void) | undefined;
  const unregister = registerCheckInExitGuard(async (next) => { replay = next; return false; });
  const view = await renderHook(() => useNotificationRouting(true));

  await act(async () => { responseListener?.(response('/check-in')); });
  expect(mockPush).not.toHaveBeenCalled();
  mockToday = '2026-09-17';
  await act(async () => { replay?.(); });
  expect(mockReplace).toHaveBeenCalledWith({
    pathname: '/(app)/daily-check-in',
    params: { date: '2026-09-16' },
  });

  expect(mockPush).not.toHaveBeenCalled();
  unregister();
  await view.unmount();
});

it('opens Running for a reply to a run, and Training as before for anything else', async () => {
  const view = await renderHook(() => useNotificationRouting(true));
  await act(async () => { responseListener?.(response('/plans', { view: 'running' })); });
  expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/(app)/(tabs)/plans', params: { view: 'running' } });
  for (const other of [undefined, 'history', 'RUNNING', { view: 'running' }, ['running'], '/(app)/settings']) {
    await act(async () => { responseListener?.(response('/plans', { view: other })); });
    expect(mockPush).toHaveBeenLastCalledWith('/(app)/(tabs)/plans');
  }
  await act(async () => { responseListener?.(response('/weekly-feedback', { view: 'running' })); });
  expect(mockPush).toHaveBeenLastCalledWith('/(app)/weekly-feedback');
  await view.unmount();
});

it('opens Running from a cold start', async () => {
  mockLastResponse.mockResolvedValue(response('/plans', { view: 'running' }));
  const view = await renderHook(() => useNotificationRouting(true));
  await waitFor(() => expect(mockPush).toHaveBeenCalledWith({ pathname: '/(app)/(tabs)/plans', params: { view: 'running' } }));
  await view.unmount();
});

it('opens Nutrition on the day of a meal that the coach answered, also from a cold start', async () => {
  const day = { pathname: '/(app)/(tabs)/nutrition', params: { day: '2026-09-14' } };
  mockLastResponse.mockResolvedValue(response('/nutrition', { day: '2026-09-14', meal_log_id: '22222222-2222-4222-8222-222222222222' }));
  const view = await renderHook(() => useNotificationRouting(true));
  await waitFor(() => expect(mockPush.mock.calls).toEqual([[day]]));
  await act(async () => { responseListener?.(response('/nutrition', { day: '2026-09-14' })); });
  expect(mockPush.mock.calls).toEqual([[day], [day]]);
  await view.unmount();
});

it('leaves the date of today out: tomorrow Nutrition would still be on that day', async () => {
  const view = await renderHook(() => useNotificationRouting(true));
  await act(async () => { responseListener?.(response('/nutrition', { day: '2026-09-16' })); });
  expect(mockPush.mock.calls).toEqual([['/(app)/(tabs)/nutrition']]);
  await view.unmount();
});

it.each([undefined, null, '', 'yesterday', '2026-02-30', '2026-9-14', 20260914, ['2026-09-14'], { day: '2026-09-14' }])('opens Nutrition on today when the notification has no day, or a strange one: %j', async (day) => {
  const view = await renderHook(() => useNotificationRouting(true));
  await act(async () => { responseListener?.(response('/nutrition', { day })); });
  expect(mockPush.mock.calls).toEqual([['/(app)/(tabs)/nutrition']]);
  await view.unmount();
});

it('keeps weekly reminder routing unchanged', async () => {
  const view = await renderHook(() => useNotificationRouting(true));
  await act(async () => { responseListener?.(response('/weekly-feedback')); });
  expect(mockPush).toHaveBeenCalledWith('/(app)/weekly-feedback');
  await view.unmount();
});


it('replaces a loading editor even before its persistence guard registers', async () => {
  const view = await renderHook(() => useNotificationRouting(true, '/daily-check-in'));
  await act(async () => { responseListener?.(response('/check-in')); });
  expect(mockReplace).toHaveBeenCalledWith({ pathname: '/(app)/daily-check-in', params: { date: '2026-09-16' } });
  expect(mockPush).not.toHaveBeenCalled();
  await view.unmount();
});

it('handles a pending cold-start response with the latest route after navigation', async () => {
  let resolveResponse!: (value: ReturnType<typeof response>) => void;
  mockLastResponse.mockReturnValue(new Promise((resolve) => { resolveResponse = resolve; }));
  const view = await renderHook<void, { pathname: string }>(({ pathname }) => useNotificationRouting(true, pathname), { initialProps: { pathname: '/' } });
  const originalListener = responseListener;
  await view.rerender({ pathname: '/daily-check-in' });
  await act(async () => { resolveResponse(response('/check-in')); });
  await waitFor(() => expect(mockReplace).toHaveBeenCalledWith({ pathname: '/(app)/daily-check-in', params: { date: '2026-09-16' } }));
  expect(mockLastResponse).toHaveBeenCalledTimes(1);
  expect(responseListener).toBe(originalListener);
  expect(mockPush).not.toHaveBeenCalled();
  await view.unmount();
});
