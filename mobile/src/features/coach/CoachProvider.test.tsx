import { act, fireEvent, render, screen } from '@testing-library/react-native';

import type { CoachView } from '../../../../shared/coach-profile';
import { CoachAvatar } from './CoachAvatar';
import { FULL_VIEW, viewOf } from './coachFixture';
import { useOpenCoach } from './coachContext';
import { CoachProvider } from './CoachProvider';

let mockView: CoachView | null;
const mockSheet = jest.fn();
jest.mock('@/hooks/useCoachProfile', () => ({ useCoachProfile: () => ({ view: mockView, small: null }) }));
jest.mock('./CoachSheet', () => ({ CoachSheet: (props: unknown) => { mockSheet(props); return null; } }));
jest.mock('expo-image', () => ({ Image: 'ExpoImage' }));
jest.mock('@react-native-async-storage/async-storage', () => ({ __esModule: true, default: { getItem: async () => null, setItem: async () => undefined } }));
jest.mock('@/theme', () => ({ ...jest.requireActual('@/theme'), useTheme: () => ({ isDark: false }), useMotion: () => ({ reduced: true, enabled: false }) }));

let open: (() => void) | null;
function Reads() { open = useOpenCoach(); return <CoachAvatar size="small" opens />; }
const sheet = () => mockSheet.mock.lastCall?.[0] as { view: CoachView; visible: boolean; onClose: () => void; returnFocusRef: { current: unknown } } | undefined;
beforeEach(() => { mockSheet.mockClear(); });

test('nothing to open without a coach, or with only their name', async () => {
  mockView = null;
  const { rerender } = await render(<CoachProvider><Reads /></CoachProvider>);
  expect(open).toBeNull();
  mockView = viewOf(null);
  await rerender(<CoachProvider><Reads /></CoachProvider>);
  expect(open).toBeNull();
  expect(sheet()?.visible ?? false).toBe(false);
});

test('opens their profile, closes it, and knows where to return to', async () => {
  mockView = FULL_VIEW;
  await render(<CoachProvider><Reads /></CoachProvider>);
  expect(sheet()).toMatchObject({ view: FULL_VIEW, visible: false });
  await fireEvent.press(screen.getByRole('button'));
  expect(sheet()!.visible).toBe(true);
  expect(sheet()!.returnFocusRef.current).toBeTruthy();
  await act(async () => sheet()!.onClose());
  expect(sheet()!.visible).toBe(false);
});

test('a profile that went away meanwhile isn’t shown any more', async () => {
  mockView = FULL_VIEW;
  const { rerender } = await render(<CoachProvider><Reads /></CoachProvider>);
  await act(async () => open!());
  mockView = viewOf(null, [], 'Dev Nair');
  await rerender(<CoachProvider><Reads /></CoachProvider>);
  expect(sheet()!.visible).toBe(false);
});
