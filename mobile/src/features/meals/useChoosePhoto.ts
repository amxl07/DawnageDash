import { useEffect, useRef, useState } from 'react';
import { Alert } from 'react-native';

import { dropUnsavedPhoto, type MealPlace } from './mealDraft';
import { chooseMealPhoto, type ChosenPhoto } from './mealPhoto';

/**
 * Asks whether to take a photo or to choose one, and gives what comes of it. `before` is awaited first: a phone that needs room for its
 * camera may close the app. A photo that comes when the page is gone is dropped, because nobody else knows of it.
 */
export function useChoosePhoto({ userId, date, meal }: MealPlace, { before, onChosen }: { before?: () => Promise<void>; onChosen: (photo: ChosenPhoto) => void }) {
  const [state, setState] = useState<'idle' | 'choosing' | 'failed'>('idle');
  const busy = useRef(false);
  const isHere = useRef(true);
  /** What the page does with a photo now, and not when the camera was opened. */
  const chosen = useRef(onChosen);
  useEffect(() => { chosen.current = onChosen; });
  useEffect(() => {
    isHere.current = true;
    return () => { isHere.current = false; };
  }, []);

  const choose = async (from: 'camera' | 'gallery') => {
    if (busy.current) return;
    busy.current = true;
    setState('choosing');
    try {
      await before?.();
      const photo = await chooseMealPhoto(from, userId, date, meal);
      if (photo && isHere.current) chosen.current(photo);
      else if (photo) await dropUnsavedPhoto(userId, photo);
      setState('idle');
    } catch {
      setState('failed');
    } finally {
      busy.current = false;
    }
  };
  const ask = (title: string) => {
    if (busy.current) return;
    Alert.alert(title, undefined, [
      { text: 'Take photo', onPress: () => void choose('camera') },
      { text: 'Choose from library', onPress: () => void choose('gallery') },
      { text: 'Cancel', style: 'cancel' },
    ]);
  };
  return { ask, state };
}
