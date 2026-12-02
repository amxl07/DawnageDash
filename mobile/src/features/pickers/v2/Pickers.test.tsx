import { fireEvent, render, screen } from '@testing-library/react-native';

import { CountryPickerV2, filterCountries, filterZones, TimezonePickerV2 } from './Pickers';

jest.mock('@react-native-async-storage/async-storage', () => ({ __esModule: true, default: { getItem: async () => null, setItem: async () => undefined } }));
jest.mock('@/lib/timezones', () => ({ listTimezones: () => ['America/New_York', 'Asia/Kolkata', 'Europe/London'] }));
jest.mock('@/theme', () => ({ ...jest.requireActual('@/theme'), useTheme: () => ({ isDark: false }), useMotion: () => ({ reduced: true, enabled: false }) }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 47, bottom: 34, left: 0, right: 0 }) }));
jest.mock('@gorhom/bottom-sheet', () => {
  const React = jest.requireActual('react');
  const { FlatList, TextInput, View } = jest.requireActual('react-native');
  const Modal = React.forwardRef(function MockModal({ children }: any, ref: any) {
    const [open, setOpen] = React.useState(false);
    React.useImperativeHandle(ref, () => ({ present: () => setOpen(true), dismiss: () => setOpen(false) }));
    return open ? React.createElement(View, null, children) : null;
  });
  return { BottomSheetModal: Modal, BottomSheetBackdrop: View, BottomSheetScrollView: View, BottomSheetFlatList: FlatList, BottomSheetTextInput: TextInput, useBottomSheetTimingConfigs: (config: unknown) => config };
});

test('search matches country names and codes, and spaced zone names', () => {
  expect(filterCountries('indi').map((c) => c.country)).toContain('India');
  expect(filterCountries('+44').map((c) => c.country)).toContain('United Kingdom');
  expect(filterZones(['America/New_York', 'Asia/Kolkata'], 'new york')).toEqual(['America/New_York']);
  expect(filterZones(['America/New_York'], '')).toEqual(['America/New_York']);
});

test('choosing a country selects it and closes the sheet', async () => {
  const onSelect = jest.fn();
  const onClose = jest.fn();
  await render(<CountryPickerV2 visible onClose={onClose} selected="India" onSelect={onSelect} />);
  await fireEvent.changeText(screen.getByLabelText('Search country'), 'united kingdom');
  await fireEvent.press(screen.getByRole('button', { name: /^United Kingdom, \+44/ }));
  expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ country: 'United Kingdom', code: '+44' }));
  expect(onClose).toHaveBeenCalled();
});

test('the timezone picker marks the current zone and picks another', async () => {
  const onSelect = jest.fn();
  await render(<TimezonePickerV2 visible onClose={jest.fn()} selected="Asia/Kolkata" onSelect={onSelect} />);
  expect(screen.getByRole('button', { name: 'Asia/Kolkata', selected: true })).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Europe/London' }));
  expect(onSelect).toHaveBeenCalledWith('Europe/London');
});
