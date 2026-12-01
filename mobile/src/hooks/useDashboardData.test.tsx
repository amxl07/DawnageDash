import { renderHook, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import { localDateString } from '@/lib/dates';
import { useDailyCheckIns, useRecentCheckIns } from './useDashboardData';

jest.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }));
const mockCalls: unknown[][] = [];
let mockRows: { date: string }[] = [];
jest.mock('@/lib/supabase', () => ({
  supabase: {
    from: (table: string) => {
      const builder = {
        select: (...args: unknown[]) => { mockCalls.push([table, 'select', ...args]); return builder; },
        eq: (...args: unknown[]) => { mockCalls.push(['eq', ...args]); return builder; },
        gte: (...args: unknown[]) => { mockCalls.push(['gte', ...args]); return builder; },
        order: (...args: unknown[]) => { mockCalls.push(['order', ...args]); return Promise.resolve({ data: mockRows, error: null }); },
      };
      return builder;
    },
  },
}));

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

beforeEach(() => { mockCalls.length = 0; });

it('full history downloads newest first, so a server row cap can never drop today, and returns oldest first', async () => {
  mockRows = [{ date: '2026-12-01' }, { date: '2026-11-30' }];
  const { result } = await renderHook(() => useDailyCheckIns(), { wrapper });
  await waitFor(() => expect(result.current.isSuccess).toBe(true));
  expect(mockCalls).toContainEqual(['order', 'date', { ascending: false }]);
  expect(result.current.data?.map((row) => row.date)).toEqual(['2026-11-30', '2026-12-01']);
});

it('full history waits until a screen asks for it', async () => {
  const { result } = await renderHook(() => useDailyCheckIns(false), { wrapper });
  expect(result.current.fetchStatus).toBe('idle');
  expect(mockCalls).toEqual([]);
});

it('everyday screens download only the last five weeks', async () => {
  mockRows = [{ date: '2026-11-30' }, { date: '2026-12-01' }];
  const { result } = await renderHook(() => useRecentCheckIns(), { wrapper });
  await waitFor(() => expect(result.current.isSuccess).toBe(true));
  const from = new Date();
  from.setDate(from.getDate() - 35);
  expect(mockCalls).toContainEqual(['gte', 'date', localDateString(from)]);
  expect(mockCalls).toContainEqual(['order', 'date', { ascending: true }]);
  expect(result.current.data?.map((row) => row.date)).toEqual(['2026-11-30', '2026-12-01']);
});
