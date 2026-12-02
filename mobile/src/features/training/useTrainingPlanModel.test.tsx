import { renderHook } from '@testing-library/react-native';

import { useTrainingPlanModel } from './useTrainingPlanModel';

let mockProfile: Record<string, unknown>;
let mockOnline = true;
const day = { id: 'd1', day_number: 1, focus: 'Upper', exercises: [], notes: null, updated_at: null };
jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn() }) }));
jest.mock('@/lib/query-client', () => ({ useIsOnline: () => mockOnline }));
jest.mock('@/hooks/usePlans', () => ({
  useUserProfile: () => mockProfile,
  useWorkoutPlan: () => ({ data: { source: 'user', days: [day] }, isLoading: false, isFetching: false, fetchStatus: 'idle', isError: false, refetch: jest.fn() }),
}));
jest.mock('@/hooks/usePlanProgress', () => ({ usePlanProgress: () => ({ statuses: { 1: 'today' }, isLoading: false, isFetching: false, fetchStatus: 'idle', isError: false, refetch: jest.fn() }) }));
jest.mock('@/hooks/usePlanProvenance', () => ({ usePlanProvenance: () => ({ hasChanged: false, markSeen: jest.fn(), ready: true, updatedAt: null }) }));

const profile = { training_note: null, cardio_note: null, steps_note: null, active_workout_plan: '{"level":"Beginner","workoutType":"Gym","subCategory":null,"daysPerWeek":3}' };

it('offline, a failed profile refresh with saved data keeps today\'s day startable and shows no error card', async () => {
  mockOnline = false;
  mockProfile = { data: profile, isLoading: false, isFetching: false, fetchStatus: 'idle', isError: true, refetch: jest.fn() };
  const { result } = await renderHook(useTrainingPlanModel);
  expect(result.current.statusOf(1)).toBe('today');
  expect(result.current.focusedDay?.id).toBe('d1');
  expect(result.current.errors).toEqual([]);
});

it('online, the same failed refresh still offers a retry', async () => {
  mockOnline = true;
  mockProfile = { data: profile, isLoading: false, isFetching: false, fetchStatus: 'idle', isError: true, refetch: jest.fn() };
  const { result } = await renderHook(useTrainingPlanModel);
  expect(result.current.errors.map((error) => error.key)).toEqual(['profile']);
  expect(result.current.statusOf(1)).toBe('today');
});
