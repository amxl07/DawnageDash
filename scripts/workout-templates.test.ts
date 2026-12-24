import assert from 'node:assert/strict';
import { test } from 'node:test';
import { activePlanLine, deleteNote, groupTemplates, pickTemplate, templateLine, templateTitle } from '../client/src/lib/workout-templates';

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

const r = (id: string, template_name: string | null, day_number: number, created_at = '2026-12-01T10:00:00+00:00') => ({ id, template_name, day_number, created_at });
const picked = (rows: ReturnType<typeof r>[]) => pickTemplate(rows).days.map((d) => d.id);

test('two templates for one choice are never mixed: the one saved last is taken whole, whatever the ids', () => {
  const later = '2026-12-02T10:00:00+00:00';
  const rows = [r('9', 'Old', 1), r('1', 'New', 1, later), r('2', 'Old', 2), r('8', 'New', 2, later), r('7', 'Old', 3)];
  const result = pickTemplate(rows);
  assert.deepEqual(result.days.map((d) => d.id), ['1', '8']);
  assert.equal(result.name, 'New');
  assert.equal(result.others, 1);
  assert.deepEqual(picked([...rows].reverse()), ['1', '8']);
});

test('a template with one day saved later than the others’ days still wins whole', () => {
  assert.deepEqual(picked([r('1', 'A', 1), r('2', 'A', 2, '2026-12-03T00:00:00+00:00'), r('3', 'B', 1, '2026-12-02T00:00:00+00:00')]), ['1', '2']);
});

test('rows without a name are a template of their own', () => {
  const result = pickTemplate([r('1', 'Named', 1), r('2', null, 1, '2026-12-02T00:00:00+00:00'), r('3', '', 2), r('4', 'Named', 2)]);
  assert.deepEqual(result.days.map((d) => d.id), ['2', '3']);
  assert.equal(result.name, null);
  assert.equal(result.others, 1);
});

test('a day saved twice inside one template: the newest row, then the higher id', () => {
  assert.deepEqual(picked([r('9', 'A', 1), r('1', 'A', 1, '2026-12-02T00:00:00+00:00')]), ['1']);
  assert.deepEqual(picked([r('1', 'A', 1), r('9', 'A', 1), r('5', 'A', 1)]), ['9']);
});

test('saved at the same time: by name, so it is always the same one', () => {
  const rows = [r('1', 'Beta', 1), r('2', 'Alpha', 1), r('3', 'Alpha', 2)];
  assert.deepEqual(picked(rows), ['2', '3']);
  assert.deepEqual(picked([...rows].reverse()), ['2', '3']);
});

test('no rows, no template', () => {
  assert.deepEqual(pickTemplate([]), { days: [], name: null, others: 0 });
});

test('which template the plan is, in words', () => {
  assert.equal(templateLine({ name: 'Riya full body', others: 0 }, false), 'From your template “Riya full body”.');
  assert.equal(templateLine({ name: 'Gym starter', others: 0 }, true), 'From the shared template “Gym starter”.');
  assert.equal(templateLine({ name: null, others: 0 }, false), 'From one of your templates.');
  assert.equal(templateLine({ name: null, others: 0 }, true), 'From a shared template.');
  assert.equal(templateLine({ name: 'A', others: 1 }, false), 'From your template “A”. You have 1 other for this choice under Templates.');
  assert.equal(templateLine({ name: null, others: 2 }, false), 'From one of your templates. You have 2 others for this choice under Templates.');
  assert.equal(templateLine({ name: 'A', others: 1 }, true), 'From the shared template “A”. There is 1 other for this choice under Templates.');
  assert.equal(templateLine({ name: null, others: 2 }, true), 'From a shared template. There are 2 others for this choice under Templates.');
});
