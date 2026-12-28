import { Image } from 'expo-image';
import { useRef, useState } from 'react';
import { Modal, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon, Text } from '@/design';
import type { PhotoUrl } from '@/features/photos/signPhotos';
import { designPhoto, designRadius } from '@/theme/tokens';

export type PictureSize = { width: number; height: number };
/** Enough to read the small print of a certificate that lies across a phone held upright. */
const LARGER = 2.5;

/** One picture on black: whole at first, and larger to read what is on it. */
export function PictureViewer({ photo, size, label, onClose }: { photo: PhotoUrl; size: PictureSize; label: string; onClose: () => void }) {
  const safe = useSafeAreaInsets();
  const across = useRef<ScrollView>(null);
  const down = useRef<ScrollView>(null);
  const [larger, setLarger] = useState(false);
  const [stage, setStage] = useState<PictureSize>({ width: 0, height: 0 });
  const scale = Math.min(stage.width / size.width, stage.height / size.height) * (larger ? LARGER : 1);
  const picture = { width: size.width * scale, height: size.height * scale };
  return (
    <Modal visible animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View testID="picture-viewer" style={{ flex: 1, backgroundColor: designPhoto.viewer, paddingTop: safe.top, paddingBottom: safe.bottom }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: 12 }}>
          <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close picture"
            style={{ width: 44, height: 44, borderRadius: designRadius.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: designPhoto.control }}>
            <Icon name="close" size={20} color={designPhoto.onPhoto} />
          </Pressable>
          <Pressable onPress={() => setLarger(!larger)} accessibilityRole="button" accessibilityLabel={larger ? 'Whole picture' : 'Larger'}
            style={{ minHeight: 44, borderRadius: designRadius.pill, justifyContent: 'center', paddingHorizontal: 18, paddingVertical: 8, backgroundColor: designPhoto.control }}>
            <Text variant="button" style={{ color: designPhoto.onPhoto }}>{larger ? 'Whole picture' : 'Larger'}</Text>
          </Pressable>
        </View>
        <View testID="picture-stage" style={{ flex: 1, overflow: 'hidden' }} onLayout={({ nativeEvent: { layout } }) => setStage({ width: layout.width, height: layout.height })}>
          {stage.width && stage.height ? (
            // Larger, it begins in the middle of the picture.
            <ScrollView ref={across} horizontal onContentSizeChange={(width) => across.current?.scrollTo({ x: (width - stage.width) / 2, animated: false })}>
              <ScrollView ref={down} style={{ height: stage.height }} onContentSizeChange={(_width, height) => down.current?.scrollTo({ y: (height - stage.height) / 2, animated: false })}
                contentContainerStyle={{ minWidth: stage.width, minHeight: stage.height, alignItems: 'center', justifyContent: 'center' }}>
                <Image testID="picture-large" source={{ uri: photo.url, cacheKey: photo.cacheKey }} cachePolicy="memory" contentFit="contain" accessible accessibilityLabel={label} alt={label} style={picture} />
              </ScrollView>
            </ScrollView>
          ) : null}
        </View>
      </View>
    </Modal>
  );
}
