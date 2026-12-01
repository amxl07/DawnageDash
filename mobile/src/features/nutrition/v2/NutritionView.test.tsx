import { act, create, type ReactTestInstance } from 'react-test-renderer';

import type { Meal } from '@/hooks/usePlans';
import { NutritionView, type NutritionViewProps } from './NutritionView';

jest.mock('@react-native-async-storage/async-storage', () => ({ __esModule: true, default: { getItem: async () => null, setItem: async () => undefined } }));
jest.mock('@/theme', () => ({ ...jest.requireActual('@/theme'), useTheme: () => ({ isDark: false }), useMotion: () => ({ reduced: false, enabled: true }) }));

const meal = (values: Partial<Meal>): Meal => ({ meal_type: 'Breakfast', description: 'Greek yogurt bowl', calories: 480, protein: 35, carbs: 52, fats: 14, ...values });
const ready = (meals: Meal[], calories: number | null = 2100): NutritionViewProps['state'] => ({ kind: 'ready', calories, dietType: 'Vegetarian', meals });
const base: NutritionViewProps = { kicker: 'FRIDAY’S PLAN', state: ready([meal({})]), refreshError: null, supplements: { kind: 'none' }, coachNote: null };

const render = (props: Partial<NutritionViewProps>) => {
  let tree!: ReturnType<typeof create>;
  act(() => { tree = create(<NutritionView {...base} {...props} />); });
  return tree;
};
const texts = (tree: ReturnType<typeof create>) => [...new Set(tree.root.findAll((node) => typeof node.props.children === 'string').map((node) => node.props.children as string))];
const joined = (tree: ReturnType<typeof create>) => tree.root.findAll((node) => Array.isArray(node.props.children) && node.props.children.every((child: unknown) => typeof child === 'string' || typeof child === 'number')).map((node) => node.props.children.join(''));
const byLabel = (tree: ReturnType<typeof create>, label: string): ReactTestInstance[] => tree.root.findAll((node) => node.props.accessibilityLabel === label);

it('shows the daily target, diet type and macro totals from the meals', () => {
  const tree = render({ state: ready([meal({ calories: 480, protein: 35, carbs: 52, fats: 14 }), meal({ meal_type: 'Lunch', calories: 620, protein: 48, carbs: 67, fats: 17 })]) });
  expect(texts(tree)).toEqual(expect.arrayContaining(['Nutrition', 'FRIDAY’S PLAN', 'Daily target', 'Vegetarian', '2,100', 'kcal', '83 g', '119 g', '31 g', 'Protein', 'Carbs', 'Fats']));
});

it('shows a dash for a macro some meals do not list', () => {
  const tree = render({ state: ready([meal({ protein: 35 }), meal({ meal_type: 'Lunch', protein: null })]) });
  expect(byLabel(tree, 'Protein not listed').length).toBeGreaterThan(0);
  expect(joined(tree).concat(texts(tree))).not.toContain('NaN');
  expect(texts(tree)).not.toContain('35 g');
});

it('a meal without line breaks shows its whole description and no expander', () => {
  const long = 'Paneer bhurji with two multigrain rotis, cucumber raita, a bowl of sprouts salad with lemon and a glass of buttermilk';
  const tree = render({ state: ready([meal({ description: long })]) });
  const text = tree.root.findAll((node) => node.props.children === long)[0];
  expect(text.props.numberOfLines).toBeUndefined();
  expect(tree.root.findAll((node) => node.props.accessibilityState?.expanded !== undefined)).toHaveLength(0);
});

it('a meal with line breaks expands to its remaining lines', () => {
  const tree = render({ state: ready([meal({ description: 'Greek yogurt bowl\nGreek yogurt 250 g\n\nBlueberries 100 g' })]) });
  const button = tree.root.findAll((node) => node.props.accessibilityState?.expanded === false && typeof node.props.onPress === 'function')[0];
  expect(button.props.accessibilityLabel).toBe('Breakfast, 480 kcal');
  expect(texts(tree)).not.toContain('Blueberries 100 g');
  act(() => button.props.onPress());
  expect(texts(tree)).toEqual(expect.arrayContaining(['Greek yogurt 250 g', 'Blueberries 100 g']));
  expect(tree.root.findAll((node) => node.props.accessibilityState?.expanded === true && typeof node.props.onPress === 'function')).toHaveLength(1);
});

it('the daily total names missing calories and the gap to target', () => {
  const complete = render({ state: ready([meal({ calories: 2000, protein: 160 })]) });
  expect(texts(complete)).toEqual(expect.arrayContaining(['2,000 kcal · 160 g protein', '100 kcal below daily target']));
  const missing = render({ state: ready([meal({ calories: 480 }), meal({ meal_type: 'Lunch', calories: null }), meal({ meal_type: 'Snack' }), meal({ meal_type: 'Dinner' })]) });
  expect(texts(missing)).toContain('Calories missing for 1 of 4 meals');
});

it('lists supplements with timing and serving', () => {
  const tree = render({ supplements: { kind: 'ready', items: [{ id: 's1', name: 'Creatine', serving: '5 g', timing: 'With breakfast' }] } });
  expect(texts(tree)).toEqual(expect.arrayContaining(['Supplements', 'Creatine', 'With breakfast', '5 g']));
});

it('shows the coach note with the coach\'s initial', () => {
  const tree = render({ coachNote: { text: 'Keep meals simple this week.', coachName: 'Riya Shah' } });
  expect(texts(tree)).toEqual(expect.arrayContaining(['Coach notes', 'Keep meals simple this week.', 'R']));
});

it('loading, empty and error states', () => {
  const onRetry = jest.fn();
  expect(render({ state: { kind: 'loading' } }).root.findAll((node) => node.props.accessibilityElementsHidden === true).length).toBeGreaterThan(0);
  expect(texts(render({ state: { kind: 'empty' } }))).toEqual(expect.arrayContaining(['No meal plan yet', 'Your meals will appear here when assigned.']));
  const error = render({ state: { kind: 'error', title: 'Meal plan didn’t load', onRetry } });
  expect(texts(error)).toContain('Meal plan didn’t load');
  act(() => error.root.findAll((node) => node.props.accessibilityLabel === 'Try again' && typeof node.props.onPress === 'function')[0].props.onPress());
  expect(onRetry).toHaveBeenCalled();
});

it('the ring is hidden from accessibility and the hero reads as one line', () => {
  const tree = render({});
  expect(byLabel(tree, 'Daily target, 2,100 kcal, Vegetarian').length).toBeGreaterThan(0);
  expect(tree.root.findAll((node) => node.props.testID === 'calorie-ring' && node.props.accessibilityElementsHidden === true).length).toBeGreaterThan(0);
});
