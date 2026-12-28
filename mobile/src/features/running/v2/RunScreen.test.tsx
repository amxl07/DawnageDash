import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { AccessibilityInfo, Alert, AppState, type AlertButton } from 'react-native';

import type { PlannedRun, RunningPlan } from '../../../../../shared/running-plan';
import type { RunInput } from '../persistRun';
import { CLIENT, log, logId, PLAN, plan, plannedRun, runId } from '../runningFixture';
import type { Running, ShownLog } from '../useRunning';
import { RunScreen } from './RunScreen';

const mockSaveRun = jest.fn(async (_userId: string, _run: RunInput): Promise<unknown> => ({ status: 'synced', value: 'id' }));
const mockRouter = { canGoBack: jest.fn(() => true), back: jest.fn(), replace: jest.fn() };
let mockParams: Record<string, string>;
let mockRunning: Running;
let mockDragDown: () => void;
jest.mock('expo-router', () => ({ useRouter: () => mockRouter, useLocalSearchParams: () => mockParams, useFocusEffect: (effect: () => void) => jest.requireActual('react').useEffect(effect, [effect]) }));
jest.mock('expo-router/react-navigation', () => ({ useScrollToTop: () => undefined }));
jest.mock('@/lib/haptics', () => ({ notificationAsync: jest.fn(async () => undefined), NotificationFeedbackType: { Success: 'success', Error: 'error' } }));
jest.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: '11111111-1111-4111-8111-111111111111' } }) }));
jest.mock('@/hooks/useCoach', () => ({ useCoach: () => ({ data: { kind: 'assigned', coach: { full_name: 'Riya Shah' } } }) }));
jest.mock('@/features/home/useHomeDate', () => ({ useHomeDate: () => '2026-12-17' }));
jest.mock('@/theme', () => ({ ...jest.requireActual('@/theme'), useTheme: () => ({ isDark: false }), useMotion: () => ({ reduced: true, enabled: false }) }));
jest.mock('@/lib/offline-state', () => ({ useAppOffline: () => false, useInlineOfflineNotice: () => false }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('@react-native-async-storage/async-storage', () => ({ __esModule: true, default: { getItem: async () => null, setItem: async () => undefined } }));
jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('../runOutbox', () => ({ saveRun: (userId: string, run: RunInput) => mockSaveRun(userId, run) }));
jest.mock('../useRunning', () => ({ ...jest.requireActual('../useRunning'), useRunning: () => mockRunning }));
jest.mock('@gorhom/bottom-sheet', () => {
  const React = jest.requireActual('react');
  const { TextInput, View } = jest.requireActual('react-native');
  // Has its content only between present() and dismiss(), as the real one; a drag down closes it by itself.
  const Modal = React.forwardRef(function MockModal({ children, onDismiss, handleComponent }: any, ref: any) {
    const [open, setOpen] = React.useState(false);
    React.useImperativeHandle(ref, () => ({ present: () => setOpen(true), dismiss: () => { setOpen(false); onDismiss(); } }));
    mockDragDown = () => { setOpen(false); onDismiss(); };
    return open ? React.createElement(View, { testID: 'sheet' }, handleComponent(), children) : null;
  });
  return { BottomSheetModal: Modal, BottomSheetBackdrop: View, BottomSheetScrollView: View, BottomSheetTextInput: TextInput, useBottomSheetTimingConfigs: (config: unknown) => config };
});

const shown = (week: number, place: number, change: Partial<ShownLog> = {}): ShownLog => ({ ...log(week, place), delivery: 'synced', ...change });
const running = (change: Partial<Running> = {}): Running => ({ state: 'ready', plan: plan(), earlier: [], logs: [shown(1, 1), shown(3, 1)], replies: new Map(), refresh: jest.fn(), ...change });
const planWith = (week: number, runs: PlannedRun[], change: Partial<RunningPlan> = {}): RunningPlan => {
  const weeks = plan().weeks;
  weeks[week - 1] = { note: null, runs };
  return plan({ weeks, ...change });
};
const open = (run: string, change: Partial<Running> = {}, more: Record<string, string> = {}) => {
  mockParams = { plan: PLAN, run, ...more };
  mockRunning = running(change);
  return render(<RunScreen />);
};
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const press = (name: string | RegExp) => fireEvent.press(button(name));
const type = (label: string, text: string) => fireEvent.changeText(screen.getByLabelText(label), text);
const effort = (name: string) => fireEvent.press(screen.getByRole('radio', { name }));
const said = () => screen.queryAllByRole('alert').map((each) => each.props.children as string);
const asked = () => { const call = alert.mock.calls.at(-1)!; return { title: call[0], answer: (text: string) => act(async () => { (call[2] as AlertButton[]).find((each) => each.text === text)!.onPress?.(); }) }; };
/** Today's run, typed in as a client would. */
const fill = async () => { await type('Distance in kilometres', '4,2'); await type('Minutes', '26'); await type('Seconds', '40'); await effort('4, easy, your target'); };

let alert: jest.SpyInstance;
let announce: jest.SpyInstance;
beforeEach(() => {
  jest.clearAllMocks();
  alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
  jest.spyOn(AppState, 'addEventListener').mockReturnValue({ remove: () => undefined } as ReturnType<typeof AppState.addEventListener>);
});

describe('a run that isn’t logged', () => {
  it('shows what is planned, how hard it should feel, and the last time', async () => {
    await open(runId(3, 2), { plan: planWith(3, [plannedRun(3, 1), plannedRun(3, 2, { note: 'Flat route, please.' })]) });
    expect(screen.getByText('Run 2 · Thursday 17 Dec')).toBeOnTheScreen();
    expect(screen.getByRole('header', { name: 'Zone 2 run' })).toBeOnTheScreen();
    expect(screen.getByLabelText('Time: 25 min')).toBeOnTheScreen();
    expect(screen.getByLabelText('Intensity: Heart rate 130–145 bpm')).toBeOnTheScreen();
    expect(screen.getByLabelText('Target effort: 4 of 10. Easy: you can talk in full sentences.')).toBeOnTheScreen();
    expect(screen.getByText('Flat route, please.')).toBeOnTheScreen();
    expect(screen.getByText('What is Zone 2?')).toBeOnTheScreen();
    expect(screen.getByText('Tue 15 Dec')).toBeOnTheScreen();
    expect(screen.getByText('27:10 · 4.1 km · 6:38 /km · Effort 4')).toBeOnTheScreen();
    expect(button('Log this run')).toBeOnTheScreen();
  });

  it('leaves out what there isn’t', async () => {
    await open(runId(3, 2), { plan: planWith(3, [plannedRun(3, 2, { type: 'Long', minutes: null, km: 7.5, intensity: null, effort: null })]) });
    expect(screen.getByLabelText('Distance: 7.5 km')).toBeOnTheScreen();
    for (const absent of [/Intensity/, /effort/i, 'What is Zone 2?', 'Last time', /Coach note/]) expect(screen.queryByText(absent)).toBeNull();
  });

  it('can’t be logged before its week, and says from when', async () => {
    await open(runId(4, 1), {}, { log: '1' });
    expect(screen.queryByRole('button', { name: 'Log this run' })).toBeNull();
    expect(screen.getByText('You can log this run from Monday 21 December.')).toBeOnTheScreen();
    expect(screen.queryByTestId('sheet')).toBeNull();
  });

  it('of a plan that ended meanwhile can be logged when its week had begun', async () => {
    await open(runId(3, 2), { plan: plan({ id: 'newer' }), earlier: [plan({ status: 'ended', ended_on: '2026-12-17' })] });
    await press('Log this run');
    await fill();
    await press('Save run');
    expect(mockSaveRun.mock.calls[0][1]).toMatchObject({ plan_id: PLAN, run_id: runId(3, 2), date: '2026-12-17' });
  });

  it('can’t be logged when the plan ended before its week', async () => {
    await open(runId(4, 1), { plan: plan({ status: 'ended', ended_on: '2026-12-16' }) }, { log: '1' });
    expect(screen.queryByRole('button', { name: 'Log this run' })).toBeNull();
    expect(screen.queryByTestId('sheet')).toBeNull();
    expect(screen.getByText('Your coach ended this plan.')).toBeOnTheScreen();
  });
});

describe('a logged run', () => {
  it('has planned beside done, from its own copy, whatever the plan says now', async () => {
    await open(runId(3, 1), { plan: planWith(3, [plannedRun(3, 1, { minutes: 40, effort: 6 }), plannedRun(3, 2)]), logs: [shown(3, 1, { pain: 'moderate', pain_where: 'Left shin', notes: 'Windy.' })] });
    expect(screen.getByText('Tuesday 15 December')).toBeOnTheScreen();
    for (const row of ['Time: planned 25:00, done 27:10', 'Distance: 4.1 km', 'Pace: 6:38 /km', 'Average heart rate: 138 bpm', 'Planned intensity: Heart rate 130–145 bpm', 'Effort: planned 4, done 4']) expect(screen.getByLabelText(row)).toBeOnTheScreen();
    expect(screen.getByText('Right on target')).toBeOnTheScreen();
    expect(screen.getByText('Pain reported')).toBeOnTheScreen();
    expect(screen.getByText('Moderate · Left shin')).toBeOnTheScreen();
    expect(screen.getByText('Windy.')).toBeOnTheScreen();
    expect(screen.getByText('Runs 1 of 2 this week')).toBeOnTheScreen();
    expect(screen.queryByText('What is Zone 2?')).toBeNull();
  });

  it('has the coach’s reply, or says that the coach will see it', async () => {
    const view = await open(runId(3, 1));
    expect(screen.getByText('Your coach will see this run.')).toBeOnTheScreen();
    await view.unmount();
    await open(runId(3, 1), { replies: new Map([[logId(3, 1), 'Lovely pace.']]) });
    expect(screen.getByText('Lovely pace.')).toBeOnTheScreen();
    expect(screen.queryByText('Your coach will see this run.')).toBeNull();
  });

  it('says when it still waits on the phone', async () => {
    await open(runId(1, 1), { logs: [shown(1, 1, { delivery: 'queued' })] });
    expect(screen.getByText('Saved on this phone. It will be sent when you’re online.')).toBeOnTheScreen();
    expect(screen.getByText('Runs 1 of 2 in week 1')).toBeOnTheScreen();
  });

  it('that couldn’t be sent can be sent again as it is', async () => {
    await open(runId(3, 1), { logs: [shown(3, 1, { delivery: 'blocked' })] });
    expect(screen.queryByText('Your coach will see this run.')).toBeNull();
    await press('Try again');
    const { created_at: _created, updated_at: _updated, ...sent } = log(3, 1);
    expect(mockSaveRun.mock.calls).toEqual([[CLIENT, sent]]);
  });

  it('of a run that left the plan, or of an earlier plan, is there too', async () => {
    const view = await open(runId(3, 1), { plan: planWith(3, [plannedRun(3, 2)]) });
    expect(screen.getByText('Tuesday 15 Dec')).toBeOnTheScreen();
    expect(screen.getByText('Not in the plan any more')).toBeOnTheScreen();
    await view.unmount();
    await open(runId(3, 1), { plan: plan({ id: 'newer' }), earlier: [plan({ status: 'ended', ended_on: '2026-12-16' })] });
    expect(screen.getByLabelText('Time: planned 25:00, done 27:10')).toBeOnTheScreen();
  });
});

describe('without the run', () => {
  it('says that a run isn’t there, and leads back to the plan', async () => {
    await open('no-such-run');
    expect(screen.getByText('This run isn’t in your plan')).toBeOnTheScreen();
    await press('See your plan');
    expect(mockRouter.replace).toHaveBeenCalledWith({ pathname: '/(app)/(tabs)/plans', params: { view: 'running' } });
  });

  it.each(['loading', 'error'] as const)('says nothing about it while the plan is %s', async (state) => {
    await open(runId(3, 2), { state, plan: null });
    expect(screen.queryByText('This run isn’t in your plan')).toBeNull();
    if (state === 'error') {
      await press('Try again');
      expect(mockRunning.refresh).toHaveBeenCalledTimes(2);
    }
  });

  it('goes back, also when it was opened by its address', async () => {
    await open(runId(3, 2));
    await press('Back');
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
    mockRouter.canGoBack.mockReturnValueOnce(false);
    await press('Back');
    expect(mockRouter.replace).toHaveBeenCalledWith({ pathname: '/(app)/(tabs)/plans', params: { view: 'running' } });
  });
});

describe('Log run', () => {
  const openSheet = (change: Partial<Running> = {}) => open(runId(3, 2), change, { log: '1' });
  const fields = ['Distance in kilometres', 'Minutes', 'Seconds', 'Average heart rate, optional', 'Notes, optional'];

  it('has nothing filled in and nothing chosen', async () => {
    await open(runId(3, 2));
    await press('Log this run');
    expect(screen.getByRole('header', { name: 'Log Run 2' })).toBeOnTheScreen();
    expect(fields.map((label) => screen.getByLabelText(label).props.value)).toEqual(['', '', '', '', '']);
    expect(screen.getAllByRole('radio').some((each) => each.props.accessibilityState.checked)).toBe(false);
    expect(button('No').props.accessibilityState).toMatchObject({ selected: true });
    expect(button('Day of the run: Today, Thu 17 Dec')).toBeOnTheScreen();
    expect(screen.getByLabelText('Average pace: not yet known')).toBeOnTheScreen();
  });

  it('saves the run once, with the plan as it was shown', async () => {
    await openSheet();
    await fill();
    expect(screen.getByLabelText('Average pace: 6:21 /km')).toBeOnTheScreen();
    mockRunning = running({ plan: planWith(3, [plannedRun(3, 1), plannedRun(3, 2, { minutes: 50 })]) });
    await screen.rerender(<RunScreen />);
    const save = button('Save run');
    await act(async () => { fireEvent.press(save); fireEvent.press(save); });
    expect(mockSaveRun).toHaveBeenCalledTimes(1);
    expect(mockSaveRun).toHaveBeenCalledWith(CLIENT, {
      id: expect.stringMatching(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/), user_id: CLIENT, plan_id: PLAN, run_id: runId(3, 2), week_number: 3, planned: plannedRun(3, 2),
      date: '2026-12-17', distance_km: 4.2, duration_seconds: 1600, average_heart_rate: null, effort: 4, pain: 'none', pain_where: null, notes: null,
    });
    expect(screen.queryByTestId('sheet')).toBeNull();
  });

  it('takes another day of the time since its week began', async () => {
    await openSheet();
    await press('Day of the run: Today, Thu 17 Dec');
    expect(['Today, Thu 17 Dec', 'Wed 16 Dec', 'Tue 15 Dec', 'Mon 14 Dec'].map((day) => button(day).props.accessibilityState.selected)).toEqual([true, false, false, false]);
    await press('Tue 15 Dec');
    expect(button('Day of the run: Tue 15 Dec')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Mon 14 Dec' })).toBeNull();
    await fill();
    await press('Save run');
    expect(mockSaveRun.mock.calls[0][1].date).toBe('2026-12-15');
  });

  it('says each problem at its field, reads them aloud, and sends nothing', async () => {
    await openSheet();
    await type('Average heart rate, optional', '20');
    await press('Yes');
    await press('Save run');
    const problems = ['Give the distance in kilometres, from 0.1 to 100.', 'Give the time in minutes and seconds.', 'Give a heart rate from 40 to 230, or leave it empty.', 'Choose how hard it was.', 'Say how bad it was.'];
    expect(said()).toEqual([...problems, 'Check what is marked above.']);
    for (const problem of problems) expect(announce.mock.calls.at(-1)![0]).toContain(problem);
    expect(mockSaveRun).not.toHaveBeenCalled();
    await type('Distance in kilometres', '4.2');
    expect(said()).not.toContain(problems[0]);
  });

  it('asks how bad pain was, and where', async () => {
    await openSheet();
    expect(screen.queryByLabelText('Where did it hurt? Optional')).toBeNull();
    await fill();
    await press('Yes');
    await type('Where did it hurt? Optional', 'Left shin');
    await press('Mild');
    await press('Save run');
    expect(mockSaveRun.mock.calls[0][1]).toMatchObject({ pain: 'mild', pain_where: 'Left shin' });
  });

  it('asks about an odd pace, once', async () => {
    await openSheet();
    await fill();
    await type('Distance in kilometres', '42');
    await press('Save run');
    expect(asked().title).toBe('Check distance or time');
    expect(mockSaveRun).not.toHaveBeenCalled();
    await asked().answer('Change it');
    expect(mockSaveRun).not.toHaveBeenCalled();
    mockSaveRun.mockRejectedValueOnce(new Error('Phone is full'));
    await press('Save run');
    await asked().answer('It’s right, save');
    expect(mockSaveRun).toHaveBeenCalledTimes(1);
    alert.mockClear();
    await press('Save run');
    expect(alert).not.toHaveBeenCalled();
    expect(mockSaveRun).toHaveBeenCalledTimes(2);
  });

  it('keeps everything typed when the phone can’t keep the run', async () => {
    mockSaveRun.mockRejectedValueOnce(new Error('Phone is full'));
    await openSheet();
    await fill();
    await press('Save run');
    expect(said()).toEqual(['This run couldn’t be saved on your phone. Try again.']);
    expect(screen.getByLabelText('Distance in kilometres').props.value).toBe('4,2');
  });

  it('doesn’t keep the client waiting on a weak signal: the run is on the phone', async () => {
    await openSheet();
    await fill();
    jest.useFakeTimers();
    try {
      mockSaveRun.mockReturnValueOnce(new Promise(() => undefined));
      await press('Save run');
      expect(button('Saving…').props.accessibilityState).toMatchObject({ disabled: true });
      await act(async () => { jest.advanceTimersByTime(5000); });
      expect(screen.queryByTestId('sheet')).toBeNull();
    } finally { jest.useRealTimers(); }
  });

  describe('closing it', () => {
    it('asks when something was typed, also after a drag, and keeps it', async () => {
      await openSheet();
      await type('Distance in kilometres', '4.2');
      await press('Close Log Run 2');
      expect(asked().title).toBe('Discard this run?');
      await act(async () => { mockDragDown(); });
      expect(alert).toHaveBeenCalledTimes(2);
      expect(screen.getByLabelText('Distance in kilometres').props.value).toBe('4.2');
      await asked().answer('Discard');
      await waitFor(() => expect(screen.queryByTestId('sheet')).toBeNull());
      await press('Log this run');
      expect(screen.getByLabelText('Distance in kilometres').props.value).toBe('');
    });
    it('doesn’t ask when nothing was', async () => {
      await openSheet();
      await press('Close Log Run 2');
      expect(alert).not.toHaveBeenCalled();
      expect(screen.queryByTestId('sheet')).toBeNull();
    });
  });

  it('keeps what was typed when the coach takes the run out meanwhile, and saves it', async () => {
    await openSheet();
    await fill();
    mockRunning = running({ plan: planWith(3, [plannedRun(3, 1)]) });
    await screen.rerender(<RunScreen />);
    expect(screen.getByLabelText('Distance in kilometres').props.value).toBe('4,2');
    await press('Save run');
    expect(mockSaveRun.mock.calls[0][1]).toMatchObject({ run_id: runId(3, 2), planned: plannedRun(3, 2) });
  });

  it('edit after a reply: the run keeps its id, its plan and the reply', async () => {
    const replies = new Map([[logId(3, 1), 'Lovely pace.']]);
    await open(runId(3, 1), { plan: planWith(3, [plannedRun(3, 1, { minutes: 40 }), plannedRun(3, 2)]), replies });
    await press('Edit run');
    expect(screen.getByRole('header', { name: 'Edit Run 1' })).toBeOnTheScreen();
    expect(fields.slice(0, 4).map((label) => screen.getByLabelText(label).props.value)).toEqual(['4.1', '27', '10', '138']);
    await type('Distance in kilometres', '4.3');
    await press('Close Edit Run 1');
    expect(asked().title).toBe('Discard your changes?');
    await press('Save run');
    const { created_at: _created, updated_at: _updated, ...run } = log(3, 1);
    expect(mockSaveRun.mock.calls).toEqual([[CLIENT, { ...run, distance_km: 4.3 }]]);
    mockRunning = running({ logs: [shown(3, 1, { distance_km: 4.3 })], replies });
    await screen.rerender(<RunScreen />);
    expect(screen.getByLabelText('Distance: 4.3 km')).toBeOnTheScreen();
    expect(screen.getByText('Lovely pace.')).toBeOnTheScreen();
  });

  describe('after saving', () => {
    const save = async (change: Partial<ShownLog>) => {
      await openSheet();
      await fill();
      await press('Save run');
      mockRunning = running({ logs: [shown(3, 1), shown(3, 2, change)] });
      await screen.rerender(<RunScreen />);
    };
    it.each([
      ['an easy run', { effort: 3 }, 'Nice and easy.'],
      ['a hard one', { effort: 5 }, 'Run recorded.'],
      ['one with pain', { pain: 'mild' }, 'Run recorded.'],
      ['one without a target', { planned: plannedRun(3, 2, { effort: null }) }, 'Run recorded.'],
    ] as [string, Partial<ShownLog>, string][])('%s', async (_name, change, title) => {
      await save(change);
      expect(screen.getByText('Run logged')).toBeOnTheScreen();
      expect(screen.getByRole('header', { name: title })).toBeOnTheScreen();
      expect(Boolean(screen.queryByText('Your coach will see that it hurt.'))).toBe(change.pain === 'mild');
      expect(screen.getByText('Runs 2 of 2 this week')).toBeOnTheScreen();
      await press('Done');
      expect(mockRouter.back).toHaveBeenCalledTimes(1);
    });
    it('says that a run without a signal waits on the phone', async () => {
      await save({ delivery: 'queued' });
      expect(screen.getByText('Saved on this phone. It will be sent when you’re online.')).toBeOnTheScreen();
    });
    it('doesn’t say that a refused run is logged', async () => {
      await save({ delivery: 'blocked', pain: 'mild' });
      expect(screen.getByRole('header', { name: 'Kept on this phone.' })).toBeOnTheScreen();
      expect(screen.getByText('This run couldn’t be sent.')).toBeOnTheScreen();
      for (const untrue of ['Run logged', 'Run recorded.', 'Your coach will see that it hurt.']) expect(screen.queryByText(untrue)).toBeNull();
    });
  });
});
