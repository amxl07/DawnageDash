import { renderHook, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import { useWorkoutPlan } from './usePlans';

/** Which days a client sees: the real hook and queries; only the database is a fake, and it applies the filters it is given. */

type Row = Record<string, unknown>;
const USER = 'client-1';
const CHOICE = { level: 'Intermediate', workout_type: 'GYM_WORKOUT', sub_category: null, days_per_week: 3 };
const POINTER = '{"level":"Intermediate","workoutType":"GYM_WORKOUT","subCategory":null,"daysPerWeek":3}';
const OLD = '2026-09-01T10:00:00.000001+00:00';
const NEW = '2026-11-01T10:00:00.000001+00:00';

let mockDb: Record<string, Row[]>;
jest.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'client-1' } }) }));
jest.mock('@/lib/supabase', () => ({
  supabase: {
    from: (table: string) => {
      let rows = [...(mockDb[table] ?? [])];
      const only = (column: string, value: unknown) => { rows = rows.filter((row) => row[column] === value); return builder; };
      const builder: Record<string, unknown> = {
        select: () => builder,
        eq: only,
        is: only,
        order: (column: string) => { rows.sort((a, b) => Number(a[column]) - Number(b[column])); return builder; },
        maybeSingle: async () => ({ data: rows[0] ?? null, error: null }),
        then: (resolve: (value: unknown) => unknown) => Promise.resolve({ data: rows, error: null }).then(resolve),
      };
      return builder;
    },
  },
}));

const template = (name: string | null, savedOn: string, ids: Record<number, string>, coachId: string | null = null): Row[] =>
  Object.entries(ids).map(([day, id]) => ({
    ...CHOICE, id, coach_id: coachId, template_name: name, day_number: Number(day), focus: `${name ?? 'Unnamed'} ${day}`,
    exercises: JSON.stringify([{ name: `${name ?? 'Unnamed'} move ${day}`, sets: 3, reps: '10' }]), notes: null, created_at: savedOn, updated_at: savedOn,
  }));

async function planFor(tables: Record<string, Row[]>, opts?: { userRowsOnly?: boolean }) {
  mockDb = { users: [{ id: USER, active_workout_plan: POINTER }], ...tables };
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  const { result, unmount } = await renderHook(() => useWorkoutPlan(opts), {
    wrapper: ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>,
  });
  await waitFor(() => expect(result.current.data).toBeDefined());
  const plan = result.current.data!;
  await unmount();
  client.clear();
  return { source: plan.source, days: plan.days.map((day) => `${day.day_number}: ${day.focus} (${day.exercises[0]?.name})`) };
}

it('two shared templates for one choice: every day comes from the one saved last, whatever the ids', async () => {
  const old = template('Old split', OLD, { 1: 'f1', 2: '02', 3: 'f3' });
  const latest = template('New split', NEW, { 1: '01', 2: 'f2', 3: '03' });
  const days = ['1: New split 1 (New split move 1)', '2: New split 2 (New split move 2)', '3: New split 3 (New split move 3)'];
  expect(await planFor({ workout_templates: [...old, ...latest] })).toEqual({ source: 'template', days });
  expect(await planFor({ workout_templates: [...latest, ...old] })).toEqual({ source: 'template', days });
});

it('a day that only the older template has is not added to the newer one', async () => {
  const rows = [...template('Old split', OLD, { 1: 'f1', 2: 'f2', 3: 'f3' }), ...template('New split', NEW, { 1: '01', 2: '02' })];
  expect((await planFor({ workout_templates: rows })).days).toEqual(['1: New split 1 (New split move 1)', '2: New split 2 (New split move 2)']);
});

it('templates without a name are one template, not mixed with a named one', async () => {
  const rows = [...template('Named', OLD, { 1: 'f1', 2: 'f2' }), ...template(null, NEW, { 1: '01', 2: '02' })];
  expect((await planFor({ workout_templates: rows })).days).toEqual(['1: Unnamed 1 (Unnamed move 1)', '2: Unnamed 2 (Unnamed move 2)']);
});

it('a day saved twice in one template shows the row saved last', async () => {
  const rows = [...template('Split', OLD, { 1: 'f1' }), ...template('Split', NEW, { 1: '01', 2: '02' })];
  rows[0].focus = 'Before the change';
  expect((await planFor({ workout_templates: rows })).days).toEqual(['1: Split 1 (Split move 1)', '2: Split 2 (Split move 2)']);
});

it('a coach’s own template, even a newer one, is not shown to a client', async () => {
  const rows = [...template('Shared', OLD, { 1: '01' }), ...template('Private', NEW, { 1: 'f1' }, 'coach-1')];
  expect((await planFor({ workout_templates: rows })).days).toEqual(['1: Shared 1 (Shared move 1)']);
});

it('the client’s own plan comes first; the workout logger never takes a template', async () => {
  const shared = template('Shared', NEW, { 1: 'f1', 2: 'f2' });
  const own = [{ ...CHOICE, id: 'own-1', user_id: USER, day_number: 1, focus: 'Own day', exercises: '[{"name":"Own move","sets":3,"reps":"8"}]', notes: null, created_at: OLD, updated_at: OLD }];
  expect(await planFor({ workout_plans: own, workout_templates: shared })).toEqual({ source: 'user', days: ['1: Own day (Own move)'] });
  expect(await planFor({ workout_plans: own, workout_templates: shared }, { userRowsOnly: true })).toEqual({ source: 'user', days: ['1: Own day (Own move)'] });
  expect(await planFor({ workout_templates: shared }, { userRowsOnly: true })).toEqual({ source: 'none', days: [] });
});
