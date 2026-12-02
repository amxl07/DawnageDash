import { EMPTY_FORM, type FormState } from '../model';
import { CHECK_IN_NUMBERS, CHECK_IN_QUESTIONS, draftProgress, firstUnanswered, selectedChoice, visibleQuestions } from './checkin-questions';

const form = (patch: Partial<FormState>): FormState => ({ ...EMPTY_FORM, ...patch });

test('words save fixed numbers', () => {
  const numeric = CHECK_IN_QUESTIONS.filter((question) => typeof question.choices[0].value === 'number');
  expect(numeric.map((question) => question.id)).toEqual(['energyLevel', 'stressLevel', 'hungerLevel', 'workoutPerformance', 'nutritionScore']);
  for (const question of numeric) expect(question.choices.map((choice) => choice.value)).toEqual([2, 5, 7, 9]);
});

test('older values show the nearest word, ties go lower', () => {
  const energy = CHECK_IN_QUESTIONS[0];
  expect([1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((value) => selectedChoice(energy, value))).toEqual([0, 0, 0, 1, 1, 1, 2, 2, 3, 3]);
  expect(selectedChoice(energy, null)).toBe(-1);
  const digestion = CHECK_IN_QUESTIONS.find((question) => question.id === 'digestion')!;
  expect(selectedChoice(digestion, 'diarrhea')).toBe(3);
  expect(selectedChoice(digestion, 'unknown' as never)).toBe(-1);
});

test('How did it go? only after Done or Cardio', () => {
  const ids = (status: FormState['workoutStatus']) => visibleQuestions(form({ workoutStatus: status })).map((question) => question.id);
  for (const status of ['done', 'cardio_day'] as const) {
    const list = ids(status);
    expect(list[list.indexOf('workoutStatus') + 1]).toBe('workoutPerformance');
  }
  expect(ids('rest_day')).not.toContain('workoutPerformance');
  expect(ids(null)).not.toContain('workoutPerformance');
});

test('first unanswered question', () => {
  expect(firstUnanswered(EMPTY_FORM)).toBe(0);
  expect(firstUnanswered(form({ energyLevel: 7, stressLevel: 5 }))).toBe(2);
  const answered = form({ energyLevel: 7, stressLevel: 5, hungerLevel: 5, digestion: 'none', workoutStatus: 'no', nutritionScore: 9 });
  expect(firstUnanswered(answered)).toBe(6);
  expect(firstUnanswered({ ...answered, workoutStatus: 'done' })).toBe(5);
});

test('number rows cover the five daily numbers, then optional macros', () => {
  expect(CHECK_IN_NUMBERS.map((row) => [row.id, Boolean(row.macro)])).toEqual([
    ['morningWeight', false], ['sleepHours', false], ['dailySteps', false], ['waterLiters', false], ['calorieIntake', false],
    ['protein', true], ['carbs', true], ['fats', true],
  ]);
});

test('draft progress counts questions, then the daily numbers as one step', () => {
  expect(draftProgress(EMPTY_FORM)).toEqual({ answered: 0, total: 7 });
  expect(draftProgress(form({ energyLevel: 7, stressLevel: 5, workoutStatus: 'done' }))).toEqual({ answered: 3, total: 8 });
  const numbers = { morningWeight: 72, sleepHours: 7, dailySteps: 8000, waterLiters: 2, calorieIntake: 2000 };
  expect(draftProgress(form(numbers)).answered).toBe(1);
});
