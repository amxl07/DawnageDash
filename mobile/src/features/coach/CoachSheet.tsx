import { useState, type RefObject } from 'react';
import type { View } from 'react-native';

import { DesignSheet } from '@/design';
import { useCoach } from '@/hooks/useCoach';
import type { CoachView } from '../../../../shared/coach-profile';
import { CoachProfileView } from './CoachProfileView';
import { useCoachMedia } from './useCoachMedia';

/** The coach's profile, over the screen it was opened from: as high as what is in it. */
export function CoachSheet({ view, visible, onClose, returnFocusRef }: { view: CoachView; visible: boolean; onClose: () => void; returnFocusRef: RefObject<View | null> }) {
  const { data: lookup } = useCoach();
  const [time, setTime] = useState<'not yet' | 'first' | 'again'>('not yet');
  if (visible && time === 'not yet') setTime('first');
  if (!visible && time === 'first') setTime('again');
  const [top] = view.parts;
  const path = top?.kind === 'top' && top.photo ? top.photo.path : null;
  // The large photo is asked for once somebody wants to see it.
  const media = useCoachMedia(lookup?.kind === 'assigned' ? lookup.coach.id : undefined, path && time !== 'not yet' ? [path] : []);
  return (
    <DesignSheet visible={visible} onClose={onClose} title="Your coach" smallTitle ground="canvas" returnFocusRef={returnFocusRef}>
      <CoachProfileView view={view} photo={path === null ? null : media[path]} arrive={time === 'first'} onCertificate={() => undefined} />
    </DesignSheet>
  );
}
