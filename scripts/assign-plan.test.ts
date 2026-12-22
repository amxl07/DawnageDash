// Giving one plan to many clients (Task 12): who loses what, whose allergies it breaks, and exactly who has it when some fail.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { allFoods, ashaMeals, foods } from './fixtures/meal-plan-asha';
import { allergyAnswer } from '../client/src/lib/client-facts';
import { checkClients, labelNote, ownFoodsNote, planForOthers, planNotes, type ClientNow } from '../client/src/lib/nutrition/assign';
import type { MealPlanDraft } from '../client/src/lib/nutrition/types';
import { TimedOut } from '../client/src/lib/time-limit';
import { sendPlan, sendSummary, sendToAll, type SendResult } from '../client/src/lib/send-plans';

const plan = (over: Partial<MealPlanDraft> = {}): MealPlanDraft => ({ dietType: 'Eggetarian', targets: { calories: 1750, protein: 110, carbs: null, fats: null }, meals: ashaMeals(), ...over });
const client = (name: string, over: Partial<ClientNow> = {}): ClientNow => ({ id: name.toLowerCase(), name, plan: null, target: null, allergies: null, allergiesUnknown: false, hasDraft: false, ...over });

// ---------------------------------------------------------------- what other coaches can check
test('a coach’s own food in a shared plan: other coaches’ checks only know it by its name', () => {
  assert.equal(ownFoodsNote(plan(), allFoods), null);
  const used = Array.from(new Set(plan().meals.flatMap((m) => m.items.map((i) => i.food_id))));
  const mine = (n: number) => allFoods.map((f) => (used.slice(0, n).includes(f.id) ? { ...f, coach_id: 'riya' } : f));
  const name = plan().meals.flatMap((m) => m.items).find((i) => i.food_id === used[0])!.food_name;
  assert.equal(ownFoodsNote(plan(), mine(1)), `${name} is a coach's own food. Other coaches' diet and allergy checks see only its name, so they can miss what is in it.`);
  assert.match(ownFoodsNote(plan(), mine(2))!, / and .* are a coach's own foods\. Other coaches' diet and allergy checks see only their names, so they can miss what is in them\.$/);
});

// ---------------------------------------------------------------- what they get
test('they get the meals, targets and diet type, without locks; a target of 0 is no target', () => {
  const source = plan({ targets: { calories: 1600, protein: 0, carbs: 0, fats: 60 } });
  source.meals[0].items[0].locked = true;
  const sent = planForOthers(source)!;
  assert.deepEqual([sent.dietType, sent.targets], ['Eggetarian', { calories: 1600, protein: null, carbs: null, fats: 60 }]);
  assert.equal('locked' in sent.meals[0].items[0], false);
  assert.equal(sent.meals[0].items.length, 3);
});

test('a plan with empty meals or no calories says so before it goes to anyone', () => {
  assert.deepEqual(planNotes(plan()), []);
  const part = plan();
  part.meals[1] = { key: 'mid_morning_snack', title: '', items: [] };
  part.meals[3] = { key: 'evening_snack', title: '', items: [], legacy: { description: '', calories: null, protein: null, carbs: null, fats: null } };
  assert.deepEqual(planNotes(part), ['Mid-morning snack and evening snack have no foods.']);
  const junk = plan({ meals: ashaMeals().map((m) => ({ key: m.key, title: '', items: [], legacy: { description: 'as', calories: 0, protein: 0, carbs: 0, fats: 0 } })) });
  assert.deepEqual(planNotes(junk), ['This plan lists no calories.']);
  assert.deepEqual(planNotes(plan({ meals: ashaMeals().map((m) => ({ key: m.key, title: '', items: [] })) })), ['This plan has no foods at all.']);
});

// ---------------------------------------------------------------- before it runs
test('says whose plan is replaced, who has none, and who has changes on this device', () => {
  const [asha, neha, sana] = checkClients(plan(), [
    client('Asha', { plan: { calories: 1600, diet: 'Eggetarian', publishedAt: '2026-12-10T07:30:00+05:30' }, target: { calories: 1600, diet: 'Eggetarian' }, hasDraft: true }),
    client('Neha'), client('Sana', { target: { calories: 1600, diet: 'Eggetarian' } }),
  ], allFoods);
  assert.deepEqual([asha.replaces, asha.hasDraft], [{ pair: '1,600 kcal Eggetarian', publishedAt: '2026-12-10T07:30:00+05:30' }, true]);
  assert.deepEqual([neha.replaces, neha.hasDraft, sana.replaces], [null, false, null]);
  assert.deepEqual([asha.warnings, neha.warnings, sana.warnings], [[], [], []]);
});

test('warns by name when an allergy matches a food in the plan, wherever it is written', () => {
  const written = plan({ dietType: 'Non-Vegetarian' });
  written.meals[4] = { key: 'dinner', title: '', items: [], legacy: { description: 'Prawns (100 g), Rice (60 g)', calories: 300, protein: 20, carbs: 40, fats: 2 } };
  written.meals[0].items.push({ ...written.meals[0].items[0], food_id: 'gone', food_name: 'Peanut chikki' });      // left the food list: judged by its name
  const warnings = (allergies: string | null, extra: Partial<ClientNow> = {}) => checkClients(written, [client('Asha', { allergies, ...extra })], allFoods)[0].warnings;
  assert.deepEqual(warnings('Allergic to peanuts and prawns'), ['Allergic to peanuts: Peanut chikki', 'Allergic to prawns: Prawns (100 g)']);
  assert.deepEqual(warnings('badam'), ['Allergic to badam: Almonds']);           // another name of the food
  assert.deepEqual(warnings('milk'), ['Allergic to milk: Low fat milk, Curd (dahi), Whey protein']);
  assert.deepEqual(warnings('Nuts, gluten'), ['Allergic to gluten: Wheat bread', 'Allergic to nuts (maybe peanuts): Peanut chikki', 'Allergic to nuts: Almonds']);
  assert.deepEqual(warnings('none'), []);
  assert.deepEqual(warnings(null, { allergiesUnknown: true }), ["Allergies couldn't be read, so they aren't checked"]);
});

test('warns when the diet type changes, and names the foods that do not fit the old one', () => {
  const warnings = (diet: 'Vegetarian' | 'Eggetarian' | 'Non-Vegetarian', sent = plan()) => checkClients(sent, [client('Sana', { target: { calories: 1600, diet } })], allFoods)[0].warnings;
  assert.deepEqual(warnings('Eggetarian'), []);
  assert.deepEqual(warnings('Vegetarian'), ['Vegetarian now, this plan is Eggetarian: Whole egg, Egg white']);
  assert.deepEqual(warnings('Non-Vegetarian'), ['Non-vegetarian now, this plan is Eggetarian']);
  const chicken = plan({ dietType: 'Non-Vegetarian' });
  chicken.meals = [{ ...chicken.meals[2], items: [{ ...chicken.meals[2].items[0], food_id: foods.chicken.id, food_name: foods.chicken.name }] }];
  assert.deepEqual(warnings('Vegetarian', chicken), ['Vegetarian now, this plan is Non-vegetarian: Chicken breast, raw']);
});

test('T12-15: the foods are checked against the client’s own diet type, whatever the plan is called', () => {
  const eggs = plan({ dietType: 'Vegetarian' });                                   // labelled Vegetarian, with eggs in it
  const check = (diet: 'Vegetarian' | 'Eggetarian' | 'Non-Vegetarian' | null, sent: MealPlanDraft) => {
    const [c] = checkClients(sent, [client('Sana', { allergies: 'none', target: diet && { calories: 1600, diet } })], allFoods);
    return [c.group, c.warnings, c.noDiet];
  };
  assert.deepEqual(check('Vegetarian', eggs), ['check', ['Not vegetarian: Whole egg, Egg white'], false]);
  assert.deepEqual(check('Eggetarian', eggs), ['check', ['Eggetarian now, this plan is Vegetarian'], false]);
  assert.deepEqual(check(null, eggs), ['check', ['Not vegetarian: Whole egg, Egg white'], true]);
  assert.deepEqual(check(null, plan()), ['clear', [], true]);
  assert.deepEqual(check('Eggetarian', plan()), ['clear', [], false]);
});

test('T12-15: a plan that breaks its own label says so, written meals included', () => {
  assert.equal(labelNote(plan(), allFoods), null);
  assert.equal(labelNote(plan({ dietType: 'Vegetarian' }), allFoods), 'Labelled Vegetarian, but has Whole egg and Egg white.');
  assert.equal(labelNote(plan({ dietType: 'Non-Vegetarian' }), allFoods), null);
  const written = plan({ meals: ashaMeals().map((m) => ({ key: m.key, title: '', items: [], legacy: { description: m.key === 'lunch' ? 'Chicken Breast (100 g), Rice (60 g)' : 'Oats (50 g)', calories: 300, protein: 20, carbs: 40, fats: 2 } })) });
  assert.equal(labelNote(written, []), 'Labelled Eggetarian, but has Chicken Breast (100 g).');   // by name, without the food list too
});

test('T12-12, T12-14: "No warnings" holds only clients who said they have no allergies', () => {
  const order = checkClients(plan(), [client('Zoya', { allergies: 'None' }), client('Asha'), client('Vikram', { allergies: 'milk' }), client('Neha', { target: { calories: 1, diet: 'Vegetarian' } }),
    client('Bela', { allergies: 'dust,\npenicillin' }), client('Dev', { allergies: 'No known allergies' }), client('Omar', { allergiesUnknown: true })], allFoods);
  assert.deepEqual(order.map((c) => `${c.name}: ${c.group}`), ['Neha: check', 'Omar: check', 'Vikram: check', 'Bela: check', 'Asha: no answer', 'Dev: clear', 'Zoya: clear']);
  const of = (name: string) => order.find((c) => c.name === name)!;
  assert.deepEqual(of('Vikram').allergies, { answer: 'milk', matched: true });
  assert.deepEqual([of('Bela').allergies, of('Bela').warnings], [{ answer: 'dust, penicillin', matched: false }, []]);
  assert.deepEqual([of('Dev').allergies, of('Asha').allergies, of('Neha').allergies, of('Omar').allergies], [null, 'none on file', 'none on file', null]);
});

test('an assessment that can’t be read, with an answer in the profile: that one is checked, and it says so', () => {
  const [c] = checkClients(plan(), [client('Omar', { allergies: 'badam', allergiesUnknown: true })], allFoods);
  assert.deepEqual(c.warnings, ['Allergic to badam: Almonds', "The assessment couldn't be read, so only the allergies in the profile are checked"]);
  assert.deepEqual([c.group, c.allergies], ['check', { answer: 'badam', matched: true }]);
  const [no] = checkClients(plan(), [client('Omar', { allergies: 'none', allergiesUnknown: true })], allFoods);
  assert.deepEqual([no.group, no.allergies], ['check', null]);
});

test('the allergy answer: from the assessment, else the profile; unreadable is not "none"', () => {
  assert.deepEqual(allergyAnswer('{"q64":"Peanuts"}', { allergies: 'Milk' }), { allergies: 'Peanuts', allergiesUnknown: false });
  assert.deepEqual(allergyAnswer({ q64: ['Peanuts', 'Soy'] }, null), { allergies: 'Peanuts, Soy', allergiesUnknown: false });
  assert.deepEqual(allergyAnswer(null, { allergies: ' Milk ' }), { allergies: 'Milk', allergiesUnknown: false });
  assert.deepEqual(allergyAnswer('not json', { allergies: 'Milk' }), { allergies: 'Milk', allergiesUnknown: true });
  assert.deepEqual(allergyAnswer(undefined, undefined), { allergies: null, allergiesUnknown: false });
});

// ---------------------------------------------------------------- sending
const refused = Object.assign(new Error('Only this client’s coach can save'), { code: '42501' });
test('one client: done, refused by the database, or not known', async () => {
  const sent = plan();
  const stored = async () => plan();
  assert.deepEqual(await sendPlan(sent, async () => {}, stored), { state: 'done' });
  assert.deepEqual(await sendPlan(sent, async () => { throw refused; }, stored), { state: 'failed', reason: refused.message });
  // No answer: look at what the client has now. The save may have landed all the same.
  const dropped = async () => { throw new Error('Failed to fetch'); };
  assert.deepEqual(await sendPlan(sent, dropped, stored), { state: 'done' });
  // T12-16: still the old plan, or none, a moment later says nothing. The request may have left the device and land yet.
  assert.deepEqual(await sendPlan(sent, dropped, async () => plan({ dietType: 'Vegetarian' })), { state: 'unknown', reason: null });
  assert.deepEqual(await sendPlan(sent, dropped, async () => null), { state: 'unknown', reason: null });
  assert.deepEqual(await sendPlan(sent, async () => { throw new TimedOut(); }, async () => null), { state: 'unknown', reason: null });
  // Any error from the database itself is an answer: the function is one transaction, so nothing changed.
  const broke = async () => { throw Object.assign(new Error('canceling statement due to statement timeout'), { code: '57014' }); };
  assert.deepEqual(await sendPlan(sent, broke, async () => null), { state: 'failed', reason: null });
  const lost = async () => { throw Object.assign(new Error('connection lost'), { code: '08006' }); };
  assert.deepEqual(await sendPlan(sent, lost, async () => null), { state: 'unknown', reason: null });
  assert.deepEqual(await sendPlan(sent, dropped, async () => { throw new Error('offline'); }), { state: 'unknown', reason: null });
});

test('a few at a time, one failure never stops the others, and every client gets an answer', async () => {
  const ids = Array.from({ length: 20 }, (_, n) => `c${n}`);
  let now = 0;
  let most = 0;
  const heard: string[] = [];
  const results = await sendToAll(ids, async (id): Promise<SendResult> => {
    now += 1; most = Math.max(most, now);
    await new Promise((resolve) => setTimeout(resolve, 1));
    now -= 1;
    if (id === 'c3') throw new Error('unexpected');
    return id === 'c7' ? { state: 'failed', reason: 'No' } : { state: 'done' };
  }, (id, result) => heard.push(`${id} ${result.state}`));
  assert.equal(most, 3);
  assert.equal(results.size, 20);
  assert.deepEqual([results.get('c3'), results.get('c7'), results.get('c19')], [{ state: 'unknown', reason: null }, { state: 'failed', reason: 'No' }, { state: 'done' }]);
  assert.equal(heard.filter((h) => h.endsWith('sending')).length, 20);
  assert.equal(heard.filter((h) => h.endsWith('done')).length, 18);
});

test('stopping sends no more, and the rest is reported as not changed', async () => {
  let stop = false;
  const results = await sendToAll(['a', 'b', 'c', 'd', 'e'], async (id): Promise<SendResult> => { if (id === 'b') stop = true; return { state: 'done' }; }, () => {}, { stopped: () => stop, atOnce: 1 });
  assert.deepEqual(Array.from(results.entries()), [['a', { state: 'done' }], ['b', { state: 'done' }], ...['c', 'd', 'e'].map((id) => [id, { state: 'failed', reason: 'Not sent: you stopped it.' }])]);
});

test('T12-16: a client who stood at unknown stays there when a Retry is stopped or refused, and says why', async () => {
  let stop = false;
  const send = async (id: string): Promise<SendResult> => { if (id === 'c') stop = true; return id === 'a' ? { state: 'done' } : { state: 'failed', reason: 'No' }; };
  const results = await sendToAll(['a', 'b', 'c', 'd', 'e'], send, () => {}, { stopped: () => stop, unsure: new Set(['a', 'b', 'd']), atOnce: 1 });
  assert.deepEqual(Array.from(results.values()), [
    { state: 'done' }, { state: 'unknown', reason: 'No' }, { state: 'failed', reason: 'No' },
    { state: 'unknown', reason: 'Not sent again: you stopped it.' }, { state: 'failed', reason: 'Not sent: you stopped it.' },
  ]);
});

test('the summary says who has it and who does not', () => {
  const names = new Map([['a', 'Asha Rao'], ['n', 'Neha Kapoor'], ['r', 'Rahul Iyer']]);
  const of = (...r: [string, SendResult][]) => sendSummary(new Map(r), names);
  assert.equal(of(['a', { state: 'done' }], ['n', { state: 'done' }]), '2 clients have the new plan.');
  assert.equal(of(['a', { state: 'done' }]), 'Asha Rao has the new plan.');
  assert.equal(of(['a', { state: 'done' }], ['n', { state: 'failed', reason: null }], ['r', { state: 'unknown', reason: null }]),
    "1 of 3 clients has the new plan. Nothing changed for Neha Kapoor. We couldn't confirm that Rahul Iyer has the new plan.");
  // "Nobody has it" would say more than anyone knows.
  assert.equal(of(['n', { state: 'unknown', reason: null }], ['r', { state: 'unknown', reason: null }]), "We couldn't confirm that Neha Kapoor and Rahul Iyer have the new plan.");
  assert.equal(of(['a', { state: 'failed', reason: null }], ['n', { state: 'failed', reason: null }]), 'Nobody has the new plan. Nothing changed for Asha Rao and Neha Kapoor.');
  // Minor 4: once the coach has signed out, how many is all that is said.
  const counts = (...r: [string, SendResult][]) => sendSummary(new Map(r), null);
  assert.equal(counts(['a', { state: 'done' }]), '1 client has the new plan.');
  assert.equal(counts(['a', { state: 'done' }], ['n', { state: 'failed', reason: null }], ['r', { state: 'unknown', reason: null }]),
    "1 of 3 clients has the new plan. Nothing changed for 1 client. We couldn't confirm that 1 client has the new plan.");
});
