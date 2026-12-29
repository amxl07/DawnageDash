import { Image } from 'expo-image';
import { useState } from 'react';
import { View } from 'react-native';

import { Icon, useDesignTheme } from '@/design';
import { designRadius } from '@/theme/tokens';
import type { MealPhoto } from '../useMealPhotos';

/** What can be drawn of a photo. An address that turned out to be no picture isn't tried again until `again`. */
export function useDrawnPhoto(photo: MealPhoto) {
  const [broken, setBroken] = useState<string | null>(null);
  const url = photo.kind === 'there' && photo.url !== broken ? photo.url : undefined;
  return { url, isMissing: photo.kind === 'unavailable' || (photo.kind === 'there' && !url), onError: () => setBroken(url ?? null), again: () => setBroken(null) };
}

/** The photo of a meal on its own page. A camera stands for one that can't be shown now; nothing is there for one that was deleted. */
export function MealPicture({ photo, drawn, path, about }: { photo: MealPhoto; drawn: ReturnType<typeof useDrawnPhoto>; path: string; about: string }) {
  const { colors } = useDesignTheme();
  if (photo.kind === 'none' || photo.kind === 'deleted') return null;
  const { url, isMissing, onError } = drawn;
  return (
    <View style={{ height: 180, borderRadius: designRadius.list, overflow: 'hidden', backgroundColor: colors.sunken, alignItems: 'center', justifyContent: 'center', marginBottom: 12 }}>
      {url ? <Image testID="meal-picture" source={{ uri: url, cacheKey: photo.waits ? url : path }} cachePolicy="memory" contentFit="cover" alt={`Photo of ${about}`} accessibilityLabel={`Photo of ${about}`} onError={onError} style={{ width: '100%', height: '100%' }} /> : null}
      {isMissing ? <Icon name="camera" size={26} color={colors.muted} /> : null}
    </View>
  );
}
