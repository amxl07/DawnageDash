import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import { useCoachPlanNotice } from './useCoachPlanNotice';

const mockUpdate = jest.fn();
let mockRows: { id: string }[] = [];
jest.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }));
jest.mock('@/lib/supabase', () => {
  const select = () => ({ eq: () => ({ is: () => ({ order: () => ({ limit: async () => ({ data: mockRows, error: null }) }) }) }) });
  // Like the real builder: filters chain, and nothing is sent until `then` is called.
  const update = (values: unknown) => {
    const filters: unknown[][] = [];
    const builder: any = {
      eq: (...args: unknown[]) => { filters.push(['eq', ...args]); return builder; },
      is: (...args: unknown[]) => { filters.push(['is', ...args]); return builder; },
      then: (resolve: (value: unknown) => unknown) => { mockUpdate(values, filters); return Promise.resolve({ error: null }).then(resolve); },
    };
    return builder;
  };
  return { supabase: { from: () => ({ select, update }) } };
});

let client: QueryClient;
beforeEach(() => { client = new QueryClient({ defaultOptions: { queries: { retry: false } } }); });
const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;

test('dismiss marks read and hides the card at once', async () => {
  mockRows = [{ id: 'n1' }];
  const { result } = await renderHook(() => useCoachPlanNotice(), { wrapper });
  await waitFor(() => expect(result.current.notice).toEqual({ id: 'n1' }), { timeout: 5000 });
  await act(async () => { result.current.dismiss(); });
  // The cache is cleared synchronously; TanStack schedules the re-render on a timer, which can land late under load.
  expect(client.getQueryData(['notifications', 'u1', 'plan-updated'])).toBeNull();
  await waitFor(() => expect(result.current.notice).toBeNull());
  expect(mockUpdate).toHaveBeenCalledWith({ read_at: expect.any(String) }, [['eq', 'user_id', 'u1'], ['eq', 'kind', 'plan_updated'], ['is', 'read_at', null]]);
});

test('no unread plan update, no card', async () => {
  mockRows = [];
  const { result } = await renderHook(() => useCoachPlanNotice(), { wrapper });
  await waitFor(() => expect(result.current.loaded).toBe(true), { timeout: 5000 });
  expect(result.current.notice).toBeNull();
});
