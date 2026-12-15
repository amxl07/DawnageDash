import { onlineManager } from '@tanstack/react-query';

import { createQueryClient, refetchOnMountWhenUseful, wireOnlineManager } from './query-client';

const mockRefresh = jest.fn(async () => undefined);
jest.mock('@react-native-community/netinfo', () => ({ addEventListener: jest.fn(() => () => undefined), refresh: () => mockRefresh() }));

afterEach(() => onlineManager.setOnline(true));

it('does not refetch a restored query on mount while offline, but fetches a missing one', () => {
  onlineManager.setOnline(false);
  expect(refetchOnMountWhenUseful({ state: { data: { days: [] } } } as never)).toBe(false);
  expect(refetchOnMountWhenUseful({ state: { data: undefined } } as never)).toBe(true);
  onlineManager.setOnline(true);
  expect(refetchOnMountWhenUseful({ state: { data: { days: [] } } } as never)).toBe(true);
});

it('never pauses queries or saves offline', () => {
  const defaults = createQueryClient().getDefaultOptions();
  expect(defaults.queries?.networkMode).toBe('always');
  expect(defaults.mutations?.networkMode).toBe('always');
});

test('web: the page losing or regaining its connection re-reads it (Chrome never tells NetInfo)', () => {
  const handlers: Record<string, () => void> = {};
  wireOnlineManager({ addEventListener: ((type: string, handler: () => void) => { handlers[type] = handler; }) as Window['addEventListener'] });
  handlers.offline();
  handlers.online();
  expect(mockRefresh).toHaveBeenCalledTimes(2);
});
