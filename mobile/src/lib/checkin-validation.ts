import type { CheckInStep, FormState } from '@/features/checkin/model';

type Errors = Partial<Record<keyof FormState, string>>;

const WORKOUT_STATUSES = ['done', 'no', 'cardio_day', 'rest_day'] as const;
const DIGESTION_STATUSES = ['none', 'bloated', 'constipated', 'diarrhea'] as const;
const VALIDATION_STEPS: CheckInStep[] = ['readiness', 'recovery', 'adherence', 'finish'];

const isOutside = (value: number | null, min: number, max: number) =>
  value !== null && (!Number.isFinite(value) || value < min || value > max);

const isWorkoutStatus = (value: unknown): value is (typeof WORKOUT_STATUSES)[number] =>
  typeof value === 'string' && WORKOUT_STATUSES.includes(value as (typeof WORKOUT_STATUSES)[number]);

const isDigestion = (value: unknown): value is (typeof DIGESTION_STATUSES)[number] =>
  typeof value === 'string' && DIGESTION_STATUSES.includes(value as (typeof DIGESTION_STATUSES)[number]);

export const requiresWorkoutPerformance = (status: unknown) =>
  status === 'done' || status === 'cardio_day';

const addRatingError = (errors: Errors, field: keyof FormState, value: number | null) => {
  if (value === null) return;
  if (!Number.isInteger(value) || isOutside(value, 1, 10)) errors[field] = 'Choose a rating from 1 to 10.';
};

/** An optional field that is blank has no error; a filled one keeps its range check. */
function dropBlankOptional(errors: Errors, form: FormState, optional: readonly (keyof FormState)[]): Errors {
  for (const field of optional) {
    const value = form[field];
    if (value === null || (typeof value === 'string' && !value.trim())) delete errors[field];
  }
  return errors;
}

export function validateCheckInStep(step: CheckInStep, form: FormState, optional: readonly (keyof FormState)[] = []): Errors {
  const errors: Errors = {};

  if (step === 'readiness') {
    if (form.morningWeight === null) errors.morningWeight = 'Enter your morning weight.';
    if (form.energyLevel === null) errors.energyLevel = 'Choose your energy level.';
    if (form.sleepHours === null) errors.sleepHours = 'Add your sleep hours.';
    if (isOutside(form.morningWeight, 20, 400)) {
      errors.morningWeight = 'Enter a weight between 20 and 400 kg.';
    }
    addRatingError(errors, 'energyLevel', form.energyLevel);
    if (isOutside(form.sleepHours, 0, 24)) {
      errors.sleepHours = 'Enter sleep between 0 and 24 hours.';
    }
  }

  if (step === 'recovery') {
    if (form.stressLevel === null) errors.stressLevel = 'Choose your stress level.';
    if (form.hungerLevel === null) errors.hungerLevel = 'Choose your hunger level.';
    if (!isDigestion(form.digestion)) errors.digestion = 'Choose your digestion status.';
    addRatingError(errors, 'stressLevel', form.stressLevel);
    addRatingError(errors, 'hungerLevel', form.hungerLevel);
  }

  if (step === 'adherence') {
    if (!isWorkoutStatus(form.workoutStatus)) errors.workoutStatus = 'Choose today’s training status.';
    if (form.nutritionScore === null) errors.nutritionScore = 'Choose your nutrition score.';
    if (requiresWorkoutPerformance(form.workoutStatus)) {
      if (form.workoutPerformance === null) {
        errors.workoutPerformance = 'Choose your workout performance.';
      }
      addRatingError(errors, 'workoutPerformance', form.workoutPerformance);
    }
    addRatingError(errors, 'nutritionScore', form.nutritionScore);
    for (const [field, label] of [
      ['calorieIntake', 'calories'], ['waterLiters', 'water intake'], ['dailySteps', 'step count'],
      ['protein', 'protein intake'], ['carbs', 'carbohydrate intake'], ['fats', 'fat intake'],
    ] as const) {
      if (form[field] === null) errors[field] = `Enter your ${label}.`;
    }
    if (isOutside(form.dailySteps, 0, 200000)) {
      errors.dailySteps = 'Enter steps between 0 and 200,000.';
    }
    if (isOutside(form.calorieIntake, 0, 20000)) {
      errors.calorieIntake = 'Enter calories between 0 and 20,000.';
    }
    if (isOutside(form.waterLiters, 0, 20)) {
      errors.waterLiters = 'Enter water between 0 and 20 L.';
    }
    for (const [field, label] of [['protein', 'protein'], ['carbs', 'carbs'], ['fats', 'fats']] as const) {
      const value = form[field];
      if (value !== null && (!Number.isFinite(value) || value < 0)) {
        errors[field] = `Enter ${label} as zero or a positive number of grams.`;
      }
    }
  }

  if (step === 'finish' && !form.notes.trim()) {
    errors.notes = 'Add your notes.';
  }

  return dropBlankOptional(errors, form, optional);
}

/** Validates every editable step so a restored Finish draft cannot bypass it. */
export function validateCheckIn(form: FormState, optional: readonly (keyof FormState)[] = []): { step: CheckInStep | null; errors: Errors } {
  const errors: Errors = {};
  let step: CheckInStep | null = null;
  for (const candidate of VALIDATION_STEPS) {
    const stepErrors = validateCheckInStep(candidate, form, optional);
    if (step === null && Object.keys(stepErrors).length > 0) step = candidate;
    Object.assign(errors, stepErrors);
  }
  return { step, errors };
}
