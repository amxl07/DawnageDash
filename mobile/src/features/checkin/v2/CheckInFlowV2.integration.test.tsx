/* eslint-disable @typescript-eslint/no-require-imports */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Alert } from 'react-native';

import { dayPlan, mealId, mealLog, planMeal } from '@/features/meals/mealFixture';
import type { DayPlanRead } from '@/features/meals/useDayPlan';
import type { Meals, ShownMeal } from '@/features/meals/useMeals';
import type { LoggedMealType } from '../../../../../shared/meal-log';
import { EMPTY_FORM } from '../model';
import { CheckInFlowV2 } from './CheckInFlowV2';
import { draftProgress } from './checkin-questions';

const TODAY = '2026-09-16';
const LAST = { date: '2026-09-15', morning_weight: 72.6, sleep_hours: 7.5, calorie_intake: 2100, water_liters: 2.4, daily_steps: 8500, protein: 140, carbs: 210, fats: 60,
  energy_level: 6, stress_level: 4, hunger_level: 3, digestion: 'none', workout_status: 'rest_day', workout_performance: null, nutrition_score: 6, notes: null };
let mockParams: Record<string, string> = {};
let mockRows: any[] = [];
let mockDrafts: Record<string, { form: any; step: number; savedAt: number }> = {};
let mockGuard: ((replay: () => void) => Promise<boolean>) | null = null;
let mockMeals: Meals;
let mockDayPlan: DayPlanRead;
const mockSave = jest.fn();
const mockRouter = { canGoBack: () => true, back: jest.fn(), replace: jest.fn(), navigate: jest.fn(), push: jest.fn(), setParams: jest.fn() };

jest.mock('expo-router', () => ({ useRouter: () => mockRouter, useLocalSearchParams: () => mockParams }));
jest.mock('expo-router/react-navigation', () => ({ useScrollToTop: () => {}, useNavigation: () => ({ dispatch: jest.fn() }), usePreventRemove: () => {}, useFocusEffect: (callback: () => void) => { require('react').useEffect(callback, [callback]); } }));
jest.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u' } }) }));
jest.mock('@/hooks/usePlans', () => ({ useUserProfile: () => ({ data: { package_start_date: '2026-09-01' }, isError: false }) }));
jest.mock('@/features/meals/useMeals', () => ({ DAYS_READ: 30, useMeals: () => mockMeals }));
jest.mock('@/features/meals/useDayPlan', () => ({ useDayPlan: () => mockDayPlan }));
jest.mock('@/hooks/useDashboardData', () => ({
  useLatestCheckIn: () => ({ data: undefined }),
  useDailyCheckIns: () => ({ data: mockRows, isLoading: false, isError: false, refetch: jest.fn() }),
}));
jest.mock('@/hooks/useCheckInMutation', () => ({ useCheckInMutation: () => ({ mutateAsync: mockSave }), findPreviousCheckIn: (rows: any[], date: string) => rows?.filter((row) => row.date < date).sort((a, b) => b.date.localeCompare(a.date))[0] ?? null }));
jest.mock('@/hooks/useCheckInDraft', () => ({
  clearCheckInDraftIfUnchanged: jest.fn(async () => true),
  useCheckInDraft: (_user: string, date: string) => require('react').useMemo(() => ({
    loadDraft: async () => mockDrafts[date] ?? null,
    saveDraft: (form: any, step: number) => { mockDrafts[date] = { form: { ...form }, step, savedAt: Date.now() }; },
    saveDraftNow: async (form: any, step: number) => { mockDrafts[date] = { form: { ...form }, step, savedAt: Date.now() }; return true; },
    clearDraft: async () => { delete mockDrafts[date]; return true; },
    draftStatus: 'saved',
  }), [date]),
}));
jest.mock('@/features/health/v2/HealthImportV2', () => ({ HealthImportV2: () => null }));
jest.mock('../checkInOutbox', () => ({ readCheckInOutbox: async () => [], subscribeCheckInDelivery: () => () => {} }));
jest.mock('../checkInExitGuard', () => ({ registerCheckInExitGuard: (next: any) => { mockGuard = next; return () => { if (mockGuard === next) mockGuard = null; }; } }));
jest.mock('@/lib/dates', () => ({ ...jest.requireActual('@/lib/dates'), localDateString: (date?: Date) => date ? jest.requireActual('@/lib/dates').localDateString(date) : '2026-09-16' }));
jest.mock('@react-native-async-storage/async-storage', () => ({ __esModule: true, default: { getItem: async () => null, setItem: async () => undefined } }));
jest.mock('@/theme', () => ({ ...jest.requireActual('@/theme'), useTheme: () => ({ isDark: false }), useMotion: () => ({ reduced: true, enabled: false }) }));
jest.mock('@/lib/offline-state', () => ({ useAppOffline: () => false, useInlineOfflineNotice: () => false }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 47, bottom: 34, left: 0, right: 0 }) }));
jest.mock('react-native-gesture-handler', () => {
  const chain: any = {};
  for (const key of ['runOnJS', 'activeOffsetX', 'failOffsetY', 'onEnd']) chain[key] = () => chain;
  return { Gesture: { Pan: () => chain }, GestureDetector: ({ children }: any) => children };
});
jest.mock('@gorhom/bottom-sheet', () => {
  const React = jest.requireActual('react');
  const { View, TextInput } = jest.requireActual('react-native');
  const Modal = React.forwardRef(function MockModal({ children }: any, ref: any) { React.useImperativeHandle(ref, () => ({ present: () => {}, dismiss: () => {} })); return React.createElement(View, null, children); });
  return { BottomSheetModal: Modal, BottomSheetBackdrop: View, BottomSheetScrollView: View, BottomSheetTextInput: TextInput, useBottomSheetTimingConfigs: (config: unknown) => config };
});

async function choose(question: string, word: string) {
  await screen.findByText(question);
  await fireEvent.press(screen.getByRole('radio', { name: new RegExp(`^${word}(,|$)`) }));
}
async function answerDay(training = 'Rest day') {
  await choose('How is your energy?', 'Good');
  await choose('Where is your stress?', 'Low');
  await choose('How is your hunger?', 'Normal');
  await choose('How is your digestion?', 'Normal');
  await choose('Did you train today?', training);
  if (training === 'Done') await choose('How did it go?', 'Strong');
  await choose('How closely did you follow your plan?', 'On plan');
  await screen.findByText('Review today’s numbers. Tap any row to adjust it.');
}

beforeEach(() => {
  jest.clearAllMocks();
  mockParams = {}; mockRows = [LAST]; mockDrafts = {}; mockGuard = null;
  mockMeals = { state: 'ready', isTrying: false, logs: [], answers: new Map(), refresh: jest.fn() };
  mockDayPlan = { kind: 'known', plan: null };
  mockSave.mockResolvedValue({ status: 'synced' });
});

it('records a full day offline and shows Saved on this device', async () => {
  mockSave.mockResolvedValue({ status: 'offline' });
  await render(<CheckInFlowV2 />);
  await answerDay();
  await fireEvent.press(screen.getByRole('button', { name: 'All same as last time' }));
  await screen.findByText('That’s today.');
  await fireEvent.press(screen.getByTestId('checkin-save'));
  await screen.findByTestId('checkin-receipt');
  expect(mockSave).toHaveBeenCalledTimes(1);
  expect(mockSave.mock.calls[0][0]).toEqual(expect.objectContaining({ date: TODAY, energy_level: 7, stress_level: 2, notes: null, protein: 140, sleep_hours: 7.5, workout_performance: null }));
  expect(screen.getByText('Saved on this device. It sends when you’re back online.')).toBeTruthy();
});

it('restores a half-finished draft at the first unanswered question', async () => {
  const first = await render(<CheckInFlowV2 />);
  await choose('How is your energy?', 'Good');
  await choose('Where is your stress?', 'Low');
  await choose('How is your hunger?', 'Normal');
  await screen.findByText('How is your digestion?');
  await act(async () => { await mockGuard?.(() => {}); });
  await first.unmount();
  expect(draftProgress(mockDrafts[TODAY].form)).toEqual({ answered: 3, total: 7 });
  await render(<CheckInFlowV2 />);
  expect(await screen.findByText('How is your digestion?')).toBeTruthy();
  expect(screen.getByText('4 of 7')).toBeTruthy();
});

it('keeps an untouched older value', async () => {
  mockRows = [{ ...LAST, date: TODAY }];
  mockParams = { date: TODAY, edit: '1' };
  await render(<CheckInFlowV2 />);
  await fireEvent.press(await screen.findByRole('button', { name: /^Stress: Manageable/ }));
  await choose('Where is your stress?', 'High');
  await screen.findByText('That’s today.');
  await fireEvent.press(screen.getByTestId('checkin-save'));
  await waitFor(() => expect(mockSave).toHaveBeenCalled());
  expect(mockSave.mock.calls[0][0]).toEqual(expect.objectContaining({ energy_level: 6, stress_level: 9, hunger_level: 3 }));
});

it('drops How did it go? when training changes to Rest day', async () => {
  await render(<CheckInFlowV2 />);
  await answerDay('Done');
  await fireEvent.press(screen.getByRole('button', { name: 'All same as last time' }));
  await fireEvent.press(await screen.findByRole('button', { name: /^Training: Done/ }));
  await choose('Did you train today?', 'Rest day');
  await screen.findByText('That’s today.');
  expect(screen.queryByRole('button', { name: /^How it went/ })).toBeNull();
  await fireEvent.press(screen.getByTestId('checkin-save'));
  await waitFor(() => expect(mockSave).toHaveBeenCalled());
  expect(mockSave.mock.calls[0][0]).toEqual(expect.objectContaining({ workout_status: 'rest_day', workout_performance: null }));
});

it('shows the blocked reason and retries', async () => {
  mockSave.mockResolvedValueOnce({ status: 'blocked', failure: { kind: 'permission', retryable: false, code: '42501' } }).mockResolvedValueOnce({ status: 'synced' });
  await render(<CheckInFlowV2 />);
  await answerDay();
  await fireEvent.press(screen.getByRole('button', { name: 'All same as last time' }));
  await fireEvent.press(await screen.findByTestId('checkin-save'));
  expect(await screen.findByText(/This account does not currently have permission/)).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Retry sync' }));
  await screen.findByTestId('checkin-receipt');
  expect(mockSave).toHaveBeenCalledTimes(2);
});

it('flushes the draft when leaving mid-way', async () => {
  await render(<CheckInFlowV2 />);
  await choose('How is your energy?', 'High');
  await choose('Where is your stress?', 'Elevated');
  const replay = jest.fn();
  await act(async () => { await mockGuard?.(replay); });
  expect(replay).toHaveBeenCalled();
  expect(mockDrafts[TODAY].form).toEqual(expect.objectContaining({ energyLevel: 9, stressLevel: 7 }));
});

it('opens the number sheet on a row and commits only on Use this value', async () => {
  await render(<CheckInFlowV2 />);
  await answerDay();
  await fireEvent.press(screen.getByRole('button', { name: /^Weight: not answered/ }));
  await fireEvent.press(screen.getByRole('button', { name: 'Increase Weight' }));
  expect(screen.getByRole('button', { name: /^Weight: not answered/ })).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Use this value' }));
  expect(screen.getByRole('button', { name: /^Weight: 72\.7 kg/ })).toBeTruthy();
});

it('goes back to review from a chip without rewriting the older value', async () => {
  mockRows = [{ ...LAST, date: TODAY }];
  mockParams = { date: TODAY, edit: '1' };
  await render(<CheckInFlowV2 />);
  await fireEvent.press(await screen.findByRole('button', { name: /^Energy: Steady/ }));
  await screen.findByText('How is your energy?');
  await fireEvent.press(screen.getByRole('button', { name: 'Back to review' }));
  await screen.findByText('That’s today.');
  await fireEvent.press(screen.getByTestId('checkin-save'));
  await waitFor(() => expect(mockSave).toHaveBeenCalled());
  expect(mockSave.mock.calls[0][0]).toEqual(expect.objectContaining({ energy_level: 6, stress_level: 4, hunger_level: 3, nutrition_score: 6 }));
});

it('asks before Start again clears the draft', async () => {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  mockDrafts[TODAY] = { form: { ...require('../model').EMPTY_FORM, energyLevel: 7 }, step: 0, savedAt: Date.now() };
  await render(<CheckInFlowV2 />);
  await screen.findByText('Where is your stress?');
  await fireEvent.press(screen.getByRole('button', { name: 'Back' }));
  await fireEvent.press(await screen.findByRole('button', { name: 'Start again' }));
  expect(alert).toHaveBeenCalledWith('Start again?', expect.any(String), expect.any(Array));
  expect(mockDrafts[TODAY]).toBeDefined();
  const confirm = (alert.mock.calls[0][2] as { text: string; onPress?: () => void }[]).find((button) => button.text === 'Start again');
  await act(async () => { confirm?.onPress?.(); });
  await waitFor(() => expect(mockDrafts[TODAY]).toBeUndefined());
  alert.mockRestore();
});

it('Back during the confirm stays where you went', async () => {
  await render(<CheckInFlowV2 />);
  await choose('How is your energy?', 'Good');
  await choose('Where is your stress?', 'Low');
  await screen.findByText('How is your hunger?');
  await fireEvent.press(screen.getByRole('radio', { name: /^Normal/ }));
  await fireEvent.press(screen.getByRole('button', { name: 'Back' }));
  await act(async () => { await new Promise((done) => setTimeout(done, 500)); });
  expect(screen.getByText('Where is your stress?')).toBeTruthy();
});

it('a past day offers Return to today', async () => {
  mockParams = { date: '2026-09-14' };
  await render(<CheckInFlowV2 />);
  await screen.findByText('Recording a past day.');
  await fireEvent.press(screen.getByRole('button', { name: 'Return to today' }));
  await waitFor(() => expect(screen.queryByText('Recording a past day.')).toBeNull());
  expect(screen.getByText('Wednesday, 16 September')).toBeTruthy();
});

describe('the numbers from the day’s meals', () => {
  const FIVE: LoggedMealType[] = ['Breakfast', 'Mid Morning Snack', 'Lunch', 'Evening Snack', 'Dinner'];
  const eaten = (meal_type: LoggedMealType, change: Partial<ShownMeal> = {}): ShownMeal => {
    const { calories, protein, carbs, fats } = planMeal(meal_type);
    return { ...mealLog(), id: mealId(FIVE.indexOf(meal_type) + 1), date: TODAY, meal_type, calories, protein, carbs, fats, delivery: 'synced', ...change };
  };
  const wholeDay = () => FIVE.map((meal) => eaten(meal));
  const withMeals = (logs: ShownMeal[], change: Partial<Meals> = {}) => { mockMeals = { ...mockMeals, logs, ...change }; mockDayPlan = { kind: 'known', plan: dayPlan() }; };
  const row = (name: string) => screen.getByRole('button', { name: new RegExp(`^${name}(, optional)?:`) }).props.accessibilityLabel as string;
  const rows = () => ['Calories', 'Protein', 'Carbs', 'Fats'].map((name) => row(name).split('. Last')[0]);
  const FILLED = ['Calories: 1,445 kcal, from your meals', 'Protein, optional: 100 g, from your meals', 'Carbs, optional: 194 g, from your meals', 'Fats, optional: 31 g, from your meals'];
  const button = () => screen.queryByRole('button', { name: /^Use .* from/ });
  /** Types a number into a row's sheet, or empties the row. */
  const type = async (name: string, text: string) => {
    await fireEvent.press(screen.getByRole('button', { name: new RegExp(`^${name}(, optional)?:`) }));
    if (screen.queryByRole('button', { name: 'Type it' })) await fireEvent.press(screen.getByRole('button', { name: 'Type it' }));
    await fireEvent.changeText(screen.getByLabelText(new RegExp(`^${name} in `)), text);
    await fireEvent.press(screen.getByRole('button', { name: 'Use this value' }));
  };
  const NUMBERS = 'Review today’s numbers. Tap any row to adjust it.';
  const answered = { ...EMPTY_FORM, energyLevel: 7, stressLevel: 2, hungerLevel: 5, digestion: 'none', workoutStatus: 'rest_day', nutritionScore: 9 } as typeof EMPTY_FORM;
  /** Opens the check-in where the client left it: at "Your numbers", with every question answered and no number yet. */
  const openNumbers = async (numbers: Partial<typeof EMPTY_FORM> = {}) => {
    mockDrafts[mockParams.date ?? TODAY] = { form: { ...answered, ...numbers }, step: 0, savedAt: Date.now() };
    const view = await render(<CheckInFlowV2 />);
    await screen.findByText(NUMBERS);
    return view;
  };

  it('are filled in when the day is complete, and are sent as they stand there', async () => {
    withMeals(wholeDay());
    await render(<CheckInFlowV2 />);
    await answerDay();
    expect(rows()).toEqual(FILLED);
    expect(screen.getAllByText('From your meals')).toHaveLength(4);
    expect(row('Weight')).toMatch(/^Weight: not answered/);
    expect(button()).toBeNull();
    // Only what is empty is filled with last time's numbers.
    await fireEvent.press(screen.getByRole('button', { name: 'All same as last time' }));
    await fireEvent.press(await screen.findByTestId('checkin-save'));
    await waitFor(() => expect(mockSave).toHaveBeenCalled());
    expect(mockSave.mock.calls[0][0]).toEqual(expect.objectContaining({ calorie_intake: 1445, protein: 100, carbs: 194, fats: 31, morning_weight: 72.6 }));
  });

  it('are offered by a button when a meal is missing', async () => {
    withMeals(wholeDay().slice(0, 3));
    await openNumbers();
    expect(row('Calories')).toMatch(/^Calories: not answered/);
    expect(screen.queryByText('From your meals')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Use 695 kcal from 3 meals' }));
    expect(rows()).toEqual(['Calories: 695 kcal, from your meals', 'Protein, optional: 26 g, from your meals', 'Carbs, optional: 114 g, from your meals', 'Fats, optional: 10 g, from your meals']);
    expect(button()).toBeNull();
  });

  it('come from one meal, and leave out what it doesn’t say', async () => {
    withMeals([eaten('Lunch', { protein: null }), eaten('Dinner', { status: 'skipped', calories: null, protein: null, carbs: null, fats: null })]);
    await openNumbers();
    await fireEvent.press(screen.getByRole('button', { name: 'Use 195 kcal from 1 meal' }));
    expect(rows()[1]).toBe('Protein, optional: not answered');
  });

  it('are offered to a client without a plan too: nobody knows when their day is complete', async () => {
    withMeals(wholeDay().map((log) => ({ ...log, status: 'other', planned: null })));
    mockDayPlan = { kind: 'known', plan: null };
    await openNumbers();
    expect(screen.queryByText('From your meals')).toBeNull();
    expect(screen.getByRole('button', { name: 'Use 1,445 kcal from 5 meals' })).toBeOnTheScreen();
  });

  it('a number of their own stays', async () => {
    withMeals(wholeDay());
    const view = await openNumbers();
    await type('Calories', '1500');
    expect(row('Calories')).toMatch(/^Calories: 1,500 kcal(\.|$)/);
    expect(screen.getAllByText('From your meals')).toHaveLength(3);
    // It stays when the page is left and opened again, and when the meals change.
    await fireEvent.press(screen.getByRole('button', { name: 'Back' }));
    await screen.findByText('How closely did you follow your plan?');
    withMeals([...wholeDay().slice(0, 4), eaten('Dinner', { status: 'other', calories: 900 })]);
    await view.rerender(<CheckInFlowV2 />);
    await choose('How closely did you follow your plan?', 'On plan');
    await screen.findByText(NUMBERS);
    expect(row('Calories')).toMatch(/^Calories: 1,500 kcal(\.|$)/);
    // Also the very number of the meals is theirs once they have typed it.
    await type('Protein', '99');
    await type('Protein', '100');
    expect(rows()[1]).toBe('Protein, optional: 100 g');
  });

  it('arrive while the page is open: what the client has touched stays, also what they emptied', async () => {
    withMeals([], { state: 'loading' });
    const view = await openNumbers();
    expect(button()).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Add macros' }));
    await type('Protein', '120');
    await type('Fats', '40');
    await type('Fats', '');
    withMeals(wholeDay(), { state: 'ready' });
    await view.rerender(<CheckInFlowV2 />);
    expect(rows()).toEqual([FILLED[0], 'Protein, optional: 120 g', FILLED[2], 'Fats, optional: not answered']);
    // Only once: from now on an empty field is empty because the client wants it so.
    await type('Calories', '');
    await view.rerender(<CheckInFlowV2 />);
    expect(row('Calories')).toMatch(/^Calories: not answered/);
    expect(screen.getByRole('button', { name: 'Use 1,445 kcal from 5 meals' })).toBeOnTheScreen();
  });

  it.each<[string, () => void]>([
    ['the meals are read', () => withMeals(wholeDay(), { state: 'loading' })],
    ['the meals couldn’t be read', () => withMeals(wholeDay(), { state: 'error' })],
    ['the plan is read', () => { withMeals(wholeDay()); mockDayPlan = { kind: 'loading' }; }],
    ['the plan couldn’t be read', () => { withMeals(wholeDay()); mockDayPlan = { kind: 'error', title: 'Meal plan didn’t load', onRetry: jest.fn() }; }],
    ['nothing was logged', () => withMeals([])],
    ['no meal says how much it had', () => withMeals([eaten('Lunch', { status: 'other', photo: 'a', calories: null, protein: null, carbs: null, fats: null })])],
    ['the check-in wouldn’t take the number', () => withMeals([eaten('Lunch', { calories: 15000 }), eaten('Dinner', { calories: 15000 })])],
  ])('nothing is filled or offered when %s', async (_when, set) => {
    set();
    await openNumbers();
    expect(row('Calories')).toMatch(/^Calories: not answered/);
    expect(button()).toBeNull();
    expect(screen.queryByText('From your meals')).toBeNull();
  });

  it('a draft that has numbers isn’t touched; the button offers what it lacks', async () => {
    withMeals(wholeDay());
    const view = await openNumbers({ morningWeight: 72 });
    expect(row('Calories')).toMatch(/^Calories: not answered/);
    expect(screen.getByRole('button', { name: 'Use 1,445 kcal from 5 meals' })).toBeOnTheScreen();
    await view.unmount();
    await openNumbers({ calorieIntake: 1800 });
    expect(row('Calories')).toMatch(/^Calories: 1,800 kcal(\.|$)/);
    expect(button()).toBeNull();
    expect(screen.queryByText('From your meals')).toBeNull();
  });

  it('a check-in that was sent isn’t touched', async () => {
    withMeals(wholeDay());
    mockRows = [LAST, { ...LAST, date: TODAY, calorie_intake: null, protein: null }];
    mockParams = { date: TODAY, edit: '1' };
    await render(<CheckInFlowV2 />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Calories: Not answered. Change' }));
    await screen.findByText(NUMBERS);
    expect(rows().slice(0, 2)).toEqual(['Calories: not answered', 'Protein, optional: not answered']);
    expect(mockDrafts[TODAY]).toBeUndefined();
  });

  it.each<[string, () => void]>([
    ['the last meal was logged after it was sent', () => withMeals(wholeDay().slice(0, 4))],
    ['the meals were still being read when it was sent', () => withMeals([], { state: 'loading' })],
  ])('a check-in that is opened again after sending isn’t touched: %s', async (_when, before) => {
    before();
    mockRows = [{ ...LAST, protein: null, carbs: null, fats: null }];
    const view = await openNumbers();
    await fireEvent.press(screen.getByRole('button', { name: 'Add macros' }));
    await type('Calories', '1800');
    await fireEvent.press(screen.getByRole('button', { name: 'All same as last time' }));
    await fireEvent.press(await screen.findByTestId('checkin-save'));
    await screen.findByTestId('checkin-receipt');
    withMeals(wholeDay(), { state: 'ready' });
    await view.rerender(<CheckInFlowV2 />);
    await fireEvent.press(screen.getByRole('button', { name: 'Edit today’s check-in' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Calories: 1,800 kcal. Change' }));
    await screen.findByText(NUMBERS);
    expect(rows()).toEqual(['Calories: 1,800 kcal', 'Protein, optional: not answered', 'Carbs, optional: not answered', 'Fats, optional: not answered']);
    expect(mockDrafts[TODAY]).toBeUndefined();
    // With a tap they can still have them.
    await type('Calories', '');
    expect(rows()[0]).toBe('Calories: not answered');
    await fireEvent.press(screen.getByRole('button', { name: 'Use 1,445 kcal from 5 meals' }));
    expect(rows()).toEqual(FILLED);
  });

  it('a check-in isn’t touched while it is being sent, also with "Your numbers" open', async () => {
    withMeals([], { state: 'loading' });
    mockRows = [{ ...LAST, protein: null, carbs: null, fats: null }];
    mockSave.mockReturnValue(new Promise(() => undefined));
    const view = await openNumbers();
    await fireEvent.press(screen.getByRole('button', { name: 'Add macros' }));
    await type('Calories', '1800');
    await fireEvent.press(screen.getByRole('button', { name: 'All same as last time' }));
    await fireEvent.press(await screen.findByTestId('checkin-save'));
    await waitFor(() => expect(mockSave).toHaveBeenCalled());
    await fireEvent.press(screen.getByRole('button', { name: 'Calories: 1,800 kcal. Change' }));
    await screen.findByText(NUMBERS);
    withMeals(wholeDay(), { state: 'ready' });
    await view.rerender(<CheckInFlowV2 />);
    expect(rows().slice(0, 2)).toEqual(['Calories: 1,800 kcal', 'Protein, optional: not answered']);
  });

  it('say so only while the meals say the same', async () => {
    withMeals(wholeDay());
    const view = await openNumbers();
    withMeals([...wholeDay().slice(0, 4), eaten('Dinner', { status: 'other', calories: 900 })]);
    await view.rerender(<CheckInFlowV2 />);
    expect(rows()).toEqual(['Calories: 1,445 kcal', ...FILLED.slice(1)]);
    withMeals(wholeDay());
    await view.rerender(<CheckInFlowV2 />);
    expect(rows()).toEqual(FILLED);
  });

  it('are those of the check-in’s own day', async () => {
    withMeals([...wholeDay().map((log) => ({ ...log, date: '2026-09-14' })), eaten('Breakfast')]);
    mockParams = { date: '2026-09-14' };
    await openNumbers();
    expect(rows()).toEqual(FILLED);
    await fireEvent.press(screen.getByRole('button', { name: 'Return to today' }));
    await answerDay();
    expect(screen.getByRole('button', { name: 'Use 400 kcal from 1 meal' })).toBeOnTheScreen();
  });

  it('are filled in once more after "Start again"', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    withMeals(wholeDay());
    await openNumbers();
    await type('Calories', '1500');
    for (let left = 6; left > 0; left -= 1) await fireEvent.press(screen.getByRole('button', { name: 'Back' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Start again' }));
    await act(async () => { (alert.mock.calls[0][2] as { text: string; onPress?: () => void }[]).find((each) => each.text === 'Start again')?.onPress?.(); });
    await answerDay();
    expect(rows()).toEqual(FILLED);
    alert.mockRestore();
  });

  describe('that Nutrition offered to add to a check-in that was sent', () => {
    beforeEach(() => {
      withMeals(wholeDay());
      mockRows = [LAST, { ...LAST, date: TODAY, calorie_intake: null, protein: 140, carbs: null }];
      mockParams = { date: TODAY, edit: '1', meals: '1' };
    });

    it('stand in it, with the macros it lacks; the client sends it', async () => {
      await render(<CheckInFlowV2 />);
      expect(await screen.findByRole('button', { name: 'Calories: 1,445 kcal. Change' })).toBeOnTheScreen();
      expect(screen.getByRole('button', { name: 'Protein: 140 g. Change' })).toBeOnTheScreen();
      expect(screen.getByRole('button', { name: 'Carbs: 194 g. Change' })).toBeOnTheScreen();
      expect(mockRouter.setParams.mock.calls).toEqual([[{ meals: undefined }]]);   // not once more when the page is loaded again
      expect(mockSave).not.toHaveBeenCalled();
      await fireEvent.press(screen.getByTestId('checkin-save'));
      await waitFor(() => expect(mockSave).toHaveBeenCalled());
      expect(mockSave.mock.calls[0][0]).toEqual(expect.objectContaining({ date: TODAY, calorie_intake: 1445, protein: 140, carbs: 194, fats: 60 }));
    });

    it('wait for the meals, and are put in once', async () => {
      withMeals([], { state: 'loading' });
      const view = await render(<CheckInFlowV2 />);
      await screen.findByRole('button', { name: 'Calories: Not answered. Change' });
      withMeals(wholeDay(), { state: 'ready' });
      await view.rerender(<CheckInFlowV2 />);
      await fireEvent.press(screen.getByRole('button', { name: 'Calories: 1,445 kcal. Change' }));
      await screen.findByText(NUMBERS);
      expect(rows()[0]).toBe(FILLED[0]);
      await type('Calories', '');
      await view.rerender(<CheckInFlowV2 />);
      expect(row('Calories')).toMatch(/^Calories: not answered/);
    });

    describe('or to put in place of its old ones', () => {
      beforeEach(() => {
        mockRows = [LAST, { ...LAST, date: TODAY, calorie_intake: 695, protein: 26, carbs: 114, fats: 10 }];
        mockParams = { date: TODAY, edit: '1', meals: 'replace' };
      });

      it('do so, and say where they are from; the client sends them', async () => {
        await render(<CheckInFlowV2 />);
        await fireEvent.press(await screen.findByRole('button', { name: 'Calories: 1,445 kcal. Change' }));
        await screen.findByText(NUMBERS);
        expect(rows()).toEqual(FILLED);
        expect(mockRouter.setParams.mock.calls).toEqual([[{ meals: undefined }]]);
        expect(mockSave).not.toHaveBeenCalled();
        await fireEvent.press(screen.getByRole('button', { name: 'Back to review' }));
        await fireEvent.press(screen.getByTestId('checkin-save'));
        await waitFor(() => expect(mockSave).toHaveBeenCalled());
        expect(mockSave.mock.calls[0][0]).toEqual(expect.objectContaining({ date: TODAY, calorie_intake: 1445, protein: 100, carbs: 194, fats: 31, morning_weight: LAST.morning_weight }));
      });

      it('leave a macro that the meals don’t know as it was', async () => {
        withMeals([...wholeDay().slice(0, 4), eaten('Dinner', { status: 'other', calories: 900, protein: null })]);
        await render(<CheckInFlowV2 />);
        await fireEvent.press(await screen.findByRole('button', { name: 'Protein: 26 g. Change' }));
        await screen.findByText(NUMBERS);
        expect(row('Calories')).toMatch(/, from your meals/);
        expect(row('Protein')).toMatch(/^Protein, optional: 26 g(?!.*from your meals)/);
      });

      it('are sent by nobody when the client leaves', async () => {
        const view = await render(<CheckInFlowV2 />);
        await screen.findByRole('button', { name: 'Calories: 1,445 kcal. Change' });
        await fireEvent.press(screen.getByTestId('checkin-close'));
        await waitFor(() => expect(mockRouter.back).toHaveBeenCalled());
        await view.unmount();
        expect(mockSave).not.toHaveBeenCalled();
      });

      it('are put in once: what they type then is theirs', async () => {
        const view = await render(<CheckInFlowV2 />);
        await fireEvent.press(await screen.findByRole('button', { name: 'Calories: 1,445 kcal. Change' }));
        await screen.findByText(NUMBERS);
        await type('Calories', '1500');
        withMeals([...wholeDay().slice(0, 4), eaten('Dinner', { status: 'other', calories: 900 })]);
        await view.rerender(<CheckInFlowV2 />);
        expect(row('Calories')).toMatch(/^Calories: 1,500 kcal(?!.*from your meals)/);
      });
    });

    it.each(['after', 'while'])('leave it as the client sent it when they are known only %s it was sent', async (when) => {
      withMeals([], { state: 'loading' });
      let arrive = (_result: { status: string }) => {};
      mockSave.mockReturnValue(new Promise((resolve) => { arrive = resolve; }));
      const view = await render(<CheckInFlowV2 />);
      await fireEvent.press(await screen.findByRole('button', { name: 'Calories: Not answered. Change' }));
      await screen.findByText(NUMBERS);
      await type('Calories', '1800');
      await fireEvent.press(screen.getByRole('button', { name: 'Back to review' }));
      await fireEvent.press(screen.getByTestId('checkin-save'));
      const send = () => act(async () => { arrive({ status: 'synced' }); });
      const read = async () => { withMeals(wholeDay(), { state: 'ready' }); await view.rerender(<CheckInFlowV2 />); };
      if (when === 'after') { await send(); await read(); } else { await read(); await send(); }
      expect(await screen.findByTestId('checkin-receipt')).toBeOnTheScreen();
      expect(mockSave.mock.calls.map(([sent]) => [sent.calorie_intake, sent.carbs])).toEqual([[1800, null]]);
      expect(mockDrafts[TODAY]).toBeUndefined();
      expect(mockRouter.setParams.mock.calls).toEqual([[{ meals: undefined }]]);   // or the page would ask for them again when it is loaded anew
    });
  });
});
