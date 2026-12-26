import { render } from '@testing-library/react-native';

import OnboardingRoute from '../../../app/(app)/onboarding';

jest.mock('@/design/variant', () => ({ useDesign: () => 'v1' }));
jest.mock('@/features/onboarding/v2/SetupV2', () => ({ SetupV2: () => null }));
jest.mock('@/features/onboarding/useSetupController', () => ({
  useSetupController: () => ({
    stage: 2, values: { primaryGoal: 'fat_loss', timezone: 'Asia/Kolkata', startPreference: null }, isSaving: false, error: null, loading: false, loadError: false,
    retry: jest.fn(), setGoal: jest.fn(), setTimezone: jest.fn(), setStartPreference: jest.fn(), back: jest.fn(), editGoal: jest.fn(), continue: jest.fn(),
  }),
}));
jest.mock('expo-router', () => ({ useRouter: () => ({ replace: jest.fn() }) }));
jest.mock('@/lib/haptics', () => ({ notificationAsync: jest.fn(), NotificationFeedbackType: { Success: 'success' } }));
jest.mock('@/components/brand', () => ({ Logo: () => null }));
jest.mock('@/components/icons/lucide', () => Object.fromEntries(['ArrowUpRight', 'CalendarCheck', 'Check', 'Dumbbell', 'Flame', 'Trophy'].map((name) => [name, () => null])));
jest.mock('@/components/onboarding/TimezonePicker', () => ({ TimezonePicker: () => null }));
jest.mock('@/components/ui/MotionReveal', () => ({ MotionReveal: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('@/features/program/CheckInGuideSheet', () => ({ CheckInGuideSheet: () => null }));
jest.mock('@/features/program/DawnArtwork', () => ({ DawnArtwork: () => null }));
jest.mock('@/components/ui', () => {
  const { ScrollView, Text, View } = jest.requireActual('react-native');
  return { Button: () => null, Card: View, ProgressBar: () => null, Screen: ScrollView, SkeletonCard: () => null, StickyActionBar: () => null, Text };
});
jest.mock('@/theme', () => ({ ...jest.requireActual('@/theme/tokens'), useTheme: () => ({ colors: jest.requireActual('@/theme/colors').dark }) }));

it('says on the last page what starts the program: the first check-in, or the first workout with a coach', async () => {
  const view = await render(<OnboardingRoute />);
  expect(view.getByText('Your program starts with your first check-in, or with your first workout once you have a coach.')).toBeTruthy();
  expect(view.getByText('Explore your Home and learn how check-ins work. Your program starts with your first check-in, or your first workout with your coach.')).toBeTruthy();
  expect(view.getByText('Your first submission starts Day 1 on the check-in date, even before your coach connects. Drafts do not start your program.')).toBeTruthy();
});
