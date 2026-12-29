import { Redirect, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { View } from 'react-native';

import { StateCard } from '@/design';
import { focusHeader } from '@/lib/focusHeader';
import { loadMealFile, mealFileHere } from './mealFile';
import { MealFrame, NUTRITION, useMealAddress } from './MealFrame';

const isServerThere = () => fetch(window.location.href, { method: 'HEAD', cache: 'no-store' }).then(({ ok }) => ok, () => false);

/** The page of a meal, for its route. Its file may be slow, and on a weak signal or after a new version of the app it may not come at all. */
export function MealScreen() {
  const address = useMealAddress();
  const [file, setFile] = useState(mealFileHere);
  const [isMissing, setIsMissing] = useState(false);
  useEffect(() => {
    if (!mealFileHere()) loadMealFile().then(setFile, () => setIsMissing(true));
  }, []);

  /** The client is looking at this page: they haven't left it, and no other page lies above it. */
  const isSeen = useRef(false);
  useFocusEffect(useCallback(() => {
    isSeen.current = true;
    return () => { isSeen.current = false; };
  }, []));

  const heading = useRef<View>(null);
  const tryAgain = () => {
    setIsMissing(false);
    focusHeader(heading.current);
    loadMealFile().then(setFile, async () => {
      // A server that answers and doesn't have the file has a newer version of the app, and only a page that is loaded anew knows its files.
      // It happens only while the client is looking at this page, which has no field yet. Other pages may keep what is typed nowhere else, and
      // the client may be on one by now. Meal drafts are in the browser's storage; their photos aren't, but whoever chose one has this file.
      if (await isServerThere() && isSeen.current) window.location.reload();
      else setIsMissing(true);
    });
  };

  if (!address) return <Redirect href={NUTRITION} />;
  if (file) return <file.MealScreen />;
  return (
    <MealFrame headingRef={heading} place={address}>
      {isMissing ? <StateCard kind="local" icon="food" title="This page couldn’t be loaded" actionLabel="Try again" onAction={tryAgain} /> : undefined}
    </MealFrame>
  );
}
