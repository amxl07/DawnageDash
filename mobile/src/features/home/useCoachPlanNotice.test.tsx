import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import { useCoachPlanNotice } from './useCoachPlanNotice';

const mockUpdate = jest.fn();
let mockRows: { id: string }[] = [];
jest.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }));
jest.mock('@/lib/supabase', () => {
  const select = () => ({ eq: () => ({ is: () => ({ order: () => ({ limit: async () => ({ data: mockRows, error: null }) }) }) }) });
  const update = (values: unknown) => ({ eq: async (column: string, id: string) => { mockUpdate(values, column, id); return { error: null }; } });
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
  expect(result.current.notice).toBeNull();
  expect(mockUpdate).toHaveBeenCalledWith({ read_at: expect.any(String) }, 'id', 'n1');
});

test('no unread plan update, no card', async () => {
  mockRows = [];
  const { result } = await renderHook(() => useCoachPlanNotice(), { wrapper });
  await waitFor(() => expect(result.current.loaded).toBe(true), { timeout: 5000 });
  expect(result.current.notice).toBeNull();
});
