import { Alert } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';

import { ThemeProvider } from '@/theme';
import { escapeButton, installWebAlert, WebDialogHost } from './WebDialog.web';

jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: { getItem: async () => null, setItem: async () => undefined, removeItem: async () => undefined },
}));

let tree: ReactTestRenderer;
const original = Alert.alert;
beforeEach(() => {
  installWebAlert();
  act(() => { tree = create(<ThemeProvider><WebDialogHost /></ThemeProvider>); });
});
afterEach(() => {
  // The queue is module state: answer whatever a test left open.
  while (open()) act(() => button(0).props.onPress());
  act(() => tree.unmount());
  Alert.alert = original;
});

const texts = () => tree.root.findAll((node) => typeof node.props.children === 'string').map((node) => node.props.children as string);
const button = (index: number) => tree.root.find((node) => node.props.testID === `web-dialog-button-${index}` && typeof node.props.onPress === 'function');
const open = () => tree.root.findAll((node) => node.props.testID === 'web-dialog').length > 0;

test('Alert.alert shows the title, message and one button per entry, with Cancel last', () => {
  act(() => Alert.alert('Sign out?', 'Your unsent drafts stay on this phone for this account.', [
    { text: 'Cancel', style: 'cancel' }, { text: 'Sign out', style: 'destructive' },
  ]));
  expect(texts()).toEqual(expect.arrayContaining(['Sign out?', 'Your unsent drafts stay on this phone for this account.']));
  expect(button(0).findAll((n) => n.props.children === 'Sign out').length).toBeGreaterThan(0);
  expect(button(1).findAll((n) => n.props.children === 'Cancel').length).toBeGreaterThan(0);
});

test('a button closes the dialog, then runs its handler (which may open the next one)', () => {
  const onPress = jest.fn(() => Alert.alert('Account not deleted'));
  act(() => Alert.alert('Delete your account?', undefined, [{ text: 'Cancel', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress }]));
  act(() => button(0).props.onPress());
  expect(onPress).toHaveBeenCalledTimes(1);
  expect(texts()).toContain('Account not deleted');
  expect(texts()).not.toContain('Delete your account?');
  act(() => button(0).props.onPress());
  expect(open()).toBe(false);
});

test('Escape presses Cancel and never a destructive button', () => {
  const cancel = jest.fn();
  const destroy = jest.fn();
  act(() => Alert.alert('Delete?', undefined, [{ text: 'Delete', style: 'destructive', onPress: destroy }, { text: 'Cancel', style: 'cancel', onPress: cancel }]));
  const modal = tree.root.find((node) => typeof node.props.onRequestClose === 'function');
  act(() => modal.props.onRequestClose());
  expect(cancel).toHaveBeenCalledTimes(1);
  expect(destroy).not.toHaveBeenCalled();
  expect(open()).toBe(false);
});

test('no buttons means a single OK; a dialog with choices and no cancel cannot be escaped', () => {
  act(() => Alert.alert('Saving photos', 'Please wait for saving to finish.'));
  expect(texts()).toContain('OK');
  expect(escapeButton([{ text: 'Take photo' }, { text: 'Choose' }])).toBeUndefined();
  expect(escapeButton([{ text: 'OK' }])).toEqual({ text: 'OK' });
});

test('a second alert waits until the first is answered', () => {
  act(() => { Alert.alert('First'); Alert.alert('Second'); });
  expect(texts()).toContain('First');
  expect(texts()).not.toContain('Second');
  act(() => button(0).props.onPress());
  expect(texts()).toContain('Second');
  act(() => button(0).props.onPress());
});
