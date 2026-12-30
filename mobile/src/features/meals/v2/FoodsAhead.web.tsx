import { useEffect, useState } from 'react';

import { loadMealFile, loadMealRoute, mealFileHere } from './mealFile';

/**
 * What Nutrition does ahead for the page of a meal. Its files come now, so that the page opens at once, also when the signal is gone by then or
 * a new version of the app has taken the old files off the server. Nobody sees this, so nothing is said when they don't come.
 */
export function FoodsAhead({ wanted }: { wanted: boolean }) {
  const [file, setFile] = useState(mealFileHere);
  useEffect(() => {
    loadMealFile().then(setFile, () => undefined);
    loadMealRoute().catch(() => undefined);
  }, []);
  return file ? <file.FoodsAhead wanted={wanted} /> : null;
}
