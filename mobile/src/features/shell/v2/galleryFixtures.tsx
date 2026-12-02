import { CheckInHubView } from '@/features/checkin/v2/CheckInHubView';
import { hubFixture } from '@/features/checkin/v2/checkinFixtures';
import { HomeView } from '@/features/home/v2/HomeView';
import { homeFixture } from '@/features/home/v2/homeFixture';
import type { ReactNode } from 'react';

import { NutritionView, type NutritionViewProps } from '@/features/nutrition/v2/NutritionView';
import { format, subDays } from 'date-fns';

import { logSummary } from '@/features/training/history-model';
import { ExerciseSheet } from '@/features/training/v2/ExerciseSheet';
import { HistoryPreview } from '@/features/training/v2/HistoryList';
import { WorkoutSummaryView } from '@/features/training/v2/WorkoutSummaryView';
import { PlanView, type PlanDayItem, type PlanViewProps } from '@/features/training/v2/PlanView';
import { TrainingDayFooter, TrainingDayView, type TrainingDayViewProps } from '@/features/training/v2/TrainingDayView';
import { YouView, type YouViewProps } from '@/features/you/v2/YouView';
import type { Meal, PlanExercise } from '@/hooks/usePlans';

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

const planDay = (number: number, title: string, meta: string, state: PlanDayItem['state']): PlanDayItem => ({ key: `d${number}`, number, title, meta, state, onOpen: noop, onStart: noop });
const plan: PlanViewProps = {
  state: { kind: 'ready' }, refreshErrors: [], changedNote: null, templateNote: false, resume: null,
  days: [planDay(1, 'Day 1 — Upper', '6 exercises', 'done'), planDay(2, 'Day 2 — Lower', '5 exercises', 'done'), planDay(3, 'Day 3 — Full body', '6 exercises', 'next'), planDay(4, 'Day 4 — Conditioning', '5 exercises', 'later')],
  notes: { training: null, cardio: null, steps: null, coachName: 'Riya' },
};
const loggerExercises: PlanExercise[] = [
  { name: 'Back squat', sets: 4, reps: '8', warmupSets: 1, restSeconds: 90, notes: 'Brace before every rep. Move smoothly and stop if your position changes.', videoLink: 'https://example.com/technique', substitutions: [] },
  { name: 'Romanian deadlift', sets: 3, reps: '10', warmupSets: 0, restSeconds: 90, substitutions: [] },
  { name: 'Walking lunge', sets: 3, reps: '12', warmupSets: 0, restSeconds: 60, substitutions: [] },
  { name: 'Leg curl', sets: 3, reps: '12', warmupSets: 0, restSeconds: 60, substitutions: [] },
  { name: 'Wall sit', sets: 3, reps: '', duration: '45 sec', warmupSets: 0, restSeconds: 45, substitutions: [] },
];
const day: TrainingDayViewProps = {
  day: { title: 'Day 3 — Full body', notes: 'Keep every rep controlled today. Leave two good reps in reserve and focus on strong positions.', exercises: loggerExercises, state: 'next' },
  coachName: 'Riya', onBack: noop, onShowExercise: noop,
};

const sampleLog = (sets: number, weight: number, reps: number) => JSON.stringify({ version: 2, planDayNumber: 2, exercises: [
  { name: 'Back squat', tracking: 'weight-reps', sets: Array.from({ length: sets }, (_, i) => ({ setNumber: i + 1, weight: String(weight), reps: String(reps), rpe: '', completed: true })) },
] });
const daysAgo = (days: number) => format(subDays(new Date(), days), 'yyyy-MM-dd');
const historyLogs = [
  { id: 'h1', date: daysAgo(0), title: 'Day 2 — Lower', content: sampleLog(18, 54, 5) },
  { id: 'h2', date: daysAgo(4), title: 'Day 1 — Upper', content: sampleLog(20, 41, 5) },
  { id: 'h3', date: daysAgo(10), title: 'Full body', content: sampleLog(16, 47, 5) },
];

export const GALLERY_SCREENS: GalleryScreen[] = [
  { name: 'checkin-hub-start', render: () => <CheckInHubView {...hubFixture} /> },
  { name: 'checkin-resume', render: () => <CheckInHubView {...hubFixture} state={{ kind: 'resume', answered: 3, total: 8 }} /> },
  { name: 'checkin-recorded', render: () => <CheckInHubView {...hubFixture} state={{ kind: 'recorded', dayNumber: 12, pending: null }} /> },
  { name: 'checkin-recorded-offline', render: () => <CheckInHubView {...hubFixture} state={{ kind: 'recorded', dayNumber: 12, pending: 'queued' }} /> },
  { name: 'home', render: () => <HomeView {...homeFixture} /> },
  { name: 'home-attention', render: () => <HomeView {...homeFixture} coach={null} attention={{ title: 'A saved record needs attention', message: 'Your values are kept on this phone. Open it to review and retry.', onOpen: noop }} /> },
  { name: 'home-no-plan', render: () => <HomeView {...homeFixture} goal={null} session={null} coach={null} weekly={{ sessions: null, checkIns: { done: 1, elapsed: 5 } }} metrics={{ steps: null, weight: null }} /> },
  { name: 'home-loading', render: () => <HomeView {...homeFixture} state={{ kind: 'loading' }} /> },
  { name: 'home-error', render: () => <HomeView {...homeFixture} state={{ kind: 'error', onRetry: noop }} /> },
  { name: 'training-history', render: () => <HistoryPreview logs={historyLogs} /> },
  { name: 'training-workout-summary', render: () => <WorkoutSummaryView state={{ kind: 'ready', title: 'Day 2 — Lower', date: daysAgo(0), summary: logSummary(JSON.stringify({ version: 2, planDayNumber: 2, exercises: ['Back squat', 'Romanian deadlift', 'Walking lunge', 'Leg curl', 'Wall sit'].map((name, n) => ({ name, tracking: 'weight-reps', sets: Array.from({ length: n ? 3 : 4 }, (_, i) => ({ setNumber: i + 1, weight: '60', reps: '8', rpe: '', completed: true })) })) })) }} onBack={noop} onEdit={noop} /> },
  { name: 'training-plan', render: () => <PlanView {...plan} /> },
  { name: 'training-resume-banner', render: () => <PlanView {...plan} resume={{ title: 'Day 3 — Full body', onPress: noop }} days={plan.days.map((item) => item.number === 3 ? { ...item, state: 'active' } : item)} /> },
  { name: 'training-day-detail', render: () => <><TrainingDayView {...day} /><TrainingDayFooter state="next" onStart={noop} /></> },
  { name: 'training-exercise-sheet', render: () => <ExerciseSheet exercise={loggerExercises[0]} coachName="Riya" onClose={noop} /> },
  { name: 'training-loading', render: () => <PlanView {...plan} state={{ kind: 'loading' }} /> },
  { name: 'training-empty', render: () => <PlanView {...plan} state={{ kind: 'empty' }} /> },
  { name: 'training-error', render: () => <PlanView {...plan} state={{ kind: 'error', title: 'Your plan couldn’t load.', message: 'Your daily record is still available.', onRetry: noop }} /> },
  { name: 'nutrition', render: () => <NutritionView {...nutrition} /> },
  { name: 'nutrition-loading', render: () => <NutritionView {...nutrition} state={{ kind: 'loading' }} /> },
  { name: 'nutrition-empty', render: () => <NutritionView {...nutrition} state={{ kind: 'empty' }} supplements={{ kind: 'none' }} coachNote={null} /> },
  { name: 'you', render: () => <YouView {...you} /> },
  { name: 'you-exporting', render: () => <YouView {...you} exporting /> },
  { name: 'nutrition-error', render: () => <NutritionView {...nutrition} state={{ kind: 'error', title: 'Meal plan didn’t load', onRetry: noop }} supplements={{ kind: 'none' }} coachNote={null} /> },
];
