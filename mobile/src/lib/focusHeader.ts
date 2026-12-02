import { AccessibilityInfo, findNodeHandle, Platform, type View } from 'react-native';

type FocusTarget = View & { focus?: () => void };

/** Moves screen-reader focus to a step's heading after the content swaps in place (no navigation). */
export function focusHeader(target: View | null) {
  const node = target as FocusTarget | null;
  if (!node) return;
  if (Platform.OS === 'web') {
    if (typeof node.focus === 'function') node.focus();
    return;
  }
  try {
    const handle = findNodeHandle(node);
    if (handle !== null) AccessibilityInfo.setAccessibilityFocus(handle);
  } catch {
    // The step may be replaced before focus is applied.
  }
}
