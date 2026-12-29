import { View } from 'react-native';

import { PillButton } from '@/design';
import { EMPTY_FORM } from '@/features/checkin/model';
import { CHECK_IN_NUMBERS, CHECK_IN_QUESTIONS } from '@/features/checkin/v2/checkin-questions';
import { CheckInReview } from '@/features/checkin/v2/CheckInReview';
import { CheckInHubView, RecordedSummary } from '@/features/checkin/v2/CheckInHubView';
import { NumberStepper } from '@/design/NumberStepper';
import { NumbersCard } from '@/features/checkin/v2/NumbersCard';
import { QuestionCard } from '@/features/checkin/v2/QuestionCard';
import { hubFixture } from '@/features/checkin/v2/checkinFixtures';
import { HomeView } from '@/features/home/v2/HomeView';
import { homeFixture } from '@/features/home/v2/homeFixture';
import type { ReactNode } from 'react';

import { NutritionView, type NutritionViewProps } from '@/features/nutrition/v2/NutritionView';
import { format, subDays } from '@/lib/date-fns';

import { logSummary } from '@/features/training/history-model';
import { ExerciseSheet } from '@/features/training/v2/ExerciseSheet';
import { HistoryPreview } from '@/features/training/v2/HistoryList';
import { WorkoutSummaryView } from '@/features/training/v2/WorkoutSummaryView';
import { PlanView, type PlanDayItem, type PlanViewProps } from '@/features/training/v2/PlanView';
import { TrainingDayFooter, TrainingDayView, type TrainingDayViewProps } from '@/features/training/v2/TrainingDayView';
import { LoggerReview, LoggerSaved, LoggerSummary } from '@/features/workout/v2/LoggerFinish';
import { dockFixture, loggerFixture } from '@/features/workout/v2/loggerFixtures';
import { LoggerDock, LoggerView } from '@/features/workout/v2/LoggerView';
import { SET_FIELD_ROWS } from '@/features/workout/v2/SetEditorSheet';
import { MeasurementsView, type MeasurementsViewProps } from '@/features/measurements/v2/MeasurementsView';
import { PhotosView, POSES, type PhotosViewProps } from '@/features/photos/v2/PhotosView';
import { SettingsView } from '@/features/settings/v2/SettingsView';
import { ProfileView } from '@/features/profile/v2/ProfileView';
import { AuthField, AuthFrame, AuthLink, ResetSentPanel, VerifyPanel } from '@/features/auth/v2/AuthViews';
import { GoalOptions, SetupHeader, SetupRhythm, StartChoices } from '@/features/onboarding/v2/SetupViews';
import { AssessmentOverview, AssessmentSection, AssessmentSummary, sectionTitle } from '@/features/assessment/v2/AssessmentViews';
import { questionnaireSections } from '@/lib/questionnaire-data';
import { WEEKLY_STEPS } from '@/components/weekly/steps';
import { WeeklyLanding, WeeklyReview, WeeklySent, WeeklyStep } from '@/features/weekly/v2/WeeklyViews';
import { YouView, type YouViewProps } from '@/features/you/v2/YouView';
import type { Meal, PlanExercise } from '@/hooks/usePlans';

/**
 * Dev-only: the v2 screens filled with the prototype's own sample data, to compare side by side with the
 * Figma screenshots of the same name (EXPO_PUBLIC_UI_GALLERY=screens). Never shown in the app itself.
 */
export type GalleryScreen = { name: string; render: () => ReactNode };

const noop = () => undefined;
const reviewForm = { ...EMPTY_FORM, energyLevel: 7, stressLevel: 2, hungerLevel: 5, digestion: 'none' as const, workoutStatus: 'done' as const, workoutPerformance: 9, nutritionScore: 7,
  morningWeight: 72.6, sleepHours: 7.5, dailySteps: 8500, waterLiters: 2.4, calorieIntake: 2100 };
const prototypeMeals: Meal[] = [
  { meal_type: 'Breakfast', description: 'Greek yogurt bowl\nGreek yogurt · 250 g\nBlueberries · 100 g\nGranola · 45 g\nHoney · 1 tsp', calories: 480, protein: 35, carbs: 52, fats: 14, items: null },
  { meal_type: 'Lunch', description: 'Chicken, rice and greens\nChicken breast · 160 g\nBasmati rice · 180 g cooked\nMixed greens · 2 cups\nOlive oil · 1 tsp', calories: 620, protein: 48, carbs: 67, fats: 17, items: null },
  { meal_type: 'Snack', description: 'Protein shake and banana\nWhey protein · 1 scoop\nBanana · 1 medium\nAlmond milk · 250 ml', calories: 280, protein: 29, carbs: 34, fats: 4, items: null },
  { meal_type: 'Dinner', description: 'Salmon with roasted potatoes\nSalmon fillet · 180 g\nRoasted potatoes · 260 g\nGreen beans · 120 g', calories: 700, protein: 48, carbs: 72, fats: 24, items: null },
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
  coachNote: 'Keep meals simple this week. Aim to include a protein source each time you eat, and drink water with every meal.',
};

const you: YouViewProps = {
  name: 'Asha Rao', programLabel: 'Day 12 of your program', coachAssigned: true, onOpen: noop, onPrivacyPolicy: noop,
  exporting: false, onExport: noop, deleting: false, onSignOut: noop, onDelete: noop, version: '1.4.2',
};

const planDay = (number: number, title: string, meta: string, state: PlanDayItem['state']): PlanDayItem => ({ key: `d${number}`, number, title, meta, state, onOpen: noop, onStart: noop });
const plan: PlanViewProps = {
  state: { kind: 'ready' }, refreshErrors: [], changedNote: null, templateNote: false, resume: null,
  days: [planDay(1, 'Day 1 — Upper', '6 exercises', 'done'), planDay(2, 'Day 2 — Lower', '5 exercises', 'done'), planDay(3, 'Day 3 — Full body', '6 exercises', 'next'), planDay(4, 'Day 4 — Conditioning', '5 exercises', 'later')],
  notes: { training: null, cardio: null, steps: null },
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
const reviewRows = [{ name: 'Back squat', done: 5, total: 5 }, { name: 'Romanian deadlift', done: 3, total: 3 }, { name: 'Walking lunge', done: 1, total: 3 }];
const summary = { firstName: 'Asha', elapsed: '48:12', sets: 17, volume: 4860, best: { name: 'Romanian deadlift', detail: '55 kg × 10', gain: '2.5 kg above your last session.' },
  incompleteSets: 2, excludedSets: 0, effort: 7, sending: false, error: null, onEffort: noop, onSave: noop, onSkip: noop, onBack: noop };
const weekly = [74.1, 73.8, 73.6, 73.4, 73.0, 72.7, 72.4].map((value, index) => ({ key: `w${index}`, label: ['3 May', '10', '17', '24', '31', '7 Jun', 'Today'][index], value }));
const measurements: MeasurementsViewProps = {
  state: { kind: 'ready' }, refreshError: null, payoff: null, range: 'weekly', points: weekly, change: -1.7, selected: null,
  latest: [
    { key: 'chest', label: 'Chest', value: '92.1', change: { text: '+0.2', down: false } }, { key: 'waist', label: 'Waist', value: '78.4', change: { text: '−0.1', down: true } },
    { key: 'hips', label: 'Hips', value: '99.3', change: { text: '−0.3', down: true } }, { key: 'thighs', label: 'Thighs', value: '57.6', change: { text: '−0.5', down: true } },
    { key: 'arms', label: 'Arms', value: '30.8', change: { text: '−0.4', down: true } },
  ],
  history: [{ id: '1', title: '14 June 2025', detail: '5 measurements', onPress: noop }, { id: '2', title: '7 June 2025', detail: '5 measurements', onPress: noop }, { id: '3', title: '31 May 2025', detail: '4 measurements', onPress: noop }],
  onRange: noop, onSelect: noop, onAdd: noop, onBack: noop,
};
const photos: PhotosViewProps = {
  state: { kind: 'ready' }, refreshError: null, coachName: 'Riya', dateLabel: '14 June 2025', shortDate: '14 Jun', isCurrent: true,
  slots: POSES.map((pose) => ({ ...pose, photo: undefined, filled: false })), photosLoading: false,
  onRetryPhotos: noop, onSlot: noop, onReplace: noop, onHistory: noop, onThisWeek: noop, onBack: noop,
};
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
  { name: 'checkin-question', render: () => <QuestionCard question={CHECK_IN_QUESTIONS[0]} value={7} onChoose={noop} confirming={false} /> },
  { name: 'checkin-numbers', render: () => <NumbersCard form={{ ...EMPTY_FORM, morningWeight: 72.6, sleepHours: 7.5 }} last={{ morningWeight: 72.8, sleepHours: 7, dailySteps: 8500, waterLiters: 2.4, calorieIntake: 2100 }} showMacros={false} onShowMacros={noop} onOpen={noop} onSameAsLast={noop} onContinue={noop} /> },
  { name: 'checkin-number-sheet', render: () => <NumberStepper row={CHECK_IN_NUMBERS[0]} value={null} last={72.8} onUse={noop} /> },
  { name: 'checkin-review', render: () => <CheckInReview form={reviewForm} onJump={noop} onNote={noop} /> },
  { name: 'checkin-done', render: () => <RecordedSummary title="Day 12 recorded" message="A clear picture of today, saved." dayNumber={12} week={hubFixture.week} blocked={null} celebrate><PillButton label="Back to Home" onPress={noop} /></RecordedSummary> },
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
  { name: 'logger-active', render: () => <LoggerView {...loggerFixture} /> },
  { name: 'logger-rest', render: () => <><LoggerView {...loggerFixture} /><LoggerDock {...dockFixture} /></> },
  { name: 'logger-ready', render: () => <LoggerDock {...dockFixture} effort={null} rest={{ clock: '0:00', paused: false, ready: true, nextSet: 'set 3' }} /> },
  { name: 'logger-undo', render: () => <LoggerDock {...dockFixture} effort={null} rest={null} undo /> },
  { name: 'logger-editor', render: () => <NumberStepper row={SET_FIELD_ROWS.weight} value={62.5} last={60} onUse={noop} /> },
  { name: 'logger-review', render: () => <LoggerReview exercises={reviewRows} onJump={noop} onBack={noop} onContinue={noop} /> },
  { name: 'logger-summary', render: () => <LoggerSummary {...summary} /> },
  { name: 'logger-saved-offline', render: () => <LoggerSaved status="queued" dayLabel="Day 3 — Lower" summary="17 sets · 4,860 kg volume" time="48:12" error={null} onDone={noop} onRetry={noop} onEdit={noop} /> },
  { name: 'weekly', render: () => <WeeklyLanding coachName="Maya" reportLabel="30 Nov–6 Dec 2026" history="ready" weeks={[{ id: '1', label: '23 Nov–29 Nov 2026', detail: 'Shared with Maya' }, { id: '2', label: '16 Nov–22 Nov 2026', detail: 'Shared with Maya' }]} onStart={noop} onOpenWeek={noop} onRetryHistory={noop} onBack={noop} /> },
  { name: 'weekly-step', render: () => <WeeklyStep step={1} total={5} title={WEEKLY_STEPS[1].title} fields={WEEKLY_STEPS[1].fields} form={{ nutrition_adherence: 'Mostly', enjoying_meals: 'Yes' }} errors={{}} hint={() => undefined} onChange={noop} onClose={noop} backToReview={null} /> },
  { name: 'weekly-scale', render: () => <WeeklyStep step={3} total={5} title={WEEKLY_STEPS[3].title} fields={WEEKLY_STEPS[3].fields} form={{ stress_level: '4', water_intake: '2.5' }} errors={{ water_intake: 'Enter water between 0 and 20 litres.' }} hint={(field) => field.prefill ? 'Average from 5 check-ins: 2.5' : undefined} onChange={noop} onClose={noop} backToReview={noop} /> },
  { name: 'weekly-review', render: () => <WeeklyReview sections={[{ step: 0, title: 'Weekly Overview', rows: [{ question: 'How are you feeling overall this week?', answer: 'Strong. Sleep was better.' }, { question: 'What were your wins this week?', answer: null }] }]} sending={false} error={null} onEdit={noop} onSend={noop} onBack={noop} /> },
  { name: 'weekly-sent', render: () => <WeeklySent coachName="Maya" weekLabel="30 Nov–6 Dec 2026" onDone={noop} onMeasurements={noop} onPhotos={noop} /> },
  { name: 'assessment', render: () => <AssessmentOverview done={4} onOpen={noop} onSummary={noop} onBack={noop} sections={questionnaireSections.map((section, index) => ({ id: section.id, title: sectionTitle(section.title), complete: index < 4 }))} /> },
  { name: 'assessment-section', render: () => <AssessmentSection index={2} total={10} title={sectionTitle(questionnaireSections[2].title)} coachName="Riya" questions={questionnaireSections[2].questions.slice(0, 4)} answers={{}} errors={{}} saveError={null} onChange={noop} onBack={noop} /> },
  { name: 'assessment-summary', render: () => <AssessmentSummary onEdit={noop} onBack={noop} sections={questionnaireSections.slice(0, 3).map((section) => ({ title: sectionTitle(section.title), rows: section.questions.slice(0, 3).map((question, index) => ({ question: question.text, answer: index ? null : 'Asha Rao' })) }))} /> },
  { name: 'auth-signin', render: () => <AuthFrame copy="signIn"><View style={{ marginTop: 28 }}><AuthField label="Email" value="" placeholder="name@example.com" /><AuthField label="Password" value="" placeholder="Enter your password" reveal={{ shown: false, onToggle: noop }} /><PillButton label="Sign in" onPress={noop} /><AuthLink lead="New to Dawnage?" action="Create an account" onPress={noop} /></View></AuthFrame> },
  { name: 'auth-create', render: () => <AuthFrame copy="signUp"><View style={{ marginTop: 28 }}><AuthField label="Full name" value="Asha Rao" /><AuthField label="Email" value="asha.rao@example.com" /><AuthField label="Password" value="secret1" hint="At least 6 characters" reveal={{ shown: false, onToggle: noop }} /><AuthField label="Confirm password" value="secret2" error="Passwords do not match." reveal={{ shown: false, onToggle: noop }} /><PillButton label="Create my account" onPress={noop} /></View></AuthFrame> },
  { name: 'auth-verify', render: () => <AuthFrame copy="verify"><VerifyPanel email="asha.rao@example.com" secondsRemaining={42} resendLoading={false} resendMessage={null} busy={false} onResend={noop} onDifferentEmail={noop} onBack={noop} /></AuthFrame> },
  { name: 'auth-forgot-sent', render: () => <AuthFrame copy="forgotSent"><ResetSentPanel email="asha.rao@example.com" onBack={noop} /></AuthFrame> },
  { name: 'setup-1', render: () => <View><SetupHeader stage={0} /><GoalOptions value="fat_loss" disabled={false} onChange={noop} /></View> },
  { name: 'setup-2', render: () => <View><SetupHeader stage={1} /><SetupRhythm onGuide={noop} /></View> },
  { name: 'setup-3', render: () => <View><SetupHeader stage={2} /><StartChoices value="start_now" timezone="Asia/Kolkata" disabled={false} onChange={noop} onTimezone={noop} /></View> },
  { name: 'profile', render: () => <ProfileView disabled={false} notice={null} assessmentProgress="4 of 10 sections completed" program={{ start: '2 Nov 2026', end: '2 Feb 2027' }}
    onAssessment={noop} onSignOut={noop} onBack={noop}
    basics={[{ key: 'name', label: 'Full name', value: 'Asha Rao', onPress: noop }, { key: 'email', label: 'Email', value: 'asha.rao@example.com', hint: 'Can’t be changed here' }, { key: 'phone', label: 'Phone', value: '+91 98765 43210', onPress: noop }, { key: 'country', label: 'Country', value: 'India', onPress: noop }, { key: 'timezone', label: 'Timezone', value: 'Asia/Kolkata', onPress: noop }]}
    assessment={[{ key: 'goal', label: 'Goal', value: 'Fat loss', onPress: noop }, { key: 'days', label: 'Workout days per week', value: '4 days', onPress: noop }, { key: 'injuries', label: 'Injuries', value: 'Previous right knee pain', onPress: noop }, { key: 'medical', label: 'Medical conditions', value: 'None', onPress: noop }, { key: 'allergies', label: 'Food allergies', value: '', onPress: noop }]} /> },
  { name: 'settings', render: () => <SettingsView disabled={false} appearance="system" version="1.4.0" onToggle={noop} onChangeTime={noop} onChangeDay={noop} onAppearance={noop} onBack={noop}
    notices={[{ text: 'Times follow your device timezone.', tone: 'muted' }]}
    reminders={[{ key: 'daily', name: 'Daily check-in', when: '8:00 pm', status: 'Scheduled on this device', on: true }, { key: 'weekly', name: 'Weekly check-in', when: 'Off', status: 'Not scheduled', on: false }]} /> },
  { name: 'photos-empty', render: () => <PhotosView {...photos} /> },
  { name: 'photos-unavailable', render: () => <PhotosView {...photos} isCurrent={false} slots={POSES.map((pose, index) => ({ ...pose, photo: undefined, filled: index < 2 }))} /> },
  { name: 'measurements', render: () => <MeasurementsView {...measurements} /> },
  { name: 'measurements-monthly', render: () => <MeasurementsView {...measurements} range="monthly" points={[76.2, 75.7, 75.0, 74.3, 73.7, 73.0, 72.4].map((value, index) => ({ key: `m${index}`, label: ['Dec', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun'][index], value }))} change={-3.8} /> },
  { name: 'measurements-empty', render: () => <MeasurementsView {...measurements} points={[]} change={null} latest={null} history={[]} /> },
  { name: 'nutrition', render: () => <NutritionView {...nutrition} /> },
  { name: 'nutrition-loading', render: () => <NutritionView {...nutrition} state={{ kind: 'loading' }} /> },
  { name: 'nutrition-empty', render: () => <NutritionView {...nutrition} state={{ kind: 'empty' }} supplements={{ kind: 'none' }} coachNote={null} /> },
  { name: 'you', render: () => <YouView {...you} /> },
  { name: 'you-exporting', render: () => <YouView {...you} exporting /> },
  { name: 'nutrition-error', render: () => <NutritionView {...nutrition} state={{ kind: 'error', title: 'Meal plan didn’t load', onRetry: noop }} supplements={{ kind: 'none' }} coachNote={null} /> },
];
