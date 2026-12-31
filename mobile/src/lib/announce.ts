import { AccessibilityInfo } from 'react-native';

/** Reads words out once to whoever uses a screen reader, after what is being said just now. The focus stays where it is. */
export function announce(words: string) {
  AccessibilityInfo.announceForAccessibilityWithOptions(words, { queue: true });
}
