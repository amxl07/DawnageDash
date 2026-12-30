import type { HomeViewProps } from './HomeView';

const noop = () => {};

/** The prototype's Home (inventory §1.3), shared by the gallery and the tests. */
export const homeFixture: HomeViewProps = {
  state: { kind: 'ready' },
  dateLabel: 'Friday, 14 June',
  greeting: 'Good morning',
  firstName: 'Asha',
  dayNumber: 12,
  goal: { done: 3, planned: 4 },
  action: { label: 'Check in for today', onPress: noop },
  attention: null,
  meals: {
    line: '3 of 5 meals logged · 2 on plan',
    dots: [
      { name: 'Breakfast', standing: 'As planned', look: 'on-plan' }, { name: 'Mid-morning snack', standing: 'Different', look: 'logged' }, { name: 'Lunch', standing: 'As planned', look: 'on-plan' },
      { name: 'Evening snack', standing: 'Not logged', look: 'open' }, { name: 'Dinner', standing: 'Not logged', look: 'open' },
    ],
    next: { meal: 'Evening Snack', line: 'Yoghurt' },
    onLog: noop,
  },
  coach: { name: 'Riya', onDismiss: noop, onOpen: noop },
  session: { title: 'Day 3 — Lower', detail: '6 exercises', onStart: noop },
  week: [
    { label: 'Monday', short: 'Mon', date: 10, state: 'done' },
    { label: 'Tuesday', short: 'Tue', date: 11, state: 'done' },
    { label: 'Wednesday', short: 'Wed', date: 12, state: 'done' },
    { label: 'Thursday', short: 'Thu', date: 13, state: 'miss' },
    { label: 'Friday', short: 'Fri', date: 14, state: 'today' },
    { label: 'Saturday', short: 'Sat', date: 15, state: 'future' },
    { label: 'Sunday', short: 'Sun', date: 16, state: 'future' },
  ],
  metrics: { steps: { value: 7420, when: 'Yesterday' }, weight: { value: 72.4, bars: [72.9, 72.8, 72.8, 72.7, 72.6, 72.6, 72.4] } },
  weekly: { sessions: { done: 3, planned: 4 }, checkIns: { done: 5, elapsed: 5 } },
  assessment: { completed: 4, total: 10 },
  onProfile: noop,
  onCheckIn: noop,
  onTraining: noop,
  onNutrition: noop,
  onProgress: noop,
  onHistory: noop,
  onAssessment: noop,
};
