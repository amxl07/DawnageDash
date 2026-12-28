import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react';
import type { View } from 'react-native';

import { useCoachProfile } from '@/hooks/useCoachProfile';
import { CoachContext, type ShownCoach } from './coachContext';
import { CoachSheet } from './CoachSheet';

/** The client's coach for every screen, and the one sheet with their profile. */
export function CoachProvider({ children }: { children: ReactNode }) {
  const { view, small } = useCoachProfile();
  const [visible, setVisible] = useState(false);
  const returnFocusRef = useRef<View | null>(null);
  const opens = view?.opens ?? false;
  // Another coach, or a profile that was emptied: it doesn't come back by itself.
  if (visible && !opens) setVisible(false);
  const open = useCallback<NonNullable<ShownCoach['open']>>((from) => { returnFocusRef.current = from?.current ?? null; setVisible(true); }, []);
  const close = useCallback(() => setVisible(false), []);
  const shown = useMemo(() => ({ view, small, open: opens ? open : null }), [view, small, opens, open]);
  return (
    <CoachContext value={shown}>
      {children}
      {view ? <CoachSheet view={view} visible={visible && opens} onClose={close} returnFocusRef={returnFocusRef} /> : null}
    </CoachContext>
  );
}
