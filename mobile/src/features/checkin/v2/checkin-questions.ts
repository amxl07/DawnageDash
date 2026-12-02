import { requiresWorkoutPerformance } from '@/lib/checkin-validation';
import { CHECK_IN_FIELDS } from '../config/fields';
import type { FormState } from '../model';

export type ChoiceQuestion = {
  id: 'energyLevel' | 'stressLevel' | 'hungerLevel' | 'digestion' | 'workoutStatus' | 'workoutPerformance' | 'nutritionScore';
  group: 'Readiness' | 'Recovery' | 'Training & nutrition';
  kicker: string;
  question: string;
  hint: string;
  choices: readonly { label: string; value: number | string }[];
  low?: string;
  high?: string;
  compact?: boolean;
};

// Decision 3: four words saved in the existing 1–10 columns.
const words = (labels: readonly [string, string, string, string]) => labels.map((label, index) => ({ label, value: [2, 5, 7, 9][index] }));

/** The prototype's questions, minus sleep quality (decision 4: hours are asked under "Your numbers"). */
export const CHECK_IN_QUESTIONS: readonly ChoiceQuestion[] = [
  { id: 'energyLevel', group: 'Readiness', kicker: 'How you feel', question: 'How is your energy?', hint: 'Go with your first instinct.', choices: words(['Low', 'Steady', 'Good', 'High']), low: 'Running low', high: 'Full of energy' },
  { id: 'stressLevel', group: 'Readiness', kicker: 'Right now', question: 'Where is your stress?', hint: 'There is no right answer here.', choices: words(['Low', 'Manageable', 'Elevated', 'High']), low: 'At ease', high: 'Under pressure' },
  { id: 'hungerLevel', group: 'Recovery', kicker: 'Today', question: 'How is your hunger?', hint: 'Think about the day as a whole.', choices: words(['Low', 'Normal', 'Hungry', 'Very hungry']), low: 'Not hungry', high: 'Very hungry' },
  { id: 'digestion', group: 'Recovery', kicker: 'Recovery', question: 'How is your digestion?', hint: 'Choose the closest match.', compact: true,
    choices: [{ label: 'Normal', value: 'none' }, { label: 'Bloated', value: 'bloated' }, { label: 'Constipated', value: 'constipated' }, { label: 'Unsettled', value: 'diarrhea' }] },
  { id: 'workoutStatus', group: 'Training & nutrition', kicker: 'Movement', question: 'Did you train today?', hint: 'Rest days are part of the plan.', compact: true,
    choices: [{ label: 'Done', value: 'done' }, { label: 'Cardio', value: 'cardio_day' }, { label: 'Rest day', value: 'rest_day' }, { label: 'Not today', value: 'no' }] },
  { id: 'workoutPerformance', group: 'Training & nutrition', kicker: 'Training', question: 'How did it go?', hint: 'Compared with what you planned.', choices: words(['Tough', 'Okay', 'Good', 'Strong']) },
  { id: 'nutritionScore', group: 'Training & nutrition', kicker: 'Nutrition', question: 'How closely did you follow your plan?', hint: 'An honest answer helps your coach.', choices: words(['Not today', 'Somewhat', 'Mostly', 'On plan']), low: 'Off plan', high: 'On plan' },
];

export function visibleQuestions(form: FormState): readonly ChoiceQuestion[] {
  return requiresWorkoutPerformance(form.workoutStatus) ? CHECK_IN_QUESTIONS : CHECK_IN_QUESTIONS.filter((question) => question.id !== 'workoutPerformance');
}

/** Index of the chosen word. Older 1–10 values show the nearest word; a tie shows the lower one. */
export function selectedChoice(question: ChoiceQuestion, value: FormState[ChoiceQuestion['id']]): number {
  if (value === null || value === undefined) return -1;
  if (typeof value === 'string') return question.choices.findIndex((choice) => choice.value === value);
  let best = -1;
  question.choices.forEach((choice, index) => {
    if (typeof choice.value !== 'number') return;
    if (best === -1 || Math.abs(choice.value - value) < Math.abs((question.choices[best].value as number) - value)) best = index;
  });
  return best;
}

/** Where a draft resumes: the first unanswered question, or the numbers step when all are answered. */
export function firstUnanswered(form: FormState): number {
  const questions = visibleQuestions(form);
  const index = questions.findIndex((question) => form[question.id] === null);
  return index === -1 ? questions.length : index;
}

export type NumberRow = {
  id: 'morningWeight' | 'sleepHours' | 'dailySteps' | 'waterLiters' | 'calorieIntake' | 'protein' | 'carbs' | 'fats';
  label: string; unit: string; step: number; decimals: number; min: number; max: number; macro?: true;
};

const bounds = (id: NumberRow['id']) => {
  const field = CHECK_IN_FIELDS.find((entry) => entry.id === id) as { min?: number; max?: number };
  return { min: field.min ?? 0, max: field.max ?? 1000 };
};

export const CHECK_IN_NUMBERS: readonly NumberRow[] = [
  { id: 'morningWeight', label: 'Weight', unit: 'kg', step: 0.1, decimals: 1, ...bounds('morningWeight') },
  { id: 'sleepHours', label: 'Sleep', unit: 'h', step: 0.5, decimals: 1, ...bounds('sleepHours') },
  { id: 'dailySteps', label: 'Steps', unit: 'steps', step: 500, decimals: 0, ...bounds('dailySteps') },
  { id: 'waterLiters', label: 'Water', unit: 'L', step: 0.1, decimals: 1, ...bounds('waterLiters') },
  { id: 'calorieIntake', label: 'Calories', unit: 'kcal', step: 50, decimals: 0, ...bounds('calorieIntake') },
  { id: 'protein', label: 'Protein', unit: 'g', step: 5, decimals: 0, macro: true, ...bounds('protein') },
  { id: 'carbs', label: 'Carbs', unit: 'g', step: 5, decimals: 0, macro: true, ...bounds('carbs') },
  { id: 'fats', label: 'Fats', unit: 'g', step: 5, decimals: 0, macro: true, ...bounds('fats') },
];

/** Decision 5: the note and the macros are optional in the new editor. */
export const V2_OPTIONAL: readonly (keyof FormState)[] = ['notes', 'protein', 'carbs', 'fats'];

/** Answered steps out of all steps: each visible question, then the five daily numbers as one step. */
export function draftProgress(form: FormState): { answered: number; total: number } {
  const questions = visibleQuestions(form);
  const numbersDone = CHECK_IN_NUMBERS.every((row) => row.macro || form[row.id] !== null);
  return { answered: questions.filter((question) => form[question.id] !== null).length + (numbersDone ? 1 : 0), total: questions.length + 1 };
}
