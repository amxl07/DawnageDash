// What a client's allergy answer means for a food (spec §10.7, T12-12). When unsure it warns: a warning never stops anyone. Pure.
import type { Food } from './types';

const singular = (w: string) => (w.length > 3 && w.endsWith('s') ? w.slice(0, -1) : w);
const wordsOf = (s: string) => s.toLowerCase().replace(/\bbutter[\s-]+milk\b/g, 'buttermilk').split(/[^a-z]+/).filter(Boolean);
/** A comma list of words and names of up to three words, each word in its singular. */
const terms = (list: string) => new Set(list.split(',').map((t) => wordsOf(t).map(singular).join(' ')));
const each = (firsts: string, last: string) => firsts.split(' ').map((f) => `${f} ${last}`).join(',');

interface Family {
  /** Its names, in an answer as in a food. An answer with one of them means the whole family: who writes "milk" is not told about curd otherwise. */
  names: Set<string>;
  /** Foods that usually have it in them without saying so. Not looked for in answers. */
  dishes?: Set<string>;
  /** A food with one of these words is a dish without it. */
  without?: Set<string>;
  /** Names that hold one of the words above and are something else. */
  except?: Set<string>;
  /** A food that is called this has none of it, whatever its other words are. */
  free?: RegExp;
  /** Words of an answer that may mean this too, and how the warning says so. */
  maybe?: { said: Set<string>; note: string };
}

const BAKED = 'cake, cupcake, cheesecake, pastry, pastries, brownie, muffin, waffle, pancake, french toast, cookie, pie, tart, strudel, tiramisu, trifle, croissant, donut, doughnut';
const MITHAI = 'gulab jamun, soan papdi, nan khatai, nankhatai, halwa, laddoo, laddu, laddo, ladoo, ladu';
const MILK_MITHAI = 'barfi, burfi, peda, kheer, kulfi, rabdi, rabri, shrikhand, rasmalai, cassata, basundi, phirni, firni, payasam, thandai';
const GRAINS = 'almond coconut corn rice besan gram chickpea ragi jowar bajra makki maize millet soy soya quinoa buckwheat singhara';

const GLUTEN_FREE = /\bgluten[\s-]*free\b/gi;

const FAMILIES: Family[] = [
  { // milk
    names: terms(`dairy, diary, lactose, casein, whey, milk, milky, milkshake, doodh, dudh, curd, dahi, yogurt, yoghurt, yogourt, paneer, panir, panner, panneer, chenna, chhena, cheese, cheddar, mozzarella, parmesan, feta, ricotta,
      butter, makhan, ghee, cream, malai, creamer, buttermilk, chaas, chhaas, chaach, lassi, khoya, khoa, mawa, kefir`),
    dishes: terms(`${BAKED}, ${MITHAI}, ${MILK_MITHAI}, mishti doi, misti doi, mysore pak, icecream, rasgulla, rusgulla, sandesh, kalakand, raita, kadhi, makhani, alfredo, queso, pizza, naan, garlic bread, salad dressing,
      chocolate, choclate, choco, caramel, cadbury, cadburry, kit kat, kitkat, amul, kwality wall, custard, pudding, mousse, frosting, biscuit, marie, parle, toffee, butterscotch, margarine, nutella, ferrero, smoothie, tea, chai, coffee, latte, cappuccino, horlicks, bournvita,
      protein powder, protein shake, protein bar, eggnog, fajita, turnover, hot pocket, lasagna, tzatziki, quesadilla, burrito, enchilada, taco, nacho, ravioli, tortellini, cannelloni, cannoli, stroganoff, quiche, souffle, rarebit, white sauce, scalloped, au gratin,
      mashed potato, potato mashed, chowder, bisque, gelato, sherbet, sundae, parfait, creamsicle, fudgesicle, banana split, flan, brulee, leche, mocha, macchiato, danish, scone, crepe, popover, brioche, ranch, caesar, reuben`),
    without: terms('vegan'),
    except: terms(`${each('coconut almond soy soya oat rice cashew hemp', 'milk')}, milk soy, milk soya, ${each('peanut almond cashew nut cocoa', 'butter')}, butter bean, butter lettuce, butter fruit, cream cracker,
      cream of tartar, coconut cream, custard apple, rice cake, ${each('green black lemon herbal', 'tea')}, tea spoon, pancake syrup, black coffee, coffee black, plant protein, pea protein`),
  },
  { // tree nuts. Coconut and nutmeg are none.
    names: terms('nut, tree nut, almond, badam, cashew, cashewnut, kaju, kajoo, walnut, akhrot, pistachio, pista, hazelnut, pecan, macadamia, chilgoza, dry fruit, dryfruit'),
    dishes: terms(`${MITHAI}, ${MILK_MITHAI}, nutella, ferrero, praline, marzipan, baklava, granola, muesli, trail mix, pesto, korma, shahi`),
    except: terms('ground nut, pea nut, fox nut, coco nut'),
  },
  { // peanuts
    names: terms('peanut, pea nut, groundnut, ground nut, moongphali, mungphali, moongfali, mungfali, moomfali, mumfali, moong phali, mung phali, moong fali, mung fali, mungfalli, moongfalli, shengdana, singdana'),
    dishes: terms('nut, chikki, satay, namkeen, chivda, chiwda, bhel, bhelpuri, murmura, trail mix, sabudana khichdi'),
    except: terms(`${each('tree cashew pine brazil macadamia hazel pecan almond fox coco', 'nut')}`),
    maybe: { said: terms('nut'), note: 'maybe peanuts' },
  },
  { // fish
    names: terms('seafood, sea food, see food, seefood, fish, fishes, machli, machhli, machali, macchi, meen, salmon, tuna, cod, sardine, mackerel, bangda, trout, anchovy, anchovies, pomfret, surmai, rohu, katla, catla, hilsa, ilish, basa, tilapia, haddock, herring, kingfish, halibut, swordfish, snapper, sea bass, pollock, mahi, eel, flounder, grouper, caviar'),
    dishes: terms('sushi, surimi, omega, paella, bouillabaisse, worcestershire, caesar, pad thai, kimchi'),
    except: terms('shell fish'),
  },
  { // shellfish
    names: terms('seafood, sea food, see food, seefood, shellfish, shell fish, prawn, prawan, shrimp, jhinga, jheenga, kolambi, crab, kekda, lobster, crayfish, mussel, oyster, clam, scallop, cockle, squid, calamari, octopus, cuttlefish, abalone, conch, whelk, escargot'),
    dishes: terms('sushi, paella, bouillabaisse, pad thai, kimchi, gumbo, jambalaya'),
    except: terms('oyster mushroom'),
  },
  { // wheat and the other cereals with gluten
    names: terms(`gluten, glutten, celiac, coeliac, wheat, gehu, gehun, atta, aata, maida, suji, sooji, rava, rawa, semolina, dalia, daliya, bulgur, barley, jau, rye, spelt, triticale, kamut, khorasan, farro, einkorn, seitan, malt, bread, roti, chapati, chapathi, chappati,
      chapatti, phulka, paratha, parantha, naan, kulcha, poori, puri, bhatura, bhature, parotta, porotta, litti, bati, baati, thalipeeth, pav, thepla, khakhra, khakra, khakhara`),
    dishes: terms(`${BAKED}, ${MITHAI}, flour, nan, bun, toast, bagel, tortilla, pita, wrap, roll, pasta, macaroni, mac, spaghetti, penne, fettuccine, lasagna, vermicelli, semiya, seviyan, sevai, noodle, noddle, maggi, maggie, yippee, ramen,
      momo, couscous, pizza, taco, burger, sandwich, sandwiches, hot dog, biscuit, marie, parle, oreo, kit kat, kitkat, cracker, rusk, khari, wafer, pretzel, samosa, kachori, jalebi, golgappa, golgappe, bhelpuri, bhakarwadi, mathri, dhokla, upma, onion ring, fish and chip, multigrain, multi grain, cereal, granola, muesli,
      cornflake, corn flake, oat, oatmeal, porridge, beer, soy sauce, soya sauce, sauce soy, horlicks, bournvita, nugget, meatloaf, chaap,
      burrito, quesadilla, enchilada, fajita, taquito, ravioli, tortellini, cannelloni, gnocchi, pierogi, dumpling, wonton, pot sticker, empanada, calzone, turnover, hot pocket, quiche, souffle, stroganoff, teriyaki, tempura, corn dog,
      breaded, battered, coated, fish stick, fish finger, stuffing, crouton, breadstick, cornbread, hush puppy, crepe, popover, scone, brioche, danish, pannetone, cobbler, fritter, beignet, churro, cannoli, baklava, eclair, cream puff,
      with gravy, gravy beef, gravy poultry, sausage gravy, white sauce, chow mein, lo mein, worcestershire`),
    except: terms(`${each(GRAINS, 'flour')}, ${each(GRAINS, 'atta')}, ${each('ragi jowar bajra makki rice', 'roti')}, makki ki roti, rice noodle, rice noddle, rice vermicelli, rice sevai, ragi sevai, rice cake, rice cracker, potato wafer, pancake syrup, ${each('chocolate caramel sugar candy yogurt', 'coated')}, coated in chocolate, coated with chocolate`),
    free: GLUTEN_FREE,
  },
  { // egg
    names: terms('egg, anda, ande, omelette, omelet, omlette, omlet, eggnog'),
    dishes: terms(`${BAKED}, mayonnaise, mayo, salad dressing, meringue, custard, mousse, eclair, ice cream, icecream, meatloaf, fettuccine, quiche, souffle, flan, brulee, gelato, hollandaise, tartar sauce, sauce tartar, ranch, caesar, coleslaw, crepe, popover, scone, brioche,
      danish, macaroon, ladyfinger, fritter, beignet, churro, breaded, battered, tempura, corn dog, matzo ball`),
    without: terms('eggless, vegan'),
    except: terms('egg plant, custard apple, rice cake, pancake syrup'),
  },
  { // soy
    names: terms('soy, soya, soybean, soyabean, tofu, edamame, tempeh, miso, nutrela'),
    dishes: terms('chaap, manchurian, chilli chicken, chilli paneer, veggie burger'),
  },
  { // sesame
    names: terms('sesame, til, tahini, gingelly'),
    dishes: terms('hummus, gajak, tilgul, burger'),
  },
];

/** Where the words name one of `wanted`, longest first and past the exceptions: [place, number of words]. */
function places(words: string[], wanted: Set<string>, except?: Set<string>): [number, number][] {
  const found: [number, number][] = [];
  for (let i = 0; i < words.length;) {
    const longest = (set?: Set<string>) => [3, 2, 1].find((n) => i + n <= words.length && set?.has(words.slice(i, i + n).join(' '))) ?? 0;
    const other = longest(except);
    const named = other > 0 ? 0 : longest(wanted);
    if (named > 0) found.push([i, named]);
    i += Math.max(1, other, named);
  }
  return found;
}

const isIn = (text: string[], { names, dishes, without, except }: Family) => places(text, names, except).length > 0
  || (!!dishes && places(text, dishes, except).length > 0 && !(without && places(text, without).length > 0));

// ---------------------------------------------------------------- the client's answer

/** "Not allergic to milk", up to where the sentence turns. Those words count as they always did, but don't bring their family. */
const DENIED = /\b(?:not|no)\s+(?:(?:known|any|really|food)\s+)?allerg(?:ic|y|ies)\s+(?:to|for|with|from)\s+(?:(?!\b(?:but|except|only|just|besides|apart|other|unless|though|although|however|while|i|am|is|are|has|have|allerg\w*|avoid|not|no)\b)[^.,;:()\n/\-–—])*/gi;

const IGNORED = new Set(['none', 'nil', 'known', 'allergic', 'allergy', 'allergies', 'and', 'any', 'not',
  'with', 'from', 'free', 'have', 'like', 'food', 'foods', 'only', 'also', 'some', 'mild', 'eat', 'eating']);
const SHORT = new Set(['egg', 'soy', 'nut', 'oat']);
const isFamilyWord = (w: string) => FAMILIES.some((f) => f.names.has(w));

interface Mention { word: string; label: string }

function readAnswer(answer: string) {
  const written = wordsOf(answer.replace(DENIED, ' , '));
  const words = written.map(singular);
  const said = ([i, n]: [number, number]) => written.slice(i, i + n).join(' ');
  const families = FAMILIES.flatMap((family) => {
    const direct = places(words, family.names, family.except);
    const maybe = direct.length === 0 && family.maybe ? places(words, family.maybe.said, family.except) : [];
    const mentions: Mention[] = [...direct.map((p) => ({ word: said(p), label: said(p) })), ...maybe.map((p) => ({ word: said(p), label: `${said(p)} (${family.maybe!.note})` }))];
    return mentions.length > 0 ? [{ family, mentions, at: (direct[0] ?? maybe[0])[0] }] : [];
  }).sort((a, b) => a.at - b.at);
  const own = wordsOf(answer).filter((w) => (w.length >= 4 || SHORT.has(w)) && !IGNORED.has(w));
  return { families, own };
}

/** Reads the answer once, and says for each food what in the answer it goes against, in the client's words. */
export function allergenCheck(answer: string | null): (food: Pick<Food, 'name' | 'aliases'>) => string[] {
  if (!answer) return () => [];
  const { families, own } = readAnswer(answer);
  return (food) => {
    const names = [food.name, ...food.aliases];
    const texts = names.map((t) => wordsOf(t).map(singular));
    const foodWords = new Set(names.flatMap((t) => wordsOf(t.replace(GLUTEN_FREE, ' ')).map(singular)));   // "gluten free" is no gluten
    const found = new Map<string, string>();
    for (const { family, mentions } of families) {
      if (family.free && names.some((t) => t.search(family.free!) >= 0)) continue;
      if (!texts.some((t) => isIn(t, family))) continue;
      const { word, label } = mentions.find((m) => foodWords.has(singular(m.word))) ?? mentions[0];
      if (!found.has(word)) found.set(word, label);
    }
    // The client's own word in the food's name always counts: "milk" and Coconut Milk. Not beside a better reason: "milk, soy" and Soya Milk.
    const related = found.size > 0;
    for (const w of own) {
      const forms = [singular(w), w.endsWith('oes') ? w.slice(0, -2) : singular(w)];
      if (forms.some((f) => foodWords.has(f)) && !(related && isFamilyWord(singular(w))) && !found.has(w)) found.set(w, w);
    }
    return Array.from(found.values());
  };
}

export const allergensIn = (food: Pick<Food, 'name' | 'aliases'>, answer: string | null): string[] => allergenCheck(answer)(food);

const NO = new Set(['no', 'non', 'none', 'nil', 'nill', 'null', 'na', 'nka', 'nkda', 'nkfa', 'not', 'nothing', 'never', 'nope', 'nah', 'dont', 'havent', 'without', 'nahi', 'nahin', 'nhi', 'nai']);
const AROUND_NO = new Set([...Array.from(NO), ...`i im am ive do have has had got my me to of the as is are there that which any anything all such so far yet till now until currently present presently at moment found
  know known aware best knowledge think believe suffer from food foods allergy allergies allergic allergen allergens intolerance intolerances intolerant kind type sort in particular specific special applicable mention
  or and nor problem problems issue issues restriction restrictions diet dietary sir maam thanks thank you hai hain koi kuch mujhe`.split(/\s+/)]);
/** "Don't know" is not a no. "Not that I know of" and "I don't know of any" are. */
const UNSURE = /\b(?:not|dont|never) (?:know|known|aware)\b(?! of)/;

/** Also as people misspell it. */
const ALLERGY = /^al{1,2}er?g(?:y|ys|i|ie|ies|is|es|ic|en|ens|ry|ries)$/;
const TOPIC = /^(?:al{1,2}er?g|intoleran|problem|issue|restriction|diet)/;
const SPEAKER = new Set(['i', 'im', 'ive', 'my']);
const CLAIM = new Set(['have', 'has', 'had', 'got', 'am', 'is', 'are', 'found']);
/** A "no" that can stand after what it is about: "Allergies: none", "koi allergy nahi hai". */
const AFTER = new Set(['no', 'none', 'nil', 'nill', 'null', 'na', 'nka', 'nothing', 'nope', 'nah', 'nahi', 'nahin', 'nhi', 'nai']);

/** What joins two things under one "no". Side by side only "allergy issues" and "diet restrictions" are one thing. */
const JOIN = new Set(['or', 'and', 'nor']);
const ISSUE = /^(?:problem|issue|restriction)/;

/** Every allergy, intolerance or problem has a "no" of its own. "No allergies, have intolerance" and "No, I have allergies" don't. */
function allDenied(parts: string[][]): boolean {
  return parts.every((part, p) => {
    let denied = false;
    let claimed = false;
    let spoken = false;   // this part has already said what it is about
    let joined = true;    // the next thing it is about belongs to the same "no"
    return part.every((w, i) => {
      if (NO.has(w)) denied = joined = true;
      else if (JOIN.has(w)) joined = true;
      else if (SPEAKER.has(w)) denied = false;
      else if (CLAIM.has(w)) {
        const before = part.slice(0, i).reverse().find((x) => !JOIN.has(x));
        if (spoken || (before && AFTER.has(before))) denied = false;   // "no allergies have intolerance", "no and have intolerance"
        claimed = claimed || !denied;
      }
      if (!TOPIC.test(w)) return true;
      if (spoken && !joined && !(ISSUE.test(w) && TOPIC.test(part[i - 1]))) denied = false;   // "no restrictions intolerant"
      spoken = true;
      joined = false;
      if (denied) return true;
      const rest = i + 1 < part.length ? part.slice(i + 1) : parts[p + 1] ?? [];
      return !claimed && AFTER.has(rest[0]) && !rest.some((r) => TOPIC.test(r));
    });
  });
}

/** Smiles, thanks and thumbs up. Any other picture may say something: a peanut, a sneeze. */
const FRIENDLY = /(?:\ud83d(?:[\ude00-\ude0e\ude42\ude43\ude45\ude4c\ude4f]|\udc4d|\udc4c)|[\u263a\u2705])(?:\ud83c[\udffb-\udfff])?\ufe0f?/g;
/** The diet type, as a sentence of its own: "No, vegetarian". The coach has it on file, and it is no allergy. */
const DIET = /(^|[.,;:/()\n])\s*(?:(?:i am|im)\s+)?(?:a\s+)?(?:pure\s+)?veg(?:et[ae]rian)?\s*(?=$|[.,;:/()\n!])/g;
const NON_VEG = /\bnon?[\s\-–—]*veg/;

/** The client says they have no allergies, and says nothing else. Anything unclear is not a plain no, so that the coach reads it. */
export function isPlainNo(answer: string): boolean {
  const text = answer.toLowerCase().replace(FRIENDLY, ' , ').replace(/[&+]/g, ' and ').replace(/[’']/g, '').replace(/\bnoo+\b/g, 'no').replace(/\bn\s*[./]?\s*a\b/g, 'na').replace(/\bdo not\b/g, 'dont').replace(/\b(?:till|until|to) date\b/g, 'till now').trim();
  if (/^[\s\-–—_./0,]+$/.test(text) && /[^\s,]/.test(text)) return true;
  const wordsIn = (t: string): string[] => t.match(/[^\s!->@[-`{-~–—…“”‘]+/g) ?? [];   // in any script, and "?" is one too
  if (NON_VEG.test(text)) return false;
  const said = text.replace(DIET, '$1');
  const words = wordsIn(said);
  if (!words.some((w) => NO.has(w)) || !words.every((w) => AROUND_NO.has(w) || ALLERGY.test(w)) || UNSURE.test(words.join(' '))) return false;
  return allDenied(said.split(/[.,;:/()\n\-–—]|\bbut\b/).map(wordsIn).filter((part) => part.length > 0));
}

const LONG = 120;
/** The answer on one line, cut at a word when it is long. */
export function shortAnswer(answer: string): string {
  const line = answer.trim().replace(/\s+/g, ' ');
  if (line.length <= LONG + 1) return line;
  const cut = line.slice(0, LONG + 1);
  return `${cut.slice(0, cut.lastIndexOf(' ') > LONG / 2 ? cut.lastIndexOf(' ') : LONG).replace(/[\s,;:.]+$/, '')}…`;
}
