import { Image } from 'expo-image';
import { useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Avatar } from '@/design';
import type { PhotoUrl } from '@/features/photos/signPhotos';
import { designRadius } from '@/theme/tokens';
import { useOpenCoach, useShownCoach } from './coachContext';

/** Over the letter once it is loaded; one that can't be leaves the letter. Kept in memory only, like every photo. */
function Photo({ photo }: { photo: PhotoUrl }) {
  const [loaded, setLoaded] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  if (failed === photo.url) return null;
  return (
    <Image source={{ uri: photo.url, cacheKey: photo.cacheKey }} cachePolicy="memory" contentFit="cover" onLoad={() => setLoaded(photo.cacheKey)} onError={() => setFailed(photo.url)}
      style={[StyleSheet.absoluteFill, { opacity: loaded === photo.cacheKey ? 1 : 0 }]} />
  );
}

/** The coach's small photo, else their first letter as before. A button "Open {name}'s profile" when it opens something. */
export function CoachAvatar({ size, opens = false }: { size: 'small' | 'large'; opens?: boolean }) {
  const { view, small } = useShownCoach();
  const button = useRef<View>(null);
  const open = useOpenCoach(button);
  const face = (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ borderRadius: designRadius.pill, overflow: 'hidden' }}>
      <Avatar name={view?.name ?? null} size={size} />
      {small ? <Photo photo={small} /> : null}
    </View>
  );
  if (!opens || !open) return face;
  // 44 to touch for the 38 that is drawn; what stands beside it keeps its place.
  const [target, beyond] = size === 'small' ? [44, -3] : [82, 0];
  return (
    <Pressable ref={button} onPress={open} accessibilityRole="button" accessibilityLabel={`Open ${view?.name}’s profile`}
      style={({ pressed }) => ({ width: target, height: target, margin: beyond, borderRadius: designRadius.pill, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.7 : 1 })}>
      {face}
    </Pressable>
  );
}
