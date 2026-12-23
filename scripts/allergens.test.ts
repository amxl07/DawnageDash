// Allergy warnings by related food (T12-12): the client's word and the food's name are often two names for one thing.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { allFoods, foods } from './fixtures/meal-plan-asha';
import { allergensIn, isPlainNo, shortAnswer } from '../client/src/lib/nutrition/allergens';
import { allergenIn, allergyWarning, inWords, writtenWarnings } from '../client/src/lib/nutrition/guards';

const warns = (answer: string, names: string[]) => names.filter((n) => allergenIn(inWords(n), answer) !== null);
const all = (answer: string, names: string) => { const list = names.split(', '); assert.deepEqual(warns(answer, list), list, `all of these for "${answer}"`); };
const none = (answer: string, names: string) => assert.deepEqual(warns(answer, names.split(', ')), [], `none of these for "${answer}"`);

test('milk: every way to say it finds every food made of it', () => {
  const dairy = 'Milk (Toned), Curd, Dahi, Low Fat Paneer, Whey Protein Isolate, Ghee, Lassi, Chaas, Buttermilk, Greek Yogurt, Cheese Slice, Chocolate, Tea, Butter, Butter chicken, Fresh Cream, Ice Cream, Gulab Jamun, Kheer';
  for (const answer of ['Lactose intolerant', 'Dairy', 'milk', 'Milk products', 'I get a rash from paneer', 'doodh', 'casein']) all(answer, dairy);
});

test('what only sounds like milk is not dairy', () => {
  none('Lactose intolerant', 'Coconut Milk, Almond Milk, Soya Milk, Milk Soya, Oat Milk, Peanut Butter, Almond Butter, Butter Beans, Butter Lettuce, Cream Crackers, Custard Apple, Black Coffee, Green Tea, Coconut Oil, Rice');
});

test('every warning of before still fires, whatever the family says', () => {
  all('milk', 'Coconut Milk, Almond Milk, Oat Milk');
  assert.equal(allergyWarning(inWords('Coconut Milk'), 'Allergic to milk'), 'Check allergy: milk');
  all('butter', 'Peanut Butter, Butter Beans');
  all('Allergic to tomatoes', 'Tomato, Tomato Juice');
  assert.equal(allergenIn(foods.almonds, 'badam'), 'badam');                                     // another name of the food
});

test('nuts, and peanuts with them; a peanut allergy says nothing about almonds', () => {
  const tree = 'Almonds, Badam (10 pcs), Cashew Nuts, Kaju, Walnuts, Akhrot, Pista Barfi, Pistachios Raw, Hazelnuts, Dry fruit laddoo, Kheer';
  for (const answer of ['Nuts', 'nut allergy', 'tree nuts', 'dry fruits', 'almonds', 'kaju']) all(answer, tree);
  const peanut = 'Peanut Butter, Peanuts, Groundnut chutney, Ground Nuts, Moongphali';
  for (const answer of ['Peanuts', 'groundnut', 'moong phali']) { all(answer, peanut); none(answer, 'Almonds, Cashew Nuts, Pine Nuts, Walnuts, Almond Butter, Foxnuts'); }
  assert.equal(allergyWarning(foods.peanutButter, 'Nuts'), 'Check allergy: nuts (maybe peanuts)');
  assert.equal(allergyWarning(foods.almonds, 'Nuts'), 'Check allergy: nuts');
  assert.equal(allergyWarning(foods.peanutButter, 'nuts and peanuts'), 'Check allergy: peanuts');
  none('tree nuts', 'Peanut Butter, Groundnut chutney');
  none('Nuts', 'Coconut, Coconut Oil, Whole Nutmeg, Foxnuts (makhana)');
});

test('fish and shellfish: seafood is both', () => {
  const fish = 'Salmon, Tuna Fish, Rohu curry, Machli fry, Pomfret, Anchovies';
  const shell = 'Prawn, Prawns masala, Shrimp, Jhinga, Crab, Squid, Mussels';
  for (const answer of ['Seafood', 'sea food', 'fish and shell fish']) { all(answer, fish); all(answer, shell); }
  all('Fish', fish); none('Fish', shell);
  all('Shellfish', shell); none('shellfish', fish);
  none('Shellfish', 'Oyster mushroom');
});

test('gluten, egg, soy and sesame', () => {
  const wheat = 'Wheat Bread, Wheat Flour, Roti, Tandoori roti, Chapati, Atta, Maida, Suji halwa, Rava idli, Naan, Paratha, Pasta, Noodles, Biscuits, Pizza';
  for (const answer of ['Gluten', 'wheat', 'Coeliac disease', 'atta']) all(answer, wheat);
  none('Gluten', 'Rice, Rice Flour, Corn Flour, Besan, Coconut Flour, Rice Noodles, Ragi roti, Jowar roti, Buckwheat, Rice Cakes');
  all('Eggs', 'Whole Egg, Omelette, Anda bhurji, Mayonnaise, Chocolate Cake');
  none('Eggs', 'Eggless Cake, Paneer, Rice Cakes, Pancake Syrup');
  for (const answer of ['Soy', 'soya', 'soybean', 'tofu']) all(answer, 'Soya Chunks, Tofu, Soy sauce, Soybean Oil, Soya Chaap');
  for (const answer of ['sesame', 'til']) all(answer, 'Sesame Seeds, Til laddu, Tahini, Hummus');
});

test('the warning is in the client’s words, one for each thing they wrote', () => {
  assert.equal(allergyWarning(inWords('Paneer'), 'Lactose intolerant'), 'Check allergy: lactose');
  assert.equal(allergyWarning(inWords('Prawn curry'), 'All sea food'), 'Check allergy: sea food');
  assert.equal(allergyWarning(inWords('Milk'), 'curd and milk'), 'Check allergy: milk');          // the word that is in the name, when there is one
  assert.equal(allergyWarning(inWords('Curd'), 'milk, dairy, cheese'), 'Check allergy: milk');    // three words, one allergy
  assert.deepEqual(allergensIn(inWords('Pizza'), 'Gluten and dairy, no eggs'), ['gluten', 'dairy']);
  assert.equal(allergyWarning(inWords('Peanut Butter'), 'peanut butter'), 'Check allergy: peanut');
  assert.equal(allergyWarning(inWords('Soya Milk'), 'milk, soy'), 'Check allergy: soy');
  assert.deepEqual(writtenWarnings('Roti (2 pcs), Curd (100 g), Rice (60 g)', allFoods, 'Vegetarian', 'gluten, lactose'), ['Check allergy: gluten', 'Check allergy: lactose']);
});

test('saying no is no warning; "not allergic to milk" is no worse than it was, and "no milk" warns', () => {
  const plan = ['Milk', 'Curd', 'Paneer', 'Peanut Butter', 'Almonds', 'Roti', 'Whole Egg', 'Fish', 'Til laddu', 'Tofu', 'Prawn'];
  for (const answer of ['no allergies', 'NA', 'N/A', 'nil', '-', 'None', 'No known allergies', 'not that I know of', '']) assert.deepEqual(warns(answer, plan), [], answer);
  assert.deepEqual(warns('Not allergic to milk', plan), ['Milk']);
  assert.deepEqual(warns('I have no allergy to milk or nuts, but fish', plan), ['Milk', 'Fish']);
  assert.deepEqual(warns('not allergic to anything other than nuts', plan), ['Peanut Butter', 'Almonds', 'Til laddu']);
  assert.deepEqual(warns('Not allergic to milk I am allergic to fish', plan), ['Milk', 'Fish']);
  assert.deepEqual(warns('Not only allergic to milk', plan), ['Milk', 'Curd', 'Paneer', 'Til laddu']);
  assert.deepEqual(warns('No milk', plan), ['Milk', 'Curd', 'Paneer', 'Til laddu']);
  assert.deepEqual(warns('no fish please', plan), ['Fish']);
  assert.deepEqual(warns('No allergies for now - lactose intolerance', plan), ['Milk', 'Curd', 'Paneer', 'Til laddu']);
  assert.deepEqual(warns('No allergies to pollen/lactose intolerant', plan), ['Milk', 'Curd', 'Paneer', 'Til laddu']);
});

test('a plain no, as people write it', () => {
  for (const no of ['No', 'no.', 'NONE', 'None', 'nil', 'Nill', 'NA', 'N/A', 'n.a.', 'n a', '-', '--', '—', '.', '0', 'Nope', 'nothing', 'Nothing as such', 'no allergies', 'No allergy', 'No known allergies',
    'No known food allergies', 'None known', 'none that I know of', 'not that I know of', "Not that I'm aware of", 'Not aware of any', 'No, I don’t have any allergies', "I don't have any food allergies",
    'I am not allergic to anything', 'Not allergic to any food', 'No such allergies', 'nothing so far', 'Not yet', 'Not applicable', 'nahi', 'koi nahi', 'No food allergies or intolerances', 'NKDA', 'Allergies: none', 'No\nNone'])
    assert.equal(isPlainNo(no), true, no);
  for (const other of ['Milk', 'No milk', 'no dairy', 'None except peanuts', 'No allergies but dust', 'No. Lactose intolerant', "Don't know", 'not sure', 'I do not know', 'Not known', 'maybe', 'yes', 'Yes, many', '?', 'dust, penicillin',
    'Nothing major', 'not allergic to milk', 'दूध', 'Allergic', 'any', 'food', 'I have allergies', 'Not tested yet', '👍', 'everything'])
    assert.equal(isPlainNo(other), false, other);
});

test('a "no" for one thing is no "no" for the next', () => {
  for (const claim of ['No allergies, have intolerance', 'No, i have allergies', 'I have allergies, not specific', 'Allergy: no. Intolerance: have', 'No allergy. Food intolerance', 'Nothing specific, i have problem',
    'No i have intolerance', 'No allergies but have intolerance', 'no allergies / intolerance', 'No allergy - intolerance', 'None\nI am allergic', 'No. I do have allergies', 'no allergies and i have intolerance', 'No I am intolerant', 'No have intolerance', 'No allergies have intolerance',
    'Allergies yes, intolerance no', 'No date'])
    assert.equal(isPlainNo(claim), false, claim);
  for (const no of ['No allergies or intolerances', 'No allergies and intolerance', 'None. Not allergic, not intolerant', 'I have no allergies', 'No, I have no allergies', 'No, I am not allergic', 'I do not have any allergy', 'Allergies: none', 'Allergies - no',
    'Allergy: no. Intolerance: no', 'None at the moment', 'no allergies till date', 'As of now I have no allergies', 'No, none that I know of', 'No allergies, no intolerance', 'Food allergies - nil', 'koi allergy nahi hai', 'Allergies none', 'I am not aware of any allergies'])
    assert.equal(isPlainNo(no), true, no);
});

test('ordinary ways to say no: misspelt, with a smile, "no restrictions", "none found", or with the diet type beside it', () => {
  for (const no of ['No alergies', 'No allergie', 'no allergys', 'No alergic', 'Not alergic to anything', 'Noo', 'Nooo', 'None 😊', 'No 🙂', 'None 👍', 'No 🙏🏽', 'No restrictions', 'No dietary restrictions', 'No food restrictions or allergies', 'No allergies found', 'None found',
    'No, vegetarian', 'None, pure veg', 'No allergies. I am vegetarian', 'Vegetarian. No allergies', 'None (vegetarian)',
    'No allergy issues', 'No allergic problem', 'No diet restrictions', 'No allergies or food restrictions', 'No allergies & intolerances', 'No allergies no intolerance', 'No allergies 😊', 'No allergies nor any food intolerance'])
    assert.equal(isPlainNo(no), true, no);
  // A real one never slips through: each thing it mentions needs a "no" of its own, and what is unclear is left to the coach.
  for (const other of ['No alergies, have restrictions', 'No allergies, restrictions', 'No allergies, special diet', 'I have alergies', 'Alergies', 'No, found allergies', 'No found allergies', 'No allergies, found intolerance', 'No allergies found but intolerance',
    'No 🥜', 'None, 🥛', 'No 🤧', 'No 😷', '😊', '👍', 'No vegetarian', 'Non-vegetarian', 'Non veg', 'nonveg', 'No non veg', 'No, non - vegetarian', 'Not vegetarian', 'Vegetarian', 'veg only', 'No, veg only', 'No, vegan', 'No eggs, vegetarian', 'No, vegetarian, lactose intolerant',
    'No, vegetarian and no eggs', 'No restrictions except milk', 'No restrictions, dust',
    // Two things side by side: the "no" is only for the first.
    'No restrictions intolerant', 'No food restrictions food allergies', 'No allergies special diet', 'No allergies diet restrictions', 'No alergies intolerant', 'No allergies intolerant', 'No 😊 allergic to food', 'No 👍 intolerant', 'No & have allergies', 'No and have allergies', 'None + have intolerance'])
    assert.equal(isPlainNo(other), false, other);
});

test('common spellings find the foods too', () => {
  for (const answer of ['cashewnuts', 'kajoo']) all(answer, 'Almonds, Cashew Nuts, Kaju');
  for (const answer of ['panner', 'panneer', 'diary products']) all(answer, 'Milk, Curd, Paneer');
  for (const answer of ['fishes', 'see food']) all(answer, 'Salmon, Rohu curry');
  for (const answer of ['prawans', 'see food']) all(answer, 'Prawn, Shrimp');
  all('glutten', 'Roti, Wheat Bread');
  all('mungfalli', 'Peanut Butter, Groundnut chutney');
  none('mungfalli', 'Almonds, Moong Dal');
});

test('sweets and breads that don’t say what is in them', () => {
  all('milk', 'Basundi, Phirni, Semiya Payasam, Thandai, Mishti Doi, Mysore Pak');
  all('nuts', 'Basundi, Phirni, Payasam, Thandai');
  all('gluten', 'Chole Bhature, Malabar Parotta, Litti Chokha, Dal Bati, Sevai, Thalipeeth');
  none('gluten', 'Rice Sevai, Ragi Sevai');
  none('milk', 'Mysore Masala Dosa');
});

test('"gluten free" is without gluten, and "butter milk" is no butter', () => {
  none('Gluten', 'Gluten free bread, Gluten-Free Pasta, Pizza (gluten free)');
  all('Gluten', 'Bread, Sugar free biscuits, Free range egg sandwich');
  all('bread', 'Gluten free bread');                                       // the client's own word still counts
  all('Lactose', 'Gluten free pizza');
  all('butter milk', 'Buttermilk, Butter milk, Curd, Milk');
  none('butter milk', 'Peanut Butter, Butter Beans');
  all('butter, milk', 'Peanut Butter, Milk');
  assert.equal(allergyWarning(inWords('Curd'), 'Butter milk'), 'Check allergy: buttermilk');
});

test('a long answer is shortened at a word', () => {
  assert.equal(shortAnswer('  dust,\n penicillin '), 'dust, penicillin');
  const long = `${'I had a reaction to many things as a child '.repeat(5)}`;
  const short = shortAnswer(long);
  assert.ok(short.length <= 121 && short.endsWith('…') && long.startsWith(short.slice(0, -1)) && !/\s…$/.test(short), short);
  assert.equal(shortAnswer('x'.repeat(300)).length, 121);
});

test('the foods of the USDA list that don’t say what is in them', () => {
  const list = (answer: string, names: string[]) => assert.deepEqual(warns(answer, names), names, `all of these for "${answer}"`);
  list('gluten', ['Burrito, with beans, no cheese', 'Quesadilla', 'Ravioli, meat-filled, no sauce', 'Tortellini, spinach-filled, no sauce', 'Chicken patty, breaded', 'Fish, cod, baked or broiled, coated', 'Crepe, plain',
    'Wonton, dumpling or pot sticker, steamed', 'Triticale', 'Kamut, puffed', 'Farro, pearled, dry, raw', 'Brioche', 'Breadsticks, soft', 'Cobbler, apple', 'Gnocchi, potato', 'Beef with gravy', 'Shrimp teriyaki', 'Empanada', 'Corn dog', 'Baklava', 'Fish, stick']);
  list('fish', ['Halibut, frozen, wild caught', 'Swordfish, frozen, wild caught', 'Snapper, frozen, wild caught', 'Sea bass, Chilean', 'Alaska Pollock, raw', 'Mahi mahi', 'Caviar', 'Sushi roll, eel', 'Paella', 'Worcestershire sauce', 'Caesar dressing']);
  list('shellfish', ['Abalone', 'Paella', 'Mollusks, whelk, unspecified, raw', 'Mollusks, cuttlefish, mixed species, raw', 'Mollusks, conch, baked or broiled', 'Escargot']);
  list('egg', ['Eggnog', 'Cheese quiche, meatless', 'Spinach souffle', 'Meringues', 'Flan', 'Creme brulee', 'Hollandaise sauce', 'Tartar sauce', 'Dressing, Ranch', 'Popover', 'Brioche', 'Chicken patty, breaded', 'Coleslaw']);
  list('milk', ['Fajita, chicken', 'Turnover or hot pocket, beef', 'Lasagna with meat', 'Tzatziki dip', 'Quesadilla', 'Kefir', 'Eggnog', 'Flan', 'Gelato, vanilla', 'Sherbet, all flavors', 'White sauce or gravy', 'Welsh rarebit', 'Beef stroganoff', 'Potato, scalloped', 'Nachos', 'Soup, New England clam chowder', 'Spinach souffle']);
  none('gluten', 'Peanuts coated in chocolate|Chocolate coated almonds|Bread gluten free|Rice puffed|Chicken curry|Corn sweet'.split('|').join(', '));
  none('fish', 'Oyster mushroom, Chicken breast, Egg yolk');
  none('egg', 'Eggless mayonnaise, Eggplant raw, Vegan meringue, Cream Of Tartar');
});
