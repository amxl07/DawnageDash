import { useRef, useState, type RefObject } from 'react';
import type { View } from 'react-native';

import { DesignSheet } from '@/design';
import { useCoach } from '@/hooks/useCoach';
import type { CoachView, ShownCertificate } from '../../../../shared/coach-profile';
import { CertificateSheet } from './CertificateSheet';
import { CoachProfileView } from './CoachProfileView';
import { useCoachMedia } from './useCoachMedia';

/** The coach's profile, over the screen it was opened from: as high as what is in it. One of its certificates opens over it. */
export function CoachSheet({ view, visible, onClose, returnFocusRef }: { view: CoachView; visible: boolean; onClose: () => void; returnFocusRef: RefObject<View | null> }) {
  const { data: lookup } = useCoach();
  const coachId = lookup?.kind === 'assigned' ? lookup.coach.id : undefined;
  const [time, setTime] = useState<'not yet' | 'first' | 'again'>('not yet');
  if (visible && time === 'not yet') setTime('first');
  if (!visible && time === 'first') setTime('again');
  const [chosen, setChosen] = useState<ShownCertificate | null>(null);
  const [reading, setReading] = useState(false);
  const row = useRef<View | null>(null);
  const items = view.parts.find((part) => part.kind === 'certificates')?.items ?? [];
  // What the profile says of it now.
  const current = items.find((one) => one.id === chosen?.id && one.opens);
  if (reading && (!visible || !current)) setReading(false);
  const [top] = view.parts;
  const path = top?.kind === 'top' && top.photo ? top.photo.path : null;
  // The large photo is asked for once somebody wants to see it.
  const media = useCoachMedia(coachId, path && time !== 'not yet' ? [path] : []);
  return (
    <>
      <DesignSheet visible={visible} onClose={onClose} title="Your coach" smallTitle ground="canvas" returnFocusRef={returnFocusRef}>
        <CoachProfileView view={view} photo={path === null ? null : media[path]} arrive={time === 'first'}
          onCertificate={(certificate, from) => { row.current = from.current; setChosen(certificate); setReading(true); }} />
      </DesignSheet>
      <CertificateSheet certificate={current ?? chosen} coachId={coachId} visible={visible && reading && Boolean(current)} onClose={() => setReading(false)} returnFocusRef={row} />
    </>
  );
}
