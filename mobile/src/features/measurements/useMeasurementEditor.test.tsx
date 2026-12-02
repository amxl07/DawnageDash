import { act, renderHook } from '@testing-library/react-native';

import type { BodyMeasurement } from '@/types/db';
import { useMeasurementEditor } from './useMeasurementEditor';

const mockMutateAsync = jest.fn();
jest.mock('@/hooks/useMeasurements', () => ({ useMeasurementMutation: () => ({ mutateAsync: mockMutateAsync, isPending: false }) }));
jest.mock('expo-haptics', () => ({ notificationAsync: jest.fn(), NotificationFeedbackType: { Success: 'success', Error: 'error' } }));
jest.mock('@/lib/dates', () => ({ localDateString: () => '2026-12-02' }));

const entry = (id: string, waist: number): BodyMeasurement => ({ id, user_id: 'u', date: '2026-11-25', chest: 92, waist, hips: 99, thighs: 57, arms: 30, created_at: '' } as unknown as BodyMeasurement);
const input = (previous: BodyMeasurement | null, extra: Partial<Parameters<typeof useMeasurementEditor>[0]> = {}) =>
  ({ visible: true, editing: null, previous, onSaved: jest.fn(), onClose: jest.fn(), ...extra });

beforeEach(() => mockMutateAsync.mockReset());

test('a refetch while open keeps the opened values', async () => {
  const view = await renderHook((props: ReturnType<typeof input>) => useMeasurementEditor(props), { initialProps: input(entry('a', 80)) });
  expect(view.result.current.draft.waist).toBe('80');
  await act(() => view.result.current.setField('waist', '79.5'));
  await view.rerender(input(entry('b', 70)));
  expect(view.result.current.draft.waist).toBe('79.5');
  expect(view.result.current.hintFor('waist')).toBe('last: 80 cm');
});

test('an edit during the save is reported, not lost', async () => {
  let finish: () => void = () => undefined;
  mockMutateAsync.mockImplementation(() => new Promise<void>((done) => { finish = done; }));
  const props = input(entry('a', 80));
  const view = await renderHook(() => useMeasurementEditor(props));
  let saving: Promise<void> | undefined;
  await act(async () => { saving = view.result.current.save(); });
  await act(() => view.result.current.setField('waist', '79'));
  await act(async () => { finish(); await saving; });
  expect(view.result.current.saveError).toBe('Earlier values saved. Your latest changes still need saving.');
  expect(props.onClose).not.toHaveBeenCalled();
});

test('the payoff names the waist change and the sheet closes', async () => {
  mockMutateAsync.mockResolvedValue(undefined);
  const props = input(entry('a', 80));
  const view = await renderHook(() => useMeasurementEditor(props));
  await act(() => view.result.current.setField('waist', '78.4'));
  await act(async () => { await view.result.current.save(); });
  expect(mockMutateAsync).toHaveBeenCalledWith(expect.objectContaining({ date: '2026-12-02', waist: 78.4, chest: 92 }));
  expect(props.onSaved).toHaveBeenCalledWith('Waist −1.6 cm since last time');
  expect(props.onClose).toHaveBeenCalled();
});

test('an out-of-range value is an error and nothing is saved', async () => {
  const view = await renderHook(() => useMeasurementEditor(input(null)));
  await act(() => view.result.current.setField('waist', '300'));
  await act(async () => { await view.result.current.save(); });
  expect(view.result.current.errors.waist).toBe('That looks off — expected 20–250 cm.');
  expect(mockMutateAsync).not.toHaveBeenCalled();
});
