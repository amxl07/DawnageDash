import type { RunLog } from '../../../../shared/running-plan';
import { easyPaces, effortFeel, findRun, lastOfType, planStands, runTitle, runToLog, todaysRun, weekItems } from './running-model';
import { log, logId, plan, plannedRun, runId } from './runningFixture';
import type { ShownLog } from './useRunning';

const TODAY = '2026-12-17';   // the Thursday of week 3
const shown = (week: number, place: number, change: Partial<ShownLog> = {}): ShownLog => ({ ...log(week, place, change as Partial<RunLog>), delivery: change.delivery ?? 'synced' });
const states = (week: number, logs: ShownLog[] = [], change = {}, today = TODAY) => weekItems(plan(change), week, logs, new Map(), today).map((item) => item.state);

describe('the runs of a week', () => {
  it('are in the order of their days, each with its date, its log and the reply', () => {
    const weeks = plan().weeks;
    weeks[2] = { note: null, runs: [plannedRun(3, 2), plannedRun(3, 1)] };
    const items = weekItems(plan({ weeks }), 3, [shown(3, 1)], new Map([[logId(3, 1), 'Good.']]), TODAY);
    expect(items).toEqual([
      { run: plannedRun(3, 1), week: 3, date: '2026-12-15', state: 'done', log: shown(3, 1), reply: 'Good.' },
      { run: plannedRun(3, 2), week: 3, date: '2026-12-17', state: 'today', log: null, reply: null },
    ]);
  });

  it('are missed only once their week is over', () => {
    expect(states(2)).toEqual(['missed', 'missed']);
    expect(states(3, [], {}, '2026-12-18')).toEqual(['planned', 'planned']);
    expect(states(4)).toEqual(['planned', 'planned']);
  });

  it('were not done, but not missed, when the coach ended the plan in that week or before it', () => {
    const ended = { status: 'ended', ended_on: '2026-12-16' } as const;
    expect(states(2, [], ended)).toEqual(['missed', 'missed']);
    expect(states(3, [shown(3, 1)], ended)).toEqual(['done', 'stopped']);
    expect(states(4, [], ended)).toEqual(['stopped', 'stopped']);
  });

  it('end with a logged run that left the plan, as the client saw it', () => {
    const weeks = plan().weeks;
    weeks[0] = { note: null, runs: [plannedRun(1, 2)] };
    const items = weekItems(plan({ weeks }), 1, [shown(1, 1), shown(1, 2)], new Map(), TODAY);
    expect(items.map((item) => [item.run.id, item.state, item.date, item.gone])).toEqual([[runId(1, 2), 'done', '2026-12-03', undefined], [runId(1, 1), 'done', '2026-12-01', true]]);
  });

  it('have a run once that was moved to another week before its log arrived', () => {
    const weeks = plan().weeks;
    weeks[0] = { note: null, runs: [plannedRun(1, 2)] };
    weeks[4] = { note: null, runs: [plannedRun(1, 1)] };
    const all = [1, 5].flatMap((week) => weekItems(plan({ weeks }), week, [shown(1, 1)], new Map(), TODAY).filter((item) => item.log).map((item) => [week, item.run.id]));
    expect(all).toEqual([[5, runId(1, 1)]]);
  });

  it('know nothing of the logs of another plan', () => {
    expect(states(3, [shown(3, 2, { plan_id: 'another' })])).toEqual(['planned', 'today']);
  });
});

describe('today’s run', () => {
  it('is the one planned for today', () => {
    expect(todaysRun(plan(), [shown(3, 1)], TODAY)).toMatchObject({ run: { id: runId(3, 2) }, week: 3, date: TODAY, state: 'today' });
  });

  it('is gone once it is logged, also when it only waits', () => {
    expect(todaysRun(plan(), [shown(3, 2)], TODAY)).toBeNull();
    expect(todaysRun(plan(), [shown(3, 2, { delivery: 'queued' })], TODAY)).toBeNull();
  });

  it.each([
    ['without a plan', null, TODAY], ['on a day without a run', plan(), '2026-12-18'], ['before the plan begins', plan(), '2026-11-26'], ['after its last week', plan(), '2027-01-28'],
    ['when the plan was ended', plan({ status: 'ended', ended_on: TODAY }), TODAY],
  ])('isn’t there %s', (_when, one, today) => { expect(todaysRun(one, [], today)).toBeNull(); });
});

describe('the run with the large button', () => {
  const toLog = (today: string, logs: ShownLog[] = [], change = {}) => runToLog(weekItems(plan(change), 3, logs, new Map(), today), today);
  it('is today’s', () => { expect(toLog(TODAY)).toBe(runId(3, 2)); });
  it('is the next one on a day without a run', () => { expect(toLog('2026-12-14')).toBe(runId(3, 1)); expect(toLog('2026-12-16')).toBe(runId(3, 2)); });
  it('is none once today’s is logged, and none after the last one of the week', () => { expect(toLog('2026-12-15', [shown(3, 1)])).toBeNull(); expect(toLog('2026-12-18')).toBeNull(); });
  it('is none in a plan that was ended', () => { expect(toLog(TODAY, [], { status: 'ended', ended_on: TODAY })).toBeNull(); });
});

describe('the pace of the Zone 2 runs', () => {
  it('is one for each week, from all its kilometres and minutes', () => {
    const logs = [shown(2, 1, { distance_km: 4, duration_seconds: 1600 }), shown(1, 1), shown(1, 2, { distance_km: 2, duration_seconds: 900 })];
    expect(easyPaces(logs)).toEqual([{ week: 1, secondsPerKm: 415 }, { week: 2, secondsPerKm: 400 }]);
  });
  it('leaves other kinds of runs out, and needs two weeks', () => {
    const tempo = shown(2, 1, { planned: plannedRun(2, 1, { type: 'Tempo' }) });
    expect(easyPaces([shown(1, 1), tempo])).toEqual([]);
    expect(easyPaces([shown(1, 1), shown(1, 2)])).toEqual([]);
    expect(easyPaces([])).toEqual([]);
  });
});

describe('how a plan stands', () => {
  const logs = [shown(1, 1), shown(1, 2), shown(2, 1, { distance_km: 5.25 }), shown(3, 1, { plan_id: 'another' })];
  it('says when it starts', () => { expect(planStands(plan({ first_monday: '2027-01-04' }), [], TODAY)).toEqual({ kind: 'ahead', title: 'Starts Monday 4 January', detail: '8 weeks · 16 runs' }); });
  it('says the week', () => { expect(planStands(plan(), logs, TODAY)).toEqual({ kind: 'running', title: 'Week 3 of 8', detail: null }); });
  it('says when it is complete, with what was done', () => { expect(planStands(plan(), logs, '2027-01-25')).toEqual({ kind: 'over', title: 'Plan complete', detail: '3 of 16 runs · 13.5 km' }); });
  it('says when the coach ended it', () => { expect(planStands(plan({ status: 'ended', ended_on: '2026-12-16' }), logs, TODAY)).toEqual({ kind: 'over', title: 'Your coach ended this plan', detail: '3 of 16 runs · 13.5 km' }); });
  it('calls a plan complete that was ended after its last week, as when a new one takes its place', () => {
    expect(planStands(plan({ status: 'ended', ended_on: '2027-01-26' }), logs, '2027-02-01').title).toBe('Plan complete');
  });
  it('has the right words for one', () => {
    expect(planStands(plan({ first_monday: '2027-01-04', weeks: [{ note: null, runs: [plannedRun(1, 1)] }] }), [], TODAY).detail).toBe('1 week · 1 run');
  });
});

describe('one run', () => {
  const logs = [shown(3, 1), shown(1, 1)];
  it('is found with its number and its week', () => {
    expect(findRun(plan(), runId(3, 2), logs, new Map(), TODAY)).toMatchObject({ number: 2, item: { week: 3, state: 'today' }, week: { done: 1, planned: 2 } });
  });
  it('is found after it left the plan, when it was logged', () => {
    const weeks = plan().weeks;
    weeks[2] = { note: null, runs: [plannedRun(3, 2)] };
    expect(findRun(plan({ weeks }), runId(3, 1), logs, new Map(), TODAY)).toMatchObject({ number: null, item: { gone: true, log: { id: logId(3, 1) } } });
  });
  it('that was never there isn’t found', () => { expect(findRun(plan(), 'nothing', logs, new Map(), TODAY)).toBeNull(); });

  it('has the newest other run of its type as the last time', () => {
    const all = [shown(1, 1), shown(3, 1), shown(2, 1), shown(3, 2, { planned: plannedRun(3, 2, { type: 'Tempo' }) })];
    expect(lastOfType(all, plannedRun(4, 1))?.id).toBe(logId(3, 1));
    expect(lastOfType(all, plannedRun(3, 1))?.id).toBe(logId(2, 1));
    expect(lastOfType(all, plannedRun(4, 1, { type: 'Long' }))).toBeNull();
  });

  it.each([['Zone 2', 'Zone 2 run'], ['Easy', 'Easy run'], ['Intervals', 'Intervals'], ['Hill repeats', 'Hill repeats'], ['Parkrun', 'Parkrun']])('of the type "%s" is called "%s"', (type, title) => { expect(runTitle(type)).toBe(title); });
});

it('every effort has a word and how it feels', () => {
  expect([1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((effort) => effortFeel(effort).split(':')[0])).toEqual(['Very easy', 'Very easy', 'Easy', 'Easy', 'Moderate', 'Moderate', 'Hard', 'Hard', 'Max', 'Max']);
  expect(effortFeel(4)).toBe('Easy: you can talk in full sentences.');
});
