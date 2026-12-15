import { HIT_SLOP_MIN } from '@/theme/tokens';
import { format } from '@/lib/date-fns';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { Button, Sheet, SheetScrollView, StatusPill, Text } from '@/components/ui';
import { usePhotoSetEditor } from '@/features/photos/usePhotoSetEditor';
import type { PhotoRow } from '@/hooks/useProgressPhotos';
import { ANGLES, type AngleKey } from '@/lib/photos';
import { parseLocalDate } from '@/lib/dates';
import { spacing, useTheme } from '@/theme';
import { PhotoSlot } from './PhotoSlot';

type Props = {
  visible: boolean;
  onClose: () => void;
  date: string;
  existing: PhotoRow | null;
  /** Previous week's row, used for the ghost overlay. */
  ghost: PhotoRow | null;
};

export function PhotoCaptureSheet({ visible, onClose, date, existing, ghost }: Props) {
  const { colors } = useTheme();
  const [showGuide, setShowGuide] = useState(true);
  const editor = usePhotoSetEditor({ visible, onClose, date, existing });
  const { slots, dirty, saving, uploading, pending, saveError, failedPersistence } = editor;
  const ghostFor = (key: AngleKey): string | null => {
    if (!ghost) return null;
    const col = ANGLES.find((a) => a.key === key)!.column as keyof PhotoRow;
    return (ghost[col] as string | null) ?? null;
  };

  return (
    <Sheet role="editor"
      visible={visible}
      onClose={editor.requestClose}
      title={`Photos · ${format(parseLocalDate(date), 'd MMM yyyy')}`}
      dismissible={!dirty && !saving}
    >
      <SheetScrollView contentContainerStyle={{ padding: spacing.base, gap: spacing.base }}>
        <Text variant="bodySm" tone="muted">
          Photos upload when you tap Save photos or retry an upload, and are shared with your coaching team for progress review. Any angles are optional.
        </Text>

        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
          <Text variant="bodySm" tone="muted" style={{ flex: 1 }}>
            {ghost
              ? 'Last week’s shot is shown faintly behind — line up with it so the photos compare cleanly.'
              : 'Stand square to the camera, same spot and lighting each week.'}
          </Text>
          <Pressable
            onPress={() => setShowGuide((v) => !v)}
            accessibilityRole="switch"
            accessibilityLabel="Show alignment guide"
            accessibilityState={{ checked: showGuide }}
            hitSlop={8}
            style={({ pressed }) => ({
              minHeight: HIT_SLOP_MIN,
              justifyContent: 'center',
              borderRadius: spacing.xs,
              paddingHorizontal: spacing.xs,
              backgroundColor: pressed ? colors.pressed : 'transparent',
            })}
          >
            <Text variant="bodySm" tone="primary">
              {showGuide ? 'Hide guide' : 'Show guide'}
            </Text>
          </Pressable>
        </View>

        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md }}>
          {ANGLES.map((angle) => (
            <View key={angle.key} style={{ width: '47%' }}>
              <PhotoSlot
                angle={angle.key}
                state={slots[angle.key]}
                ghostUrl={ghostFor(angle.key)}
                showGuide={showGuide}
                onChoose={() => editor.chooseSource(angle.key)}
                onChooseFromLibrary={() => void editor.pick(angle.key, 'library')}
                onRemove={() => editor.remove(angle.key)}
                onRetry={() => void editor.retry(angle.key)}
                retryDisabled={uploading || pending}
                disabled={saving}
              />
            </View>
          ))}
        </View>

        {saveError ? (
          <Text variant="bodySm" tone="primary" accessibilityLiveRegion="polite">
            {saveError}
          </Text>
        ) : null}
      </SheetScrollView>

      <View style={{ padding: spacing.base, gap: spacing.sm }}>
        {saving ? <StatusPill status="saving" label="Saving photos…" /> : null}
        <Button
          label={uploading ? 'Uploading…' : failedPersistence ? 'Retry save' : 'Save photos'}
          onPress={failedPersistence ? editor.retryPersistence : editor.save}
          loading={uploading || pending}
          disabled={saving}
        />
      </View>
    </Sheet>
  );
}
