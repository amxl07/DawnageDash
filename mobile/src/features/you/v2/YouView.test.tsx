import { act, create } from 'react-test-renderer';

import { YouView, type YouViewProps } from './YouView';

jest.mock('@react-native-async-storage/async-storage', () => ({ __esModule: true, default: { getItem: async () => null, setItem: async () => undefined } }));
jest.mock('@/theme', () => ({ ...jest.requireActual('@/theme'), useTheme: () => ({ isDark: false }), useMotion: () => ({ reduced: true, enabled: false }) }));

const base: YouViewProps = {
  name: 'Asha Rao', programLabel: 'Day 12 of your program', coachAssigned: true, onOpen: jest.fn(), onPrivacyPolicy: jest.fn(),
  exporting: false, onExport: jest.fn(), deleting: false, onSignOut: jest.fn(), onDelete: jest.fn(), version: '1.4.2',
};
const render = (props: Partial<YouViewProps> = {}) => {
  let tree!: ReturnType<typeof create>;
  act(() => { tree = create(<YouView {...base} {...props} />); });
  return tree;
};
const texts = (tree: ReturnType<typeof create>) => [...new Set(tree.root.findAll((node) => typeof node.props.children === 'string').map((node) => node.props.children as string))];
const button = (tree: ReturnType<typeof create>, label: string) => tree.root.findAll((node) => node.props.accessibilityLabel === label && typeof node.props.onPress === 'function')[0];

it('shows the profile hero with the program day and coach pill', () => {
  const tree = render();
  expect(texts(tree)).toEqual(expect.arrayContaining(['A', 'Asha Rao', 'Day 12 of your program', 'Coach assigned']));
  const unassigned = render({ coachAssigned: false, programLabel: null, name: null });
  expect(texts(unassigned)).toContain('Your account');
  expect(texts(unassigned)).not.toContain('Coach assigned');
});

it('rows open their screens', () => {
  const onOpen = jest.fn();
  const tree = render({ onOpen });
  const rows: [string, string][] = [['Weekly feedback, Reflect on your week', 'weekly-feedback'], ['Measurements, Body measurements and trends', 'measurements'], ['Progress photos, Front, side and back', 'media'], ['Profile, Personal details', 'profile'], ['Settings, Reminders and theme', 'settings']];
  for (const [label, route] of rows) {
    act(() => button(tree, label).props.onPress());
    expect(onOpen).toHaveBeenLastCalledWith(route);
  }
});

it('keeps Privacy policy and Delete account', () => {
  const onPrivacyPolicy = jest.fn();
  const onDelete = jest.fn();
  const tree = render({ onPrivacyPolicy, onDelete });
  act(() => button(tree, 'Privacy policy').props.onPress());
  act(() => button(tree, 'Delete account').props.onPress());
  expect(onPrivacyPolicy).toHaveBeenCalled();
  expect(onDelete).toHaveBeenCalled();
  expect(button(render({ onPrivacyPolicy: null }), 'Privacy policy')).toBeUndefined();
  expect(texts(render({ deleting: true }))).toContain('Deleting account…');
});

it('Export my data shows progress and cannot be pressed twice', () => {
  const onExport = jest.fn();
  const idle = render({ onExport });
  act(() => button(idle, 'Export my data, Download a copy of your records').props.onPress());
  expect(onExport).toHaveBeenCalledTimes(1);
  const busy = render({ exporting: true, onExport });
  const row = button(busy, 'Export my data, Preparing your file…');
  expect(row.props.accessibilityState).toEqual({ disabled: true, busy: true });
  expect(row.props.disabled).toBe(true);
});

it('shows the version', () => {
  expect(texts(render())).toContain('Dawnage · Version 1.4.2');
});
