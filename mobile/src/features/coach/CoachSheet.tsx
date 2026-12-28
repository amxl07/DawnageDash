import type { RefObject } from 'react';
import type { View } from 'react-native';

import { DesignSheet, Text } from '@/design';
import type { CoachView } from '../../../../shared/coach-profile';

/** The coach's profile, over the screen it was opened from. */
export function CoachSheet({ view, visible, onClose }: { view: CoachView; visible: boolean; onClose: () => void; returnFocusRef: RefObject<View | null> }) {
  return <DesignSheet visible={visible} onClose={onClose} title="Your coach"><Text variant="title">{view.name}</Text></DesignSheet>;
}
