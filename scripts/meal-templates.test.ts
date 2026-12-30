// Meal templates on the builder (Task 12): what the phone reads, the library, saving without ever making a second shared template.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ashaMeals } from './fixtures/meal-plan-asha';
import { phoneLines, phoneMeals } from './fixtures/phone-reader';
import { deleteNote, NotChecked, ONE_SHARED, retargetNote, saveTemplate, templateValues, TwoShared, type MealTemplateItem, type TemplateStore } from '../client/src/lib/meal-template-save';
import { mealNutrients, roundNutrients } from '../client/src/lib/nutrition/compute';
import { mealDescription } from '../client/src/lib/nutrition/describe';
import { blankDraft } from '../client/src/lib/nutrition/edit';
import { fromTemplateContent, toTemplateContent } from '../client/src/lib/nutrition/plan-io';
import { templatePlan } from '../client/src/lib/nutrition/start-plan';
import { filterTemplates, libraryCards, sharedClashes, type LibraryFilter } from '../client/src/lib/nutrition/template-library';
import type { MealPlanDraft } from '../client/src/lib/nutrition/types';
import { clearKept, keptTemplates, readKept, writeKept, type KeptTemplate } from '../client/src/lib/template-draft-store';

const plan = (over: Partial<MealPlanDraft> = {}): MealPlanDraft => ({ dietType: 'Vegetarian', targets: { calories: 1600, protein: 110, carbs: null, fats: null }, meals: ashaMeals(), ...over });
const at = (calories: number) => ({ ...plan().targets, calories });
const item = (id: string, over: Partial<MealTemplateItem> = {}): MealTemplateItem => {
  const [caloriesTarget, dietType] = [over.caloriesTarget ?? 1600, over.dietType ?? 'Vegetarian'];
  return { id, name: id, caloriesTarget, dietType, coachId: null, updatedAt: '2026-12-01T00:00:00', content: toTemplateContent(plan({ dietType: dietType as never, targets: at(caloriesTarget) })), ...over };
};
/** The row as the database has it, for the phone. */
const row = (t: MealTemplateItem) => ({ id: t.id, name: t.name, calories_target: t.caloriesTarget, diet_type: t.dietType, coach_id: t.coachId, content: t.content });
const TARGET = { calories: 1600, dietType: 'Vegetarian' };

// ---------------------------------------------------------------- what the phone reads
test('the phone reads a saved template field by field: names as lines, whole calories, macros, foods', async () => {
  const draft = plan();
  draft.meals[3] = { key: 'evening_snack', title: '', items: [], legacy: { description: 'Tea, biscuits', calories: 120, protein: 2.5, carbs: 20, fats: 3.1 } };
  const meals = await phoneMeals(TARGET, { meal_templates: [row(item('t', { content: toTemplateContent(draft) }))] });
  assert.deepEqual(meals.map((m) => m.meal_type), ['Breakfast', 'Mid Morning Snack', 'Lunch', 'Evening Snack', 'Dinner']);
  meals.forEach((m, i) => {
    const { meal_type: _t, description, items, ...numbers } = m;
    assert.equal(description, mealDescription(draft.meals[i]));
    assert.deepEqual(numbers, roundNutrients(mealNutrients(draft.meals[i])));
    // As they were chosen on the dashboard, after a template's way through JSON.
    assert.deepEqual(items, draft.meals[i].items.length ? JSON.parse(JSON.stringify(draft.meals[i].items)) : null);
  });
  assert.equal(meals.filter((m) => m.items).length, 4);
  assert.deepEqual(phoneLines(meals[0].description), { first: 'Eggs on toast with milk', rest: ['Whole egg — 2 eggs (100 g)', 'Wheat bread — 2 slices (60 g)', 'Low fat milk — 200 ml'] });
  assert.deepEqual(phoneLines(meals[3].description), { first: 'Tea, biscuits', rest: [] });
});

test('a number that was never written stays "not listed" on the phone, and through a template', async () => {
  const draft = plan();
  draft.meals[0] = { key: 'breakfast', title: '', items: [], legacy: { description: 'Toast', calories: null, protein: null, carbs: 30, fats: null } };
  const content = toTemplateContent(draft);
  const [breakfast] = await phoneMeals(TARGET, { meal_templates: [row(item('t', { content }))] });
  assert.deepEqual(breakfast, { meal_type: 'Breakfast', description: 'Toast', calories: null, protein: null, carbs: 30, fats: null, items: null });
  assert.deepEqual(fromTemplateContent(content).meals[0], draft.meals[0]);
});

test('empty meals are shown as empty, not as an error', async () => {
  const content = toTemplateContent(blankDraft('Vegetarian', at(1600)));
  const meals = await phoneMeals(TARGET, { meal_templates: [row(item('t', { content }))] });
  assert.deepEqual(meals.map((m) => [m.description, m.calories]), Array(5).fill([null, 0]));
});

test('two shared templates for one pair are an error on the phone (why T12-1 exists)', async () => {
  await assert.rejects(phoneMeals(TARGET, { meal_templates: [row(item('a')), row(item('b'))] }));
  assert.equal((await phoneMeals(TARGET, { meal_templates: [row(item('a')), row(item('b', { coachId: 'riya' })), row(item('c', { caloriesTarget: 1800 }))] })).length, 5);
});

test('the calories and diet type a template is found by win over what its content says', () => {
  const t = item('t', { caloriesTarget: 1800, dietType: 'Eggetarian', content: toTemplateContent(plan()) });
  const read = templatePlan(t)!;
  assert.deepEqual([read.targets.calories, read.targets.protein, read.dietType], [1800, 110, 'Eggetarian']);
  assert.equal(templatePlan({ ...t, content: '{"breakfast":' }), null);
});

// ---------------------------------------------------------------- the library
const LIBRARY = [
  item('lean', { name: 'Lean start', caloriesTarget: 1400 }), item('high', { name: 'High protein', caloriesTarget: 2000, dietType: 'Non-Vegetarian' }),
  item('mid', { name: 'Office days', caloriesTarget: 1600, dietType: 'Eggetarian' }), item('broken', { name: 'Broken', caloriesTarget: 1500, content: 'nope' }),
  item('text', { name: 'Old text', caloriesTarget: 1600, content: JSON.stringify({ breakfast: { name: 'Toast', calories: 200, protein: 5, carbs: 30, fats: 4 } }) }),
];
const found = (f: Partial<LibraryFilter>) => filterTemplates(libraryCards(LIBRARY), { find: '', diet: 'all', calories: 'all', ...f }).map((c) => c.id);

test('the library lists by calories, then diet type, and shows each template’s own totals', () => {
  const cards = libraryCards(LIBRARY);
  assert.deepEqual(cards.map((c) => c.id), ['lean', 'broken', 'text', 'mid', 'high']);
  const [lean, broken, text] = cards;
  assert.equal(lean.totals!.calories.toFixed(0), '1626');
  assert.deepEqual([broken.totals, text.totals!.calories], [null, 200]);
  assert.deepEqual([lean.written, text.written], [false, true]);       // still a text template
});
test('filters by diet type and calorie range, and searches by name, diet or calories', () => {
  assert.deepEqual(found({}), ['lean', 'broken', 'text', 'mid', 'high']);
  assert.deepEqual(found({ diet: 'Eggetarian' }), ['mid']);
  assert.deepEqual(found({ calories: 'under-1500' }), ['lean']);
  assert.deepEqual(found({ calories: '1500-1999' }), ['broken', 'text', 'mid']);
  assert.deepEqual(found({ calories: '2000-2499' }), ['high']);
  assert.deepEqual(found({ calories: 'from-2500' }), []);
  assert.deepEqual(found({ find: ' OFFICE ' }), ['mid']);
  assert.deepEqual(found({ find: 'non-veg' }), ['high']);
  for (const find of ['1600', '1,600', '1600 kcal']) assert.deepEqual(found({ find }), ['text', 'mid'], find);
  assert.deepEqual(found({ find: 'office 1600' }), ['mid']);
  assert.deepEqual(found({ find: '1600', diet: 'Vegetarian' }), ['text']);
});
test('two shared templates for one pair are pointed out', () => {
  assert.deepEqual(sharedClashes([item('a'), item('b', { caloriesTarget: 1800 }), item('c', { coachId: 'riya' })]), []);
  assert.deepEqual(sharedClashes([item('a'), item('b')]), [{ pair: '1,600 kcal Vegetarian', names: ['a', 'b'] }]);
});

// ---------------------------------------------------------------- saving
/** The table in memory. `before` runs once, just before the named call, as another coach would. */
function table(rows: MealTemplateItem[], before: Partial<Record<keyof TemplateStore, () => void>> = {}, allowed: (t: MealTemplateItem) => boolean = () => true) {
  const now = new Map(rows.map((r) => [r.id, r]));
  let tick = 0;
  const calls: string[] = [];
  const step = (name: keyof TemplateStore) => { calls.push(name); const run = before[name]; delete before[name]; run?.(); };
  const store: TemplateStore = {
    read: async (id) => { step('read'); return now.get(id) ?? null; },
    shared: async (calories, diet) => { step('shared'); return Array.from(now.values()).filter((t) => t.coachId === null && t.caloriesTarget === calories && t.dietType === diet); },
    insert: async (t) => { step('insert'); const made = { ...t, updatedAt: `new-${tick++}` }; now.set(t.id, made); return made; },
    update: async (seen, values) => {
      step('update');
      const old = now.get(seen.id);
      if (!old || old.updatedAt !== seen.updatedAt || !allowed(old)) return null;
      const made = { ...old, ...values, updatedAt: `new-${tick++}` };
      now.set(seen.id, made);
      return made;
    },
    remove: async (id) => { step('remove'); return now.delete(id); },
  };
  return { store, now, calls, pairs: () => Array.from(now.values()).filter((t) => t.coachId === null).map((t) => `${t.caloriesTarget} ${t.dietType}`).sort() };
}
const mine = (over: Partial<MealPlanDraft> = {}, extra: { id?: string; name?: string; coachId?: string | null } = {}) => ({ id: 'n', name: 'New one', plan: plan(over), coachId: null, ...extra });

test('a new shared template is refused when the pair has one, also one made since the page was opened', async () => {
  const taken = table([item('old')]);
  assert.deepEqual(await saveTemplate(taken.store, mine(), null), { ok: false, why: 'taken', by: item('old') });
  assert.deepEqual([taken.pairs(), taken.calls.includes('insert')], [['1600 Vegetarian'], false]);
  const free = table([item('old')]);
  const saved = await saveTemplate(free.store, mine({ targets: at(1800) }), null);
  assert.ok(saved.ok);
  assert.deepEqual([saved.saved.caloriesTarget, saved.saved.dietType, saved.saved.coachId, saved.saved.name], [1800, 'Vegetarian', null, 'New one']);
  assert.equal(fromTemplateContent(saved.saved.content).targets.calories, 1800);
});

test('two people saving the same pair at the same moment never leave two', async () => {
  const race = table([], { insert: () => { race.now.set('theirs', item('theirs')); } });   // after the check, just before ours
  assert.deepEqual(await saveTemplate(race.store, mine(), null), { ok: false, why: 'taken', by: item('theirs') });
  assert.deepEqual(race.pairs(), ['1600 Vegetarian']);
  const both = table([]);
  await Promise.all([saveTemplate(both.store, mine(), null), saveTemplate(both.store, mine({}, { id: 'm' }), null)]);
  assert.ok(both.pairs().length <= 1);
  // The same when a shared template moves to other calories: it goes back to where it was.
  const old = item('old');
  const move = table([old], { update: () => { move.now.set('theirs', item('theirs', { caloriesTarget: 1800 })); } });
  assert.equal((await saveTemplate(move.store, mine({ targets: at(1800) }, { id: 'old' }), old)).ok, false);
  assert.deepEqual(move.pairs(), ['1600 Vegetarian', '1800 Vegetarian']);
  assert.deepEqual([move.now.get('old')!.content, move.now.get('old')!.name], [old.content, 'old']);
});

test('when a second one can’t be taken back, that is said and not hidden', async () => {
  const stuck = table([], { insert: () => { stuck.now.set('theirs', item('theirs')); } });
  stuck.store.remove = async () => { throw new Error('offline'); };
  await assert.rejects(saveTemplate(stuck.store, mine(), null), /two shared templates for 1,600 kcal Vegetarian/i);
});

// The three ways to a "Saved" with two there (I1). Retry repeats the same call.
test('Retry after a take-back that failed looks again: taken back then, or said again, never "saved"', async () => {
  const stuck = table([], { insert: () => { stuck.now.set('theirs', item('theirs')); } });
  const remove = stuck.store.remove;
  stuck.store.remove = async () => { throw new Error('offline'); };
  await assert.rejects(saveTemplate(stuck.store, mine(), null), TwoShared);
  await assert.rejects(saveTemplate(stuck.store, mine(), null), TwoShared);      // still offline, and still two
  stuck.store.remove = remove;
  assert.deepEqual(await saveTemplate(stuck.store, mine(), null), { ok: false, why: 'taken', by: item('theirs') });
  assert.deepEqual(Array.from(stuck.now.keys()), ['theirs']);
  // The same for one that moved: it goes back to where it was opened.
  const old = item('old');
  const move = table([old], { update: () => { move.now.set('theirs', item('theirs', { caloriesTarget: 1800 })); } });
  const { update } = move.store;
  let writes = 0;
  move.store.update = async (...args) => { if (++writes === 2) throw new Error('offline'); return update(...args); };
  const moved = mine({ targets: at(1800) }, { id: 'old' });
  await assert.rejects(saveTemplate(move.store, moved, old), TwoShared);
  const again = await saveTemplate(move.store, moved, old);
  assert.ok(!again.ok && again.why === 'taken');
  assert.deepEqual([move.pairs(), move.now.get('old')!.name], [['1600 Vegetarian', '1800 Vegetarian'], 'old']);
});

test('the answer of the first save is lost and someone takes the pair: Retry doesn’t say saved', async () => {
  const { store, now, pairs } = table([]);
  assert.ok((await saveTemplate(store, mine(), null)).ok);                        // this answer never arrived
  now.set('theirs', item('theirs'));                                             // saved from a page that looked before ours landed
  assert.deepEqual(await saveTemplate(store, mine(), null), { ok: false, why: 'taken', by: item('theirs') });
  assert.deepEqual(pairs(), ['1600 Vegetarian']);
  // A change that never touched the pair has nothing to do with a second one there: the library points that out.
  const old = item('old');
  const edit = table([old, item('twin')]);
  assert.ok((await saveTemplate(edit.store, mine({}, { id: 'old' }), old)).ok);
  assert.ok((await saveTemplate(edit.store, mine({}, { id: 'old' }), old)).ok);
  assert.equal(edit.now.size, 2);
});

test('an earlier try moved it and its answer was lost: going back to the first calories looks whether they are still free', async () => {
  const old = item('old');
  const lost = async () => {
    const t = table([old]);
    await saveTemplate(t.store, mine({ targets: at(1800) }, { id: 'old' }), old);   // got through, but this answer never arrived
    return t;
  };
  const back = mine({}, { id: 'old' });
  const before = [templateValues(mine({ targets: at(1800) }))];
  const taken = await lost();
  taken.now.set('theirs', item('theirs'));
  // It stays where the earlier try put it: where it came from is taken.
  assert.deepEqual(await saveTemplate(taken.store, back, old, before), { ok: false, why: 'taken', by: item('theirs') });
  assert.deepEqual(taken.pairs(), ['1600 Vegetarian', '1800 Vegetarian']);
  // Someone is just as fast: it goes back to the 1800 it had right before this save.
  const race = await lost();
  const { update } = race.store;
  let writes = 0;
  race.store.update = async (...args) => { if (++writes === 1) race.now.set('theirs', item('theirs')); return update(...args); };
  assert.deepEqual(await saveTemplate(race.store, back, old, before), { ok: false, why: 'taken', by: item('theirs') });
  assert.deepEqual(race.pairs(), ['1600 Vegetarian', '1800 Vegetarian']);
  // Still free: saved there.
  const free = await lost();
  assert.ok((await saveTemplate(free.store, back, old, before)).ok);
  assert.deepEqual(free.pairs(), ['1600 Vegetarian']);
});

test('when the look after saving fails, that is said, and Retry looks again', async () => {
  for (const theirs of [false, true]) {
    const t = table([], { insert: () => { if (theirs) t.now.set('theirs', item('theirs')); } });
    const { shared } = t.store;
    let looks = 0;
    t.store.shared = async (...args) => { if (++looks === 2) throw new Error('offline'); return shared(...args); };
    await assert.rejects(saveTemplate(t.store, mine(), null), (e) => e instanceof NotChecked && /1,600 kcal Vegetarian/.test(e.message));
    const again = await saveTemplate(t.store, mine(), null);
    assert.deepEqual([again.ok, t.now.size], [!theirs, 1]);
  }
});

const refused = (constraint: string) => () => { throw Object.assign(new Error(`duplicate key value violates unique constraint "${constraint}"`), { code: '23505' }); };

test('T12-17: with the unique index, the database’s refusal is the same answer: taken, by whom', async () => {
  const duplicate = refused(ONE_SHARED);
  const race = table([], { insert: () => { race.now.set('theirs', item('theirs')); duplicate(); } });
  assert.deepEqual(await saveTemplate(race.store, mine(), null), { ok: false, why: 'taken', by: item('theirs') });
  const old = item('old');
  const move = table([old], { update: () => { move.now.set('theirs', item('theirs', { caloriesTarget: 1800 })); duplicate(); } });
  const moved = await saveTemplate(move.store, mine({ targets: at(1800) }, { id: 'old' }), old);
  assert.ok(!moved.ok && moved.why === 'taken' && moved.by.id === 'theirs');
  assert.equal(move.now.get('old'), old);
  // Refused, but the one that was in the way is gone again: nothing to ask about, so it can only be tried again.
  await assert.rejects(saveTemplate(table([], { insert: duplicate }).store, mine(), null), /duplicate key/);
});

test('T12-22: a refusal by the primary key means that an earlier try was saved, also for a coach’s own template', async () => {
  for (const coachId of [null, 'riya']) {
    const late = table([], { insert: () => { late.now.set('n', { id: 'n', coachId, ...templateValues(mine()), updatedAt: 'first' }); refused('meal_templates_pkey')(); } });
    const saved = await saveTemplate(late.store, mine({}, { coachId }), null);
    assert.ok(saved.ok && saved.saved.updatedAt === 'first');
    // Saved by that try, and someone else took the pair as well: still looked for.
    if (coachId === null) {
      const two = table([], { insert: () => { two.now.set('n', { id: 'n', coachId, ...templateValues(mine()), updatedAt: 'first' }); two.now.set('theirs', item('theirs')); refused('meal_templates_pkey')(); } });
      assert.deepEqual(await saveTemplate(two.store, mine(), null), { ok: false, why: 'taken', by: item('theirs') });
      assert.deepEqual(two.pairs(), ['1600 Vegetarian']);
    }
  }
  // A row this coach can't see has the id: an error, not an endless loop. And any other constraint is an error as well.
  await assert.rejects(saveTemplate(table([], { insert: refused('meal_templates_pkey') }).store, mine(), null), /duplicate key/);
  await assert.rejects(saveTemplate(table([], { insert: refused('something_else') }).store, mine(), null), /duplicate key/);
});

test('what an earlier try left behind is this coach’s, also when they have changed the template since', async () => {
  // Two there and not taken back; now with another name. "Someone else changed it" would be wrong, and saving over it would leave two.
  const stuck = table([], { insert: () => { stuck.now.set('theirs', item('theirs')); } });
  const { remove } = stuck.store;
  stuck.store.remove = async () => { throw new Error('offline'); };
  await assert.rejects(saveTemplate(stuck.store, mine(), null), TwoShared);
  stuck.store.remove = remove;
  const renamed = mine({}, { name: 'Renamed' });
  const before = [templateValues(mine())];
  assert.deepEqual(await saveTemplate(stuck.store, renamed, null, before), { ok: false, why: 'taken', by: item('theirs') });
  assert.deepEqual(Array.from(stuck.now.keys()), ['theirs']);
  // The answer was lost and it moved on to a free pair: that one row is saved there.
  const lost = table([]);
  await saveTemplate(lost.store, mine(), null);
  const next = await saveTemplate(lost.store, mine({ targets: at(1800) }), null, before);
  assert.ok(next.ok && next.saved.id === 'n');
  assert.deepEqual(lost.pairs(), ['1800 Vegetarian']);
  // Someone else's change is still theirs.
  const changed = await saveTemplate(table([item('n', { name: 'By Dev' })]).store, renamed, null, before);
  assert.ok(!changed.ok && changed.why === 'changed');
});

test('changing the calories or diet type of a shared template to a taken pair is refused; a free pair and its own are fine', async () => {
  const old = item('old');
  const rows = () => table([old, item('b', { caloriesTarget: 1800 }), item('c', { dietType: 'Eggetarian' })]);
  for (const over of [{ targets: at(1800) }, { dietType: 'Eggetarian' as const }]) {
    const { store, pairs } = rows();
    const result = await saveTemplate(store, mine(over, { id: 'old' }), old);
    assert.deepEqual([result.ok, pairs()], [false, ['1600 Eggetarian', '1600 Vegetarian', '1800 Vegetarian']]);
  }
  for (const [calories, after] of [[1700, '1700 Vegetarian'], [1600, '1600 Vegetarian']] as const) {
    const { store, pairs } = rows();
    assert.ok((await saveTemplate(store, mine({ targets: at(calories) }, { id: 'old' }), old)).ok);
    assert.ok(pairs().includes(after) && pairs().length === 3);
  }
});

test('replacing the one that has the pair changes that row and nothing else', async () => {
  const [old, there] = [item('old'), item('there', { name: 'Vegetarian Plan 1800', caloriesTarget: 1800 })];
  const { store, now } = table([old, there]);
  const edited = mine({ targets: at(1800) }, { id: 'old', name: 'Better 1800' });
  const refused = await saveTemplate(store, edited, old);
  assert.ok(!refused.ok && refused.why === 'taken');
  assert.ok((await saveTemplate(store, { ...edited, id: refused.by.id }, refused.by)).ok);
  assert.deepEqual([now.size, now.get('old'), now.get('there')!.name, now.get('there')!.caloriesTarget], [2, old, 'Better 1800', 1800]);
});

test('a coach’s own templates may share a pair', async () => {
  const { store, now, calls } = table([item('a', { coachId: 'riya' }), item('s')]);
  assert.ok((await saveTemplate(store, mine({}, { coachId: 'riya' }), null)).ok);
  assert.equal(now.size, 3);
  assert.ok(!calls.includes('shared'));
});

test('a template someone else changed, moved or deleted is never overwritten without asking', async () => {
  const old = item('old');
  for (const theirs of [{ ...old, name: 'Theirs', updatedAt: '2' }, { ...old, caloriesTarget: 1700, updatedAt: '2' }, { ...old, content: toTemplateContent(blankDraft('Vegetarian', at(1600))) }]) {
    const changed = table([theirs]);
    assert.deepEqual(await saveTemplate(changed.store, mine({}, { id: 'old' }), old), { ok: false, why: 'changed', now: theirs });
    assert.equal(changed.now.get('old'), theirs);
    assert.ok((await saveTemplate(changed.store, mine({}, { id: 'old' }), theirs)).ok, 'once the coach has seen their version');
  }
  // Between the look and the save.
  const theirs = { ...old, name: 'Theirs', updatedAt: '2' };
  const late = table([old], { update: () => { late.now.set('old', theirs); } });
  assert.deepEqual(await saveTemplate(late.store, mine({}, { id: 'old' }), old), { ok: false, why: 'changed', now: theirs });
  assert.equal(late.now.get('old'), theirs);
  assert.deepEqual(await saveTemplate(table([]).store, mine({}, { id: 'old' }), old), { ok: false, why: 'gone' });
  // Only the time of the last change is new: it is still the same template.
  assert.ok((await saveTemplate(table([{ ...old, updatedAt: 'later' }]).store, mine({}, { id: 'old' }), old)).ok);
});

test('a save the database quietly ignores (no permission) is not reported as saved', async () => {
  const old = item('old');
  assert.deepEqual(await saveTemplate(table([old], {}, () => false).store, mine({}, { id: 'old' }), old), { ok: false, why: 'refused' });
});

test('saving again after the answer got lost says saved, and makes no second template', async () => {
  const { store, now } = table([]);
  const first = await saveTemplate(store, mine(), null);
  const again = await saveTemplate(store, mine(), null);        // the page never heard of the first
  assert.ok(first.ok && again.ok);
  assert.deepEqual([now.size, again.saved], [1, first.saved]);
});

test('what clients see is said before a shared template is moved or deleted', () => {
  assert.equal(retargetNote(item('t'), { calories: 1800, dietType: 'Vegetarian' }),
    'Clients with a 1,600 kcal Vegetarian target and no plan of their own see this template in the app. After this change they see no plan. Clients with a 1,800 kcal Vegetarian target and no plan of their own see it instead.');
  assert.equal(retargetNote(item('t'), { calories: 1600, dietType: 'Vegetarian' }), null);
  assert.equal(retargetNote(item('t', { coachId: 'riya' }), { calories: 1800, dietType: 'Vegetarian' }), null);
  assert.equal(deleteNote(item('t')), "Clients with a 1,600 kcal Vegetarian target and no plan of their own see this template in the app. Once it is deleted, they see no plan. This can't be undone.");
  // Minor 5: with a second shared one for the pair, clients see an error now, and deleting one is what repairs it.
  assert.equal(deleteNote(item('t'), [item('u')]), "There is another shared template for 1,600 kcal Vegetarian: “u”. Clients who rely on them see an error in the app now. Once this one is deleted, they see “u”. This can't be undone.");
  assert.equal(deleteNote(item('t'), [item('u'), item('v')]), "There are 2 other shared templates for 1,600 kcal Vegetarian. Clients who rely on them see an error in the app until only one is left. This can't be undone.");
  assert.equal(retargetNote(item('t'), { calories: 1800, dietType: 'Vegetarian' }, [item('u')]), 'Clients with a 1,600 kcal Vegetarian target and no plan of their own see an error in the app now, because there are two shared templates for them. After this change they see “u”. Clients with a 1,800 kcal Vegetarian target and no plan of their own see this template instead.');
  assert.equal(deleteNote(item('t', { coachId: 'riya' })), "Clients who already have this plan keep it. This can't be undone.");
});

// ---------------------------------------------------------------- changes kept on the device
test('unsaved changes are kept whole and read back; anything that is not a template is ignored', () => {
  const data = new Map<string, string>();
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, v); }, removeItem: (k: string) => { data.delete(k); },
    key: (i: number) => Array.from(data.keys())[i] ?? null, get length() { return data.size; },
  };
  const kept: KeptTemplate = { id: 'a', name: 'Mine', coachId: 'riya', draft: plan(), opened: item('a', { coachId: 'riya' }) };
  assert.equal(writeKept('riya', kept), true);
  assert.equal(writeKept('riya', { ...kept, id: 'b', coachId: null, opened: null }), true);
  data.set('dawnage-meal-draft:priya', JSON.stringify(plan()));            // a client's draft is something else
  data.set('dawnage-template-draft:riya:c', 'not json');
  data.set('dawnage-template-draft:riya:d', JSON.stringify({ ...kept, id: 'other' }));
  data.set('dawnage-template-draft:riya:e', JSON.stringify({ ...kept, id: 'e', draft: { ...plan(), targets: { calories: 0 } } }));
  assert.deepEqual(readKept('riya', 'a'), JSON.parse(JSON.stringify(kept)));
  assert.deepEqual(keptTemplates('riya').map((k) => [k.id, k.opened === null]), [['a', false], ['b', true]]);
  // Minor 3: another coach on the same computer sees none of them, and their own changes to the same template take nothing away.
  assert.deepEqual([keptTemplates('dev'), readKept('dev', 'b')], [[], null]);
  assert.equal(writeKept('dev', { ...kept, id: 'b', name: 'By Dev', coachId: null, opened: null }), true);
  clearKept('dev', 'a');
  assert.deepEqual([readKept('riya', 'b')!.name, readKept('dev', 'b')!.name, readKept('riya', 'a')!.name], ['Mine', 'By Dev', 'Mine']);
  clearKept('riya', 'a');
  assert.deepEqual(keptTemplates('riya').map((k) => k.id), ['b']);
  (globalThis as { localStorage?: unknown }).localStorage = { getItem: () => null, setItem: () => { throw new Error('full'); } };
  assert.equal(writeKept('riya', kept), false);
});
test('changes kept before 22 December 2026 have no owner: a coach’s own are theirs, shared ones show until someone goes on with them', () => {
  const data = new Map<string, string>();
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, v); }, removeItem: (k: string) => { data.delete(k); },
    key: (i: number) => Array.from(data.keys())[i] ?? null, get length() { return data.size; },
  };
  const old = (id: string, coachId: string | null): KeptTemplate => ({ id, name: `Old ${id}`, coachId, draft: plan(), opened: null });
  for (const k of [old('own', 'riya'), old('all', null)]) data.set(`dawnage-template-draft:${k.id}`, JSON.stringify(k));
  assert.deepEqual([keptTemplates('riya').map((k) => k.id), keptTemplates('dev').map((k) => k.id), readKept('dev', 'own')], [['own', 'all'], ['all'], null]);
  assert.equal(writeKept('dev', { ...old('all', null), name: 'Dev’s now' }), true);
  assert.deepEqual([keptTemplates('riya').map((k) => k.id), keptTemplates('dev').map((k) => k.name)], [['own'], ['Dev’s now']]);
  clearKept('dev', 'own');                                                  // not theirs to clear
  assert.equal(readKept('riya', 'own')!.name, 'Old own');
  clearKept('riya', 'own');
  assert.deepEqual(keptTemplates('riya'), []);
});
