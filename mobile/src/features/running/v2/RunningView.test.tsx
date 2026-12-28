import { act, fireEvent, render, screen, within } from '@testing-library/react-native';

import type { RunningPlan } from '../../../../../shared/running-plan';
import { log, logId, PLAN, plan, plannedRun, runId } from '../runningFixture';
import type { Running, ShownLog } from '../useRunning';
import { RunningView } from './RunningView';

const mockPush = jest.fn();
const mockSaveRun = jest.fn(async (_userId: string, _run: unknown) => ({ status: 'synced', value: 'id' }));
let mockToday = '2026-12-17';
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }) }));
jest.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: '11111111-1111-4111-8111-111111111111' } }) }));
jest.mock('@/features/home/useHomeDate', () => ({ useHomeDate: () => mockToday }));
jest.mock('@/theme', () => ({ ...jest.requireActual('@/theme'), useTheme: () => ({ isDark: false }), useMotion: () => ({ reduced: true, enabled: false }) }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('expo-router/react-navigation', () => ({ useScrollToTop: () => undefined }));
jest.mock('@react-native-async-storage/async-storage', () => ({ __esModule: true, default: { getItem: async () => null, setItem: async () => undefined } }));
jest.mock('../runOutbox', () => ({ saveRun: (userId: string, run: unknown) => mockSaveRun(userId, run) }));
jest.mock('@/lib/supabase', () => ({ supabase: {} }));

const refresh = jest.fn();
const shown = (week: number, place: number, change: Partial<ShownLog> = {}): ShownLog => ({ ...log(week, place), delivery: 'synced', ...change });
const running = (change: Partial<Running> = {}): Running => ({ state: 'ready', plan: plan(), earlier: [], logs: [shown(1, 1), shown(1, 2), shown(2, 1), shown(3, 1)], replies: new Map([[logId(3, 1), 'Good.']]), refresh, ...change });
const open = (change: Partial<Running> = {}, props: Partial<Parameters<typeof RunningView>[0]> = {}) => render(<RunningView running={running(change)} sessions={{ done: 2, planned: 4 }} coachName="Riya Shah" {...props} />);
const press = (name: string | RegExp) => fireEvent.press(screen.getByRole('button', { name }));
const buttons = () => screen.getAllByRole('button').map((button) => button.props.accessibilityLabel as string);

beforeEach(() => {
  jest.clearAllMocks();
  mockToday = '2026-12-17';
});

it('opens on this week, with its numbers, its runs and the strength line', async () => {
  await open();
  for (const text of ['Running plan', 'Week 3 of 8', '14–20 Dec · 2 runs', 'This week', '1 of 2', '27 min', '4.1 km', 'Average effort', '(target 4)', 'Strength 2 of 4 this week', 'Run 1 · Tuesday', 'Run 2 · Thursday', 'Done', 'Today', 'Zone 2 · 25 min planned', '27:10 · 4.1 km · 6:38 /km · Effort 4', 'Zone 2 · 25 min · Effort 4', 'Coach replied']) {
    expect(screen.getByText(text)).toBeOnTheScreen();
  }
  expect(screen.getByRole('progressbar', { name: 'Running plan, week 3 of 8' })).toBeOnTheScreen();
  expect(screen.getByLabelText('Runs in this week: Tuesday, done. Thursday, today.')).toBeOnTheScreen();
});

it('today’s run is logged with one tap, and every run opens its page', async () => {
  await open();
  await press('Log run, Run 2 · Thursday');
  expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/(app)/run', params: { plan: PLAN, run: runId(3, 2), log: '1' } });
  await press('See details, Run 2 · Thursday');
  expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/(app)/run', params: { plan: PLAN, run: runId(3, 2) } });
  await press('View run, Run 1 · Tuesday');
  expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/(app)/run', params: { plan: PLAN, run: runId(3, 1) } });
});

it('opens another week from its chip, where a missed run can still be logged', async () => {
  await open();
  expect(screen.getByRole('button', { name: 'Week 3, this week, 1 of 2 runs done' })).toBeSelected();
  await press('Week 2, 1 of 2 runs done');
  for (const text of ['Week 2 of 8', '7–13 Dec · 2 runs', 'Week 2', 'Missed']) expect(screen.getByText(text)).toBeOnTheScreen();
  expect(screen.queryByText(/^Strength/)).toBeNull();
  await press('Log it anyway, Run 2 · Thursday');
  expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/(app)/run', params: { plan: PLAN, run: runId(2, 2), log: '1' } });
});

it('in a week that hasn’t begun nothing can be logged', async () => {
  await open();
  await press('Week 4, 0 of 2 runs done');
  expect(screen.getAllByText('To do')).toHaveLength(2);
  expect(buttons().filter((name) => /^Log/.test(name))).toEqual([]);
});

it('on a day without a run the next one has the large button, and an earlier one of the week can still be logged', async () => {
  mockToday = '2026-12-16';
  await open({ logs: [] });
  expect(screen.getByTestId('log-run-large')).toHaveAccessibleName('Log run, Run 2 · Thursday');
  expect(buttons()).toContain('Log run, Run 1 · Tuesday');
});

it('says the target beside the average effort only when every run of the week has the same one', async () => {
  const weeks = plan().weeks;
  weeks[2] = { note: null, runs: [plannedRun(3, 1), plannedRun(3, 2, { effort: 6 })] };
  await open({ plan: plan({ weeks }) });
  expect(screen.queryByText(/^\(target/)).toBeNull();
});

it('has no average before a run is logged', async () => {
  await open({ logs: [] });
  expect(screen.getByText('0 of 2')).toBeOnTheScreen();
  expect(screen.getByLabelText('Average effort: none yet, target 4')).toBeOnTheScreen();
});

it('shows the coach’s note for the week, and nothing without one', async () => {
  const weeks = plan().weeks;
  weeks[2] = { ...weeks[2], note: 'Keep every run easy.' };
  await open({ plan: plan({ weeks }) });
  expect(screen.getByText('Coach note')).toBeOnTheScreen();
  expect(screen.getByText('Keep every run easy.')).toBeOnTheScreen();
  await press('Week 4, 0 of 2 runs done');
  expect(screen.queryByText('Coach note')).toBeNull();
});

it('has no strength line while the sessions aren’t known', async () => {
  await open({}, { sessions: null });
  expect(screen.queryByText(/^Strength/)).toBeNull();
});

it('names a run with pain', async () => {
  await open({ logs: [shown(3, 1, { pain: 'mild' })] });
  expect(screen.getByText('Pain reported')).toBeOnTheScreen();
});

it('a run that left the plan stands last, and says so', async () => {
  const weeks = plan().weeks;
  weeks[2] = { note: null, runs: [plannedRun(3, 2)] };
  await open({ plan: plan({ weeks }) });
  expect(screen.getAllByRole('header').map((heading) => heading.props.children)).toEqual(['Week 3 of 8', 'This week', 'Run 1 · Thursday', 'Tuesday', 'Your Zone 2 pace']);
  expect(screen.getByText('Not in the plan any more')).toBeOnTheScreen();
});

it('a week without runs says so', async () => {
  const weeks = plan().weeks;
  weeks[2] = { note: null, runs: [] };
  await open({ plan: plan({ weeks }), logs: [] });
  expect(screen.getByText('No runs in this week.')).toBeOnTheScreen();
});

describe('a run on the phone', () => {
  it('says that it waits', async () => {
    await open({ logs: [shown(3, 1, { delivery: 'queued' })] });
    expect(screen.getByText('Saved on this phone. It will be sent when you’re online.')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: /^Try again/ })).toBeNull();
  });

  it('that was refused keeps its values and can be sent again', async () => {
    await open({ logs: [shown(3, 1, { delivery: 'blocked' })] });
    expect(screen.getByText('This run couldn’t be sent.')).toBeOnTheScreen();
    expect(screen.getByText('27:10 · 4.1 km · 6:38 /km · Effort 4')).toBeOnTheScreen();
    await press('Try again, Run 1 · Tuesday');
    const { created_at: _created, updated_at: _updated, ...sent } = log(3, 1);
    expect(mockSaveRun.mock.calls).toEqual([[log(3, 1).user_id, sent]]);
  });
});

it('a run that was refused is named at the top, whichever week is open', async () => {
  await open({ logs: [shown(1, 1), shown(1, 2, { delivery: 'blocked' }), shown(3, 1)] });
  expect(screen.getByText('A run couldn’t be sent. It is kept on this phone.')).toBeOnTheScreen();
  await press('View run, Thursday 3 December');
  expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/(app)/run', params: { plan: PLAN, run: runId(1, 2) } });
  await screen.unmount();
  await open({ logs: [shown(3, 1, { delivery: 'queued' })] });
  expect(screen.queryByText(/kept on this phone/)).toBeNull();
});

it('a week has the check mark only when all its runs are done', async () => {
  await open({ logs: [shown(1, 1), shown(1, 2), shown(2, 1)] });
  const marks = (name: string) => within(screen.getByRole('button', { name })).queryAllByTestId('week-done').length;
  expect(['Week 1, 2 of 2 runs done', 'Week 2, 1 of 2 runs done', 'Week 3, this week, 0 of 2 runs done'].map(marks)).toEqual([1, 0, 0]);
});

describe('before, after and without it', () => {
  it('before the first week it says when it starts, with the first week open', async () => {
    mockToday = '2026-11-26';
    await open({ logs: [] });
    for (const text of ['Starts Monday 30 November', '8 weeks · 16 runs', 'Week 1 · 30 Nov – 6 Dec']) expect(screen.getByText(text)).toBeOnTheScreen();
    expect(screen.queryByText('This week')).toBeNull();
    expect(buttons().filter((name) => /^Log/.test(name))).toEqual([]);
  });

  it('after the last week it is complete, with what was done, and the runs stay readable', async () => {
    mockToday = '2027-01-27';
    await open();
    for (const text of ['Plan complete', '4 of 16 runs · 16.4 km', 'Week 8 · 18–24 Jan']) expect(screen.getByText(text)).toBeOnTheScreen();
    expect(screen.getAllByText('Missed')).toHaveLength(2);
    expect(buttons()).toContain('Log it anyway, Run 1 · Tuesday');
  });

  it('a plan the coach ended opens on the week it ended in, and a run of its time can still be logged', async () => {
    await open({ plan: plan({ status: 'ended', ended_on: '2026-12-16' }) });
    for (const text of ['Your coach ended this plan', '4 of 16 runs · 16.4 km', 'Week 3 · 14–20 Dec', 'Not done']) expect(screen.getByText(text)).toBeOnTheScreen();
    expect(screen.queryByText(/^Strength/)).toBeNull();
    expect(buttons().filter((name) => /^Log/.test(name))).toEqual(['Log it anyway, Run 2 · Thursday']);
    await press('Log it anyway, Run 2 · Thursday');
    expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/(app)/run', params: { plan: PLAN, run: runId(3, 2), log: '1' } });
    await press('Week 4, 0 of 2 runs done');
    expect(buttons().filter((name) => /^Log/.test(name))).toEqual([]);
  });

  it('loading is a skeleton without words', async () => {
    await open({ state: 'loading', plan: null, logs: [] });
    expect(screen.queryByText(/./)).toBeNull();
  });

  it('what couldn’t be read isn’t called missed: it says so, with another try', async () => {
    await open({ state: 'error', logs: [] });
    expect(screen.getByText('Your running plan didn’t load')).toBeOnTheScreen();
    expect(screen.queryByText('Missed')).toBeNull();
    await press('Try again');
    expect(refresh).toHaveBeenCalledTimes(1);
  });
});

describe('same effort, faster', () => {
  it('shows the paces, and the praise when the newest is faster', async () => {
    await open({ logs: [shown(1, 1, { distance_km: 4, duration_seconds: 1648 }), shown(3, 1)] });
    expect(screen.getByText('Same effort, faster')).toBeOnTheScreen();
    expect(screen.getByText('Your Zone 2 pace: 6:52 → 6:38 /km')).toBeOnTheScreen();
    expect(screen.getByLabelText('Zone 2 pace by week. Week 1: 6:52 /km. Week 3: 6:38 /km.')).toBeOnTheScreen();
  });

  it('gives only the paces when it isn’t', async () => {
    await open({ logs: [shown(1, 1), shown(3, 1, { distance_km: 4, duration_seconds: 1648 })] });
    expect(screen.getByText('Your Zone 2 pace')).toBeOnTheScreen();
    expect(screen.getByText('6:38 → 6:52 /km')).toBeOnTheScreen();
    expect(screen.queryByText('Same effort, faster')).toBeNull();
  });

  it('isn’t there with one week', async () => {
    await open({ logs: [shown(1, 1), shown(1, 2)] });
    expect(screen.queryByText(/Zone 2 pace/)).toBeNull();
  });
});

describe('earlier plans', () => {
  const earlier: RunningPlan = plan({ id: 'earlier', first_monday: '2026-08-03', status: 'ended', ended_on: '2026-11-28', weeks: [{ note: null, runs: [plannedRun(1, 1), plannedRun(1, 2)] }] });
  const old = shown(1, 1, { id: 'old', plan_id: 'earlier', date: '2026-08-04' });

  it('open in the same view, and lead back', async () => {
    await open({ earlier: [earlier], logs: [shown(3, 1), old] });
    expect(screen.getByText('Earlier plans')).toBeOnTheScreen();
    await press('3–9 Aug 2026, 1 of 2 runs · 4.1 km');
    for (const text of ['Plan complete', 'Week 1 · 3–9 Aug', 'Missed']) expect(screen.getByText(text)).toBeOnTheScreen();
    expect(buttons().filter((name) => /^Log/.test(name))).toEqual(['Log it anyway, Run 2 · Thursday']);
    await press('View run, Run 1 · Tuesday');
    expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/(app)/run', params: { plan: 'earlier', run: runId(1, 1) } });
    await press('Back to your plan');
    expect(screen.getByText('Week 3 of 8')).toBeOnTheScreen();
  });

  it('aren’t mentioned when there are none', async () => {
    await open();
    expect(screen.queryByText('Earlier plans')).toBeNull();
  });
});

it('follows the calendar into the next week, unless the client opened another one', async () => {
  await open();
  const nextDay = () => act(async () => { await screen.rerender(<RunningView running={running()} sessions={null} coachName={null} />); });
  mockToday = '2026-12-21';
  await nextDay();
  expect(screen.getByText('Week 4 of 8')).toBeOnTheScreen();
  await press('Week 2, 1 of 2 runs done');
  mockToday = '2026-12-28';
  await nextDay();
  expect(screen.getByText('Week 2 of 8')).toBeOnTheScreen();
});
