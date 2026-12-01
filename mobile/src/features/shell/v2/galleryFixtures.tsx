import type { ReactNode } from 'react';

import { NutritionView, type NutritionViewProps } from '@/features/nutrition/v2/NutritionView';
import { YouView, type YouViewProps } from '@/features/you/v2/YouView';
import type { Meal } from '@/hooks/usePlans';

/**
 * Dev-only: the v2 screens filled with the prototype's own sample data, to compare side by side with the
 * Figma screenshots of the same name (EXPO_PUBLIC_UI_GALLERY=screens). Never shown in the app itself.
 */
export type GalleryScreen = { name: string; render: () => ReactNode };

const noop = () => undefined;
const prototypeMeals: Meal[] = [
  { meal_type: 'Breakfast', description: 'Greek yogurt bowl\nGreek yogurt · 250 g\nBlueberries · 100 g\nGranola · 45 g\nHoney · 1 tsp', calories: 480, protein: 35, carbs: 52, fats: 14 },
  { meal_type: 'Lunch', description: 'Chicken, rice and greens\nChicken breast · 160 g\nBasmati rice · 180 g cooked\nMixed greens · 2 cups\nOlive oil · 1 tsp', calories: 620, protein: 48, carbs: 67, fats: 17 },
  { meal_type: 'Snack', description: 'Protein shake and banana\nWhey protein · 1 scoop\nBanana · 1 medium\nAlmond milk · 250 ml', calories: 280, protein: 29, carbs: 34, fats: 4 },
  { meal_type: 'Dinner', description: 'Salmon with roasted potatoes\nSalmon fillet · 180 g\nRoasted potatoes · 260 g\nGreen beans · 120 g', calories: 700, protein: 48, carbs: 72, fats: 24 },
];
const nutrition: NutritionViewProps = {
  kicker: 'FRIDAY’S PLAN',
  state: { kind: 'ready', calories: 2100, dietType: 'High protein', meals: prototypeMeals },
  refreshError: null,
  supplements: { kind: 'ready', items: [
    { id: '1', name: 'Creatine', serving: '5 g', timing: 'With breakfast' },
    { id: '2', name: 'Vitamin D3', serving: '1 capsule', timing: 'With lunch' },
    { id: '3', name: 'Magnesium', serving: '300 mg', timing: 'Before bed' },
  ] },
  coachNote: { text: 'Keep meals simple this week. Aim to include a protein source each time you eat, and drink water with every meal.', coachName: 'Riya' },
};

const you: YouViewProps = {
  name: 'Asha Rao', programLabel: 'Day 12 of your program', coachAssigned: true, onOpen: noop, onPrivacyPolicy: noop,
  exporting: false, onExport: noop, deleting: false, onSignOut: noop, onDelete: noop, version: '1.4.2',
};

export const GALLERY_SCREENS: GalleryScreen[] = [
  { name: 'nutrition', render: () => <NutritionView {...nutrition} /> },
  { name: 'nutrition-loading', render: () => <NutritionView {...nutrition} state={{ kind: 'loading' }} /> },
  { name: 'nutrition-empty', render: () => <NutritionView {...nutrition} state={{ kind: 'empty' }} supplements={{ kind: 'none' }} coachNote={null} /> },
  { name: 'you', render: () => <YouView {...you} /> },
  { name: 'you-exporting', render: () => <YouView {...you} exporting /> },
  { name: 'nutrition-error', render: () => <NutritionView {...nutrition} state={{ kind: 'error', title: 'Meal plan didn’t load', onRetry: noop }} supplements={{ kind: 'none' }} coachNote={null} /> },
];
