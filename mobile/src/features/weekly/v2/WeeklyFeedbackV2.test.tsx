import { fireEvent, render, screen } from '@testing-library/react-native';

import { weekLabel, weeklySections, WeeklyFeedbackV2 } from './WeeklyFeedbackV2';

const mockBack = jest.fn();
const mockReplace = jest.fn();
let mockController: Record<string, unknown>;
jest.mock('expo-router', () => ({ useRouter: () => ({ back: mockBack, replace: mockReplace }) }));
jest.mock('expo-router/react-navigation', () => ({ useScrollToTop: () => {} }));
jest.mock('@/hooks/useCoach', () => ({ useCoach: () => ({ data: { kind: 'assigned', coach: { full_name: 'Maya Fernandes' } } }) }));
jest.mock('../useWeeklyFeedbackController', () => ({ useWeeklyFeedbackController: () => mockController }));
jest.mock('@react-native-async-storage/async-storage', () => ({ __esModule: true, default: { getItem: async () => null, setItem: async () => undefined } }));
jest.mock('@/theme', () => ({ ...jest.requireActual('@/theme'), useTheme: () => ({ isDark: false }), useMotion: () => ({ reduced: true, enabled: false }) }));
jest.mock('@/lib/offline-state', () => ({ useAppOffline: () => false, useInlineOfflineNotice: () => false }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 47, bottom: 34, left: 0, right: 0 }) }));
jest.mock('@gorhom/bottom-sheet', () => {
  const React = jest.requireActual('react');
  const { View } = jest.requireActual('react-native');
  const Modal = React.forwardRef(function MockModal({ children }: any, ref: any) { React.useImperativeHandle(ref, () => ({ present: () => {}, dismiss: () => {} })); return React.createElement(View, null, children); });
  return { BottomSheetModal: Modal, BottomSheetBackdrop: View, BottomSheetScrollView: View, useBottomSheetTimingConfigs: (config: unknown) => config };
});

const SENT = { id: 'w1', week_start_date: '2026-11-23', created_at: '2026-11-30T09:00:00Z', overall_feeling: 'Strong week', step_count: '9000', nutrition_adherence: 'Mostly' };
const controller = (extra: Record<string, unknown> = {}) => ({
  submitted: false, isLoading: false, restored: true, user: { id: 'u' }, ownsCurrentForm: true, conflictingReport: null, submissionCommitted: false,
  started: false, step: 0, form: { overall_feeling: 'Good', weekly_wins: '' }, errors: {}, history: [SENT], isError: false, historyReady: true,
  dailyRecordsError: false, inferredReportDate: false, draftStatus: 'saved', submitError: null, exitError: null, submitting: false,
  report: { label: '30 Nov–6 Dec 2026', observations: {} }, scrollRef: { current: null }, errorSummaryRef: { current: null }, stepTitleRef: { current: null },
  start: jest.fn(), refetch: jest.fn(), moveToStep: jest.fn(), continueForward: jest.fn(), updateField: jest.fn(), submit: jest.fn(), validateCurrentStep: jest.fn(() => true),
  ...extra,
});
beforeEach(() => { jest.clearAllMocks(); mockController = controller(); });

test('sections keep every question for review and only answers for history, with units', () => {
  const review = weeklySections({ overall_feeling: 'Good' } as never, false);
  expect(review).toHaveLength(5);
  expect(review[0].rows).toEqual([{ question: 'How are you feeling overall this week?', answer: 'Good' }, { question: 'What were your wins this week?', answer: null }]);
  expect(weeklySections(SENT as never, true).map((section) => section.rows)).toEqual([
    [{ question: 'How are you feeling overall this week?', answer: 'Strong week' }],
    [{ question: 'Did you stick to your nutrition plan?', answer: 'Mostly' }],
    [{ question: "What's your average step count this week?", answer: '9000 steps/day' }],
  ]);
  expect(weekLabel(SENT as never)).toBe('23 Nov–29 Nov 2026');
  expect(weekLabel({ week_start_date: null, created_at: null })).toBe('Date unavailable');
});

test('landing: start, and a past week opens its answers', async () => {
  await render(<WeeklyFeedbackV2 />);
  expect(screen.getByText('A private weekly reflection shared with Maya.')).toBeTruthy();
  await fireEvent.press(screen.getByTestId('weekly-start'));
  expect(mockController.start).toHaveBeenCalled();
  await fireEvent.press(screen.getByRole('button', { name: '23 Nov–29 Nov 2026, Shared with Maya, sent. Open answers' }));
  expect(screen.getByText('Strong week')).toBeTruthy();
});

test('a step shows its real questions; the last step validates before the review', async () => {
  mockController = controller({ started: true, step: 1, form: { nutrition_adherence: 'Yes' } });
  const view = await render(<WeeklyFeedbackV2 />);
  expect(screen.getByText('Step 2 of 5')).toBeTruthy();
  expect(screen.getByRole('radio', { name: 'Yes', selected: true })).toBeTruthy();
  await fireEvent.press(screen.getAllByRole('radio', { name: 'No' })[0]);
  expect(mockController.updateField).toHaveBeenCalledWith('nutrition_adherence', 'No');
  await fireEvent.press(screen.getByTestId('weekly-continue'));
  expect(mockController.continueForward).toHaveBeenCalled();
  expect(screen.getByText('Draft saved on this device.')).toBeTruthy();

  mockController = controller({ started: true, step: 4, validateCurrentStep: jest.fn(() => false) });
  await view.rerender(<WeeklyFeedbackV2 />);
  await fireEvent.press(screen.getByRole('button', { name: 'Review answers' }));
  expect(screen.queryByText('Review feedback')).toBeNull();
});

test('review: edit a step, return to the review, send', async () => {
  mockController = controller({ started: true, step: 4 });
  const view = await render(<WeeklyFeedbackV2 />);
  await fireEvent.press(screen.getByRole('button', { name: 'Review answers' }));
  expect(screen.getByText('Review feedback')).toBeTruthy();
  expect(screen.getAllByText('No answer yet').length).toBeGreaterThan(0);
  await fireEvent.press(screen.getByRole('button', { name: 'Edit Nutrition' }));
  expect(mockController.moveToStep).toHaveBeenCalledWith(1);
  mockController = { ...mockController, step: 1 };
  await view.rerender(<WeeklyFeedbackV2 />);
  await fireEvent.press(screen.getByRole('button', { name: 'Back to review' }));
  await fireEvent.press(screen.getByTestId('weekly-send'));
  expect(mockController.submit).toHaveBeenCalled();
});

test('Back from a step opened from the review drops the shortcut, so the step is validated again going forward', async () => {
  mockController = controller({ started: true, step: 4 });
  const view = await render(<WeeklyFeedbackV2 />);
  await fireEvent.press(screen.getByRole('button', { name: 'Review answers' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Edit Training' }));
  mockController = { ...mockController, step: 2 };
  await view.rerender(<WeeklyFeedbackV2 />);
  expect(screen.getByRole('button', { name: 'Back to review' })).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Back' }));
  expect(mockController.moveToStep).toHaveBeenLastCalledWith(1);
  mockController = { ...mockController, step: 1 };
  await view.rerender(<WeeklyFeedbackV2 />);
  expect(screen.queryByRole('button', { name: 'Back to review' })).toBeNull();
});

test('sent: names the coach and links on', async () => {
  mockController = controller({ submitted: true });
  await render(<WeeklyFeedbackV2 />);
  expect(screen.getByText('Sent to Maya')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Add measurements' }));
  expect(mockReplace).toHaveBeenCalledWith('/(app)/measurements');
  await fireEvent.press(screen.getByRole('button', { name: 'Back to You' }));
  expect(mockBack).toHaveBeenCalled();
});

test('history that failed to load still lets the week start, with a retry', async () => {
  mockController = controller({ history: undefined, isError: true });
  await render(<WeeklyFeedbackV2 />);
  expect(screen.getByText('Past check-ins didn’t load')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
  expect(mockController.refetch).toHaveBeenCalled();
});
