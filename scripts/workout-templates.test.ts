import assert from 'node:assert/strict';
import { test } from 'node:test';
import { activePlanLine, deleteNote, groupTemplates, templateTitle } from '../client/src/lib/workout-templates';

const t = (over: Partial<Parameters<typeof templateTitle>[0]> & { level?: string }) => ({ level: 'Beginner', workoutType: 'GYM_WORKOUT', subCategory: null, daysPerWeek: 3, templateName: '', ...over });

test('a template without a name is called by its type, category and days', () => {
  assert.equal(templateTitle(t({ templateName: 'Riya full body' })), 'Riya full body');
  assert.equal(templateTitle(t({})), 'Gym Workout (3-day)');
  assert.equal(templateTitle(t({ subCategory: '0_EXPERIENCE' })), 'Gym Workout, 0 Experience (3-day)');
});

test('templates are grouped by level in order, then by type and category, sorted by name and days', () => {
  const list = [t({ level: 'Advanced', workoutType: 'POWERBUILDING', templateName: 'C' }), t({ templateName: 'B' }), t({ templateName: 'A', daysPerWeek: 4 }), t({ subCategory: '0_EXPERIENCE', templateName: 'Z' })];
  assert.deepEqual(groupTemplates(list, '').map((l) => [l.level, l.groups.map((g) => [g.label, g.templates.map((x) => x.templateName)])]), [
    ['Beginner', [['Gym Workout', ['A', 'B']], ['Gym Workout, 0 Experience', ['Z']]]],
    ['Advanced', [['Powerbuilding', ['C']]]],
  ]);
});

test('search looks at the name, the type and the category', () => {
  const list = [t({ templateName: 'Riya full body' }), t({ workoutType: 'HOME_WORKOUT', subCategory: 'JUST_DBS', templateName: 'Two' })];
  const names = (q: string) => groupTemplates(list, q).flatMap((l) => l.groups.flatMap((g) => g.templates.map((x) => x.templateName)));
  assert.deepEqual(names('FULL'), ['Riya full body']);
  assert.deepEqual(names('home'), ['Two']);
  assert.deepEqual(names('dumbbells'), ['Two']);
  assert.deepEqual(names('nothing'), []);
});

test('the plan a client follows, in words', () => {
  assert.equal(activePlanLine(JSON.stringify({ level: 'Beginner', workoutType: 'GYM_WORKOUT', daysPerWeek: 3 })), 'Beginner · Gym Workout · 3 days a week');
  assert.equal(activePlanLine(null), 'No active plan');
  assert.equal(activePlanLine('not json'), 'No active plan');
  assert.equal(activePlanLine('{}'), 'No active plan');
});

test('what deleting does: assigned copies stay; a shared one can also be on phones without a plan of their own', () => {
  assert.equal(deleteNote(t({}), false), 'Clients you assigned it to keep their plan. This can’t be undone.');
  assert.equal(deleteNote(t({ subCategory: '0_EXPERIENCE' }), true),
    'Clients it was assigned to keep their plan. Clients on Beginner · Gym Workout · 0 Experience · 3 days a week who have no plan of their own may see it in the app, and will stop seeing it. This can’t be undone.');
});
