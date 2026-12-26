import assert from 'node:assert/strict';
import test from 'node:test';

// Before any Date is made: a day is the day where the reader is.
process.env.TZ = 'Asia/Kolkata';
const { standingsOf } = await import('../client/src/lib/admin-standings');
type Rows = Parameters<typeof standingsOf>[0];

/** Saturday 26 December 2026, 10:15, on the reader's clock. */
const TODAY = new Date(2026, 11, 26, 10, 15);
/** On the coach's list since January, without package dates and without anything sent. */
const CLIENT = { id: 'c', coach_id: 'riya', created_at: '2026-01-10T09:00:00+05:30', package_start_date: null, package_duration: null };
const NOTHING: Rows = { clients: [CLIENT], history: [], checkIns: [], weekly: [], workouts: [] };
const of = (rows: Partial<Rows>, id = 'c') => standingsOf({ ...NOTHING, ...rows }, TODAY).get(id);
const event = (over: Partial<Rows['history'][number]> = {}) => ({ client_id: 'c', coach_id: 'riya', event_type: 'assigned', created_at: '2026-12-20T11:00:00+05:30', ...over });

test('a client without a coach isn’t in it', () => {
  const standings = standingsOf({ ...NOTHING, clients: [CLIENT, { ...CLIENT, id: 'waits', coach_id: null }] }, TODAY);
  assert.deepEqual(Array.from(standings.keys()), ['c']);
});

test('each stage', () => {
  assert.equal(of({ clients: [{ ...CLIENT, package_start_date: '2026-11-15', package_duration: 3 }] })?.stage, 'current');
  assert.equal(of({})?.stage, 'not_started');
  assert.equal(of({ clients: [{ ...CLIENT, package_start_date: '2026-03-01', package_duration: 3 }] })?.stage, 'finished');
});

test('only the coach they have now counts', () => {
  assert.deepEqual(of({ history: [event()] }), { stage: 'current', takenOn: '2026-12-20T11:00:00+05:30', lastSign: null });
  assert.deepEqual(of({ history: [event({ coach_id: 'dev' })] }), { stage: 'not_started', takenOn: null, lastSign: null });
});

test('an unassigned row isn’t a start', () => {
  assert.deepEqual(of({ history: [event({ event_type: 'unassigned' })] }), { stage: 'not_started', takenOn: null, lastSign: null });
});

test('the last sign is the newest of the three', () => {
  const checkIns = [{ user_id: 'c', date: '2026-12-10' }, { user_id: 'c', date: '2026-12-08' }];
  const weekly = [{ id: 'w', user_id: 'c', created_at: '2026-12-15T19:40:00+05:30' }];
  const workouts = [{ user_id: 'c', date: '2026-12-12' }];
  assert.equal(of({ checkIns, weekly, workouts })?.lastSign, '2026-12-15');
  assert.equal(of({ checkIns, workouts })?.lastSign, '2026-12-12');
  assert.equal(of({ checkIns })?.lastSign, '2026-12-10');
  assert.equal(of({})?.lastSign, null);
});

test('a weekly check-in counts on the day it was where the reader is', () => {
  assert.equal(of({ weekly: [{ id: 'w', user_id: 'c', created_at: '2026-12-15T20:00:00+00:00' }] })?.lastSign, '2026-12-16');
});

test('each client has their own rows', () => {
  const clients = [CLIENT, { ...CLIENT, id: 'd', coach_id: 'dev' }];
  const rows = { clients, checkIns: [{ user_id: 'c', date: '2026-12-25' }], history: [event({ client_id: 'd', coach_id: 'dev' })] };
  assert.deepEqual(of(rows), { stage: 'current', takenOn: null, lastSign: '2026-12-25' });
  assert.deepEqual(of(rows, 'd'), { stage: 'current', takenOn: '2026-12-20T11:00:00+05:30', lastSign: null });
});
