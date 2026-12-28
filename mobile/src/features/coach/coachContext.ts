import { createContext, use, useMemo, type RefObject } from 'react';
import type { View } from 'react-native';

import type { PhotoUrl } from '@/features/photos/signPhotos';
import type { CoachView } from '../../../../shared/coach-profile';

type Trigger = RefObject<View | null>;
export type ShownCoach = {
  /** null without a coach, and while it isn't known whether there is one. */
  view: CoachView | null;
  small: PhotoUrl | null;
  /** null when there is nothing more to see than the name. */
  open: ((from?: Trigger) => void) | null;
};

/** Sheets are drawn outside the screens, where this isn't known: `ExerciseSheet` hands it on, without `open`. */
export const CoachContext = createContext<ShownCoach>({ view: null, small: null, open: null });
export const useShownCoach = () => use(CoachContext);

/** Opens the coach's profile; null when there is nothing more to see than the name. `from` is what the reader returns to after it. */
export function useOpenCoach(from?: Trigger): (() => void) | null {
  const { open } = useShownCoach();
  return useMemo(() => open && (() => open(from)), [open, from]);
}
