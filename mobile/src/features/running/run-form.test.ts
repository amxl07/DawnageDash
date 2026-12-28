import { emptyForm, formOf, paceOf, readRunForm, runDays, type RunForm } from './run-form';
import { log, plan } from './runningFixture';

const form = (change: Partial<RunForm> = {}): RunForm => ({ date: '2026-12-17', km: '4.2', minutes: '26', seconds: '40', heartRate: '', effort: 4, pain: 'none', painWhere: '', notes: '', ...change });
const values = (change: Partial<RunForm> = {}) => { const read = readRunForm(form(change)); if (!read.ok) throw new Error(JSON.stringify(read.problems)); return read; };
const problems = (change: Partial<RunForm>) => { const read = readRunForm(form(change)); return read.ok ? {} : read.problems; };

it('reads what was typed', () => {
  expect(values()).toEqual({ ok: true, odd: false, values: { date: '2026-12-17', distance_km: 4.2, duration_seconds: 1600, average_heart_rate: null, effort: 4, pain: 'none', pain_where: null, notes: null } });
  expect(values({ heartRate: ' 138 ', notes: '  Windy \n', pain: 'mild', painWhere: ' Left shin ' }).values).toMatchObject({ average_heart_rate: 138, notes: 'Windy', pain: 'mild', pain_where: 'Left shin' });
});

describe('distance', () => {
  it.each([['4,2', 4.2], ['4.2', 4.2], ['4.', 4], ['10', 10], [' 5.25 ', 5.25], ['0.1', 0.1], ['100', 100]])('"%s" is %d km', (km, expected) => { expect(values({ km }).values.distance_km).toBe(expected); });
  it.each(['', '0', 'abc', '0.05', '100.1', '-4', '4..2'])('"%s" is a problem', (km) => { expect(problems({ km })).toEqual({ km: 'Give the distance in kilometres, from 0.1 to 100.' }); });
  it('isn’t rounded behind the client’s back', () => { expect(problems({ km: '4.217' })).toEqual({ km: 'Use at most two decimal places.' }); });
});

describe('time', () => {
  it.each([['26', '40', 1600], ['65', '', 3900], ['65', '5', 3905], ['600', '0', 36000], ['1', '00', 60]])('%s min "%s" sec', (minutes, seconds, expected) => { expect(values({ minutes, seconds, km: String(Math.min(100, expected / 360)).slice(0, 4) }).values.duration_seconds).toBe(expected); });
  it('has at most 59 seconds', () => { expect(problems({ seconds: '60' })).toEqual({ seconds: 'Seconds go from 0 to 59.' }); expect(problems({ seconds: 'x' })).toEqual({ seconds: 'Seconds go from 0 to 59.' }); });
  it('is asked for when it is missing', () => { for (const minutes of ['', 'abc', '2.5']) expect(problems({ minutes })).toEqual({ minutes: 'Give the time in minutes and seconds.' }); });
  it('is from 1 minute to 10 hours', () => { for (const time of [{ minutes: '0', seconds: '59' }, { minutes: '600', seconds: '1' }]) expect(problems(time)).toEqual({ minutes: 'The time is from 1 minute to 10 hours.' }); });
});

it('needs an effort', () => { expect(problems({ effort: null })).toEqual({ effort: 'Choose how hard it was.' }); });

it('takes a heart rate from 40 to 230, or none', () => {
  for (const heartRate of ['20', '39', '231', '138.5', 'abc']) expect(problems({ heartRate })).toEqual({ heartRate: 'Give a heart rate from 40 to 230, or leave it empty.' });
  expect(values({ heartRate: '40' }).values.average_heart_rate).toBe(40);
  expect(values({ heartRate: '230' }).values.average_heart_rate).toBe(230);
});

describe('pain', () => {
  it('without a degree is a problem', () => { expect(problems({ pain: 'yes' })).toEqual({ pain: 'Say how bad it was.' }); });
  it('doesn’t need a place, and a place without pain is dropped', () => {
    expect(values({ pain: 'severe' }).values).toMatchObject({ pain: 'severe', pain_where: null });
    expect(values({ pain: 'none', painWhere: 'Left shin' }).values).toMatchObject({ pain: 'none', pain_where: null });
  });
  it('has at most 200 characters for the place, and 2,000 for the notes', () => {
    expect(problems({ pain: 'mild', painWhere: 'x'.repeat(201) })).toEqual({ painWhere: 'Use at most 200 characters.' });
    expect(problems({ notes: 'x'.repeat(2001) })).toEqual({ notes: 'Use at most 2,000 characters.' });
    expect(values({ pain: 'mild', painWhere: 'x'.repeat(200), notes: 'x'.repeat(2000) }).ok).toBe(true);
  });
});

it('names every problem at once', () => { expect(Object.keys(problems({ km: '', minutes: '', effort: null, heartRate: '9' }))).toEqual(['km', 'minutes', 'effort', 'heartRate']); });

it('an odd pace is no problem, but worth a question', () => {
  const odd = (seconds: number) => values({ km: '1', minutes: String(Math.floor(seconds / 60)), seconds: String(seconds % 60) }).odd;
  expect([odd(179), odd(180), odd(720), odd(721)]).toEqual([true, false, false, true]);
});

it('the pace is there as soon as distance and time make one', () => {
  expect(paceOf(form())).toBe('6:21 /km');
  expect(paceOf(form({ km: '4,' }))).toBe('6:40 /km');
  for (const missing of [{ km: '' }, { minutes: '', seconds: '' }, { km: 'abc' }, { seconds: '75' }]) expect(paceOf(form(missing))).toBeNull();
});

describe('the days a run can be logged on', () => {
  it('are from the Monday of its week to today, the newest first', () => { expect(runDays(plan(), 3, '2026-12-17')).toEqual(['2026-12-17', '2026-12-16', '2026-12-15', '2026-12-14']); });
  it('reach from an earlier week to today', () => { const days = runDays(plan(), 2, '2026-12-17'); expect([days.length, days[0], days.at(-1)]).toEqual([11, '2026-12-17', '2026-12-07']); });
  it('are none in a week that hasn’t begun', () => { expect(runDays(plan(), 4, '2026-12-17')).toEqual([]); });
});

describe('the form at the start', () => {
  it('has nothing filled in and nothing chosen but the day: today', () => {
    expect(emptyForm(plan(), 3, 2, '2026-12-17')).toEqual({ date: '2026-12-17', km: '', minutes: '', seconds: '', heartRate: '', effort: null, pain: 'none', painWhere: '', notes: '' });
    expect(emptyForm(plan(), 3, 2, '2026-12-20').date).toBe('2026-12-20');
  });
  it('has the planned day when its week is over', () => { expect(emptyForm(plan(), 2, 4, '2026-12-17').date).toBe('2026-12-10'); });
  it('has a logged run’s own values to edit, and reads back as the same run', () => {
    const run = log(3, 1, { duration_seconds: 3905, pain: 'mild', pain_where: 'Left shin', notes: 'Windy' });
    expect(formOf(run)).toEqual({ date: '2026-12-15', km: '4.1', minutes: '65', seconds: '05', heartRate: '138', effort: 4, pain: 'mild', painWhere: 'Left shin', notes: 'Windy' });
    const read = readRunForm(formOf(run));
    expect(read.ok && run).toMatchObject(read.ok ? read.values : {});
    expect(formOf(log(3, 1, { average_heart_rate: null }))).toMatchObject({ heartRate: '', painWhere: '', notes: '' });
  });
});
