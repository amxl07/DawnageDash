import { Image } from 'expo-image';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { Icon, Text, useDesignTheme } from '@/design';
import type { PhotoUrl } from '../signPhotos';

/**
 * A signed photo, cached in memory by its object path (Phase 5b Ruling 7): a re-signed URL reuses the decoded
 * image, and nothing is written to disk. Missing or failed photos say so, with Retry, never a broken image.
 */
/** Fills its parent; the parent sets the size, radius and clipping. */
export function PhotoImage({ photo, loading, onRetry, label, tone = 'light' }: {
  photo: PhotoUrl | undefined;
  loading: boolean;
  onRetry: () => void;
  label: string;
  /** `dark` inside the black viewer. */
  tone?: 'light' | 'dark';
}) {
  const { colors } = useDesignTheme();
  const [failed, setFailed] = useState<string | null>(null);
  const broken = !photo || failed === photo.url;
  if (!broken) {
    return (
      <Image source={{ uri: photo.url, cacheKey: photo.cacheKey }} cachePolicy="memory" recyclingKey={photo.cacheKey} contentFit="cover"
        accessible accessibilityRole="image" accessibilityLabel={label} onError={() => setFailed(photo.url)} style={{ width: '100%', height: '100%' }} />
    );
  }
  const ink = tone === 'dark' ? colors.canvas : colors.muted;
  return (
    <View style={[{ width: '100%', height: '100%', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: tone === 'dark' ? 'transparent' : colors.sunken }]}
      accessible={loading} accessibilityLabel={loading ? `Loading ${label}` : undefined}>
      {loading ? null : (
        <Pressable onPress={() => { setFailed(null); onRetry(); }} accessibilityRole="button" accessibilityLabel={`${label} unavailable. Retry`}
          style={{ minHeight: 44, minWidth: 44, alignItems: 'center', justifyContent: 'center', gap: 4, padding: 8 }}>
          <Icon name="camera" size={18} color={ink} />
          <Text style={{ color: ink }}>Photo unavailable</Text>
          <Text variant="bodyStrong" style={{ color: ink }}>Retry</Text>
        </Pressable>
      )}
    </View>
  );
}
