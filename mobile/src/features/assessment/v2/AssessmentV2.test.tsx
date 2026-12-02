import { fireEvent, render, screen } from '@testing-library/react-native';

import { isQuestionVisible, questionnaireSections } from '@/lib/questionnaire-data';
import { AssessmentV2 } from './AssessmentV2';
import { answerLine, sectionTitle, stepAnswer } from './AssessmentViews';

let mockA: Record<string, unknown>;
jest.mock('../useAssessment', () => ({ useAssessment: () => mockA, focusAssessmentTitle: jest.fn() }));
jest.mock('@/hooks/useCoach', () => ({ useCoach: () => ({ data: { kind: 'assigned', coach: { full_name: 'Riya Shah' } } }) }));
jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('expo-router/react-navigation', () => ({ useScrollToTop: () => {} }));
jest.mock('@react-native-async-storage/async-storage', () => ({ __esModule: true, default: { getItem: async () => null, setItem: async () => undefined } }));
jest.mock('@/theme', () => ({ ...jest.requireActual('@/theme'), useTheme: () => ({ isDark: false }), useMotion: () => ({ reduced: true, enabled: false }) }));
jest.mock('@/lib/offline-state', () => ({ useAppOffline: () => false, useInlineOfflineNotice: () => false }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 47, bottom: 34, left: 0, right: 0 }) }));
jest.mock('@gorhom/bottom-sheet', () => {
  const React = jest.requireActual('react');
  const { View } = jest.requireActual('react-native');
  // Shows its content only between present() and dismiss(), as the real modal does.
  const Modal = React.forwardRef(function MockModal({ children }: any, ref: any) {
    const [open, setOpen] = React.useState(false);
    React.useImperativeHandle(ref, () => ({ present: () => setOpen(true), dismiss: () => setOpen(false) }));
    return open ? React.createElement(View, null, children) : null;
  });
  return { BottomSheetModal: Modal, BottomSheetBackdrop: View, BottomSheetScrollView: View, useBottomSheetTimingConfigs: (config: unknown) => config };
});

const first = questionnaireSections[0];
const hook = (extra: Record<string, unknown> = {}) => ({
  scrollRef: { current: null }, sectionTitleRef: { current: null }, index: 0, section: first, total: questionnaireSections.length,
  answers: {}, saved: {}, completed: [], loading: false, loadError: false, saving: false, saveError: null, errors: {},
  showSummary: false, setShowSummary: jest.fn(), overview: false, setOverview: jest.fn(), dirty: false, pendingExit: null, setPendingExit: jest.fn(),
  load: jest.fn(), save: jest.fn(), requestExit: jest.fn((exit: () => void) => exit()), showSection: jest.fn(), setAnswer: jest.fn(), discard: jest.fn(),
  ...extra,
});
beforeEach(() => { mockA = hook(); });

test('helpers: section titles, answer lines and number steps without invented defaults', () => {
  expect(sectionTitle('Section 3: Your Goals')).toBe('Your Goals');
  expect([answerLine(['A', 'B']), answerLine(' x '), answerLine(''), answerLine(7)]).toEqual(['A, B', 'x', null, '7']);
  const q = { id: 'n', text: 'Steps', type: 'number' as const, step: '500', min: 0, max: 30000 };
  expect([stepAnswer(q, '', 1), stepAnswer(q, '7000', 1), stepAnswer(q, '200', -1)]).toEqual([null, 7500, 0]);
});

test('overview: progress, completed sections, open a section', async () => {
  mockA = hook({ answers: {}, completed: [] });
  await render(<AssessmentV2 onBack={jest.fn()} />);
  expect(screen.getByText(`0 of ${questionnaireSections.length}`)).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: `Section 1, ${sectionTitle(first.title)}, not completed` }));
  expect(mockA.showSection).toHaveBeenCalledWith(0);
  expect(screen.getByText('Your answers help Riya shape a plan around your life.')).toBeTruthy();
  for (const question of first.questions.filter((q) => !q.id.startsWith('__'))) expect(screen.getAllByText(new RegExp(question.text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))).length).toBeGreaterThan(0);
  await fireEvent.press(screen.getByTestId('assessment-continue'));
  expect(mockA.save).toHaveBeenCalledWith(true);
});

test('a conditional question appears only after its parent is Yes, and required errors show', async () => {
  const sectionIndex = questionnaireSections.findIndex((entry) => entry.questions.some((q) => !isQuestionVisible(q, {})));
  const section = questionnaireSections[sectionIndex];
  const child = section.questions.find((q) => !isQuestionVisible(q, {}))!;
  const parent = section.questions.find((q) => isQuestionVisible(child, { [q.id]: 'Yes' }))!;
  const childLabel = child.text + (child.required ? ' *' : '');
  mockA = hook({ index: sectionIndex, section, errors: { [parent.id]: 'This question is required.' } });
  const view = await render(<AssessmentV2 onBack={jest.fn()} />);
  await fireEvent.press(screen.getByRole('button', { name: `Section ${sectionIndex + 1}, ${sectionTitle(section.title)}, not completed` }));
  expect(screen.getByText('This question is required.')).toBeTruthy();
  expect(screen.queryByText(childLabel)).toBeNull();
  mockA = hook({ index: sectionIndex, section, answers: { [parent.id]: 'Yes' } });
  await view.rerender(<AssessmentV2 onBack={jest.fn()} />);
  expect(screen.getByText(childLabel)).toBeTruthy();
});

test('leaving a section with unsaved answers asks: keep saves a draft, discard drops them', async () => {
  mockA = hook({ dirty: true, pendingExit: jest.fn(), requestExit: jest.fn() });
  await render(<AssessmentV2 onBack={jest.fn()} />);
  await fireEvent.press(screen.getByRole('button', { name: `Section 1, ${sectionTitle(first.title)}, not completed` }));
  await fireEvent.press(screen.getByRole('button', { name: 'Back to sections' }));
  expect(mockA.requestExit).toHaveBeenCalled();
  expect(screen.getByText('Save this section as a draft, or discard your latest changes.')).toBeTruthy();
  await fireEvent.press(screen.getByTestId('assessment-keep'));
  expect(mockA.save).toHaveBeenCalledWith(false);
  await fireEvent.press(screen.getByRole('button', { name: 'Discard changes' }));
  expect(mockA.discard).toHaveBeenCalled();
});

test('summary shows Not answered and Edit opens the section', async () => {
  mockA = hook({ showSummary: true, saved: {} });
  await render(<AssessmentV2 onBack={jest.fn()} />);
  expect(screen.getByText('Assessment summary')).toBeTruthy();
  expect(screen.getAllByText('Not answered').length).toBeGreaterThan(0);
  await fireEvent.press(screen.getByRole('button', { name: `Edit ${sectionTitle(questionnaireSections[1].title)}` }));
  expect(mockA.setShowSummary).toHaveBeenCalledWith(false);
  expect(mockA.showSection).toHaveBeenCalledWith(1);
});
