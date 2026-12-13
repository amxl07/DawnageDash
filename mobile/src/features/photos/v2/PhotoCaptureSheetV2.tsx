import { format } from '@/lib/date-fns';
import { Image } from 'expo-image';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, View } from 'react-native';

import { DesignSheet, Icon, PillButton, Text, useDesignTheme } from '@/design';
import type { PhotoRow } from '@/hooks/useProgressPhotos';
import { parseLocalDate } from '@/lib/dates';
import type { AngleKey } from '@/lib/photos';
import { designPhoto } from '@/theme/tokens';
import type { PhotoUrl } from '../signPhotos';
import { usePhotoSetEditor } from '../usePhotoSetEditor';
import { PoseSilhouette } from './PhotosView';

/** Inventory §1.12 capture sheet over `usePhotoSetEditor` (Phase 5b Rulings 3–4): one pose at a time, saved as soon as it's used. */
export function PhotoCaptureSheetV2({ target, existing, ghost, onClose }: {
  /** The set's date and the pose being added; null when closed. */
  target: { date: string; angle: AngleKey; name: string } | null;
  existing: PhotoRow | null;
  /** Last set's photo of this pose, shown faintly behind as the guide. */
  ghost: PhotoUrl | undefined;
  onClose: () => void;
}) {
  const { colors } = useDesignTheme();
  const [done, setDone] = useState<'uploaded' | 'removed' | null>(null);
  // Shown only once the save succeeds.
  const action = useRef<'uploaded' | 'removed'>('uploaded');
  const visible = target !== null;
  const date = target?.date ?? '';
  const editor = usePhotoSetEditor({ visible, onClose, date, existing, onSaved: () => setDone(action.current) });
  // The picked photo stays on screen until the save finishes (its upload clears it from the slot first).
  const lastSelected = useRef<string | null>(null);
  useEffect(() => { if (!visible) { setDone(null); lastSelected.current = null; } }, [visible]);
  if (!target) return <DesignSheet visible={false} onClose={onClose} title="">{null}</DesignSheet>;

  const slot = editor.slots[target.angle];
  if (slot.pendingUri) lastSelected.current = slot.pendingUri;
  const stage = done ? 'done' : editor.saving ? 'uploading' : slot.pendingUri ? 'preview' : 'choose';
  const selected = stage === 'preview' || stage === 'uploading' ? slot.pendingUri ?? lastSelected.current : null;
  const remove = () => Alert.alert(`Remove ${target.name.toLowerCase()} photo?`, 'It will be removed from your progress record.', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Remove', style: 'destructive', onPress: () => { action.current = 'removed'; editor.remove(target.angle); void editor.save(); } },
  ]);
  const guide = (dim: number) => ghost
    ? <Image source={{ uri: ghost.url, cacheKey: ghost.cacheKey }} cachePolicy="memory" contentFit="cover" accessible={false} style={[StyleSheet.absoluteFill, { opacity: dim }]} />
    : <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}><PoseSilhouette scale={1.45} opacity={dim} /></View>;
  const error = slot.error ?? editor.saveError;

  return (
    <DesignSheet visible onClose={editor.requestClose} dismissible={!editor.dirty && !editor.saving}
      kicker={format(parseLocalDate(target.date), 'd MMMM yyyy')} title={target.name}>
      <View style={{ height: 310, borderRadius: 24, overflow: 'hidden', backgroundColor: colors.sunken, marginBottom: 14 }}>
        {selected ? (
          <>
            <Image source={{ uri: selected }} cachePolicy="none" contentFit="cover" accessible accessibilityLabel={`Selected ${target.name.toLowerCase()} photo`} style={{ width: '100%', height: '100%' }} />
            {stage === 'preview' ? guide(0.4) : null}
          </>
        ) : stage !== 'done' ? (
          <>
            {guide(ghost ? 0.35 : 0.18)}
            <Text tone="muted" style={{ position: 'absolute', bottom: 14, alignSelf: 'center' }}>Align your full body with the guide</Text>
          </>
        ) : null}
        {stage === 'uploading' ? (
          <View accessible accessibilityRole="progressbar" accessibilityLabel={action.current === 'removed' ? 'Removing' : 'Uploading'} accessibilityState={{ busy: true }}
            style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center', gap: 10, backgroundColor: designPhoto.busy }]}>
            <ActivityIndicator color={designPhoto.onPhoto} />
            <Text variant="bodyStrong" style={{ color: designPhoto.onPhoto }}>{action.current === 'removed' ? 'Removing…' : 'Uploading…'}</Text>
          </View>
        ) : null}
        {stage === 'done' ? (
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10 }}>
            <View style={{ width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.ink }}>
              <Icon name="check" size={26} color={colors.canvas} />
            </View>
            <Text variant="bodyStrong" accessibilityLiveRegion="polite">{done === 'removed' ? 'Removed' : 'Uploaded'}</Text>
          </View>
        ) : null}
      </View>
      {error ? <Text tone="danger" accessibilityLiveRegion="polite" style={{ marginBottom: 10 }}>{error}</Text> : null}
      <View style={{ gap: 6 }}>
        {stage === 'choose' ? <>
          <PillButton label="Take photo" onPress={() => void editor.pick(target.angle, 'camera')} testID="photo-take" />
          <PillButton label="Choose from library" variant="secondary" onPress={() => void editor.pick(target.angle, 'library')} />
          {slot.url ? <Link label="Remove photo" danger onPress={remove} /> : null}
          {editor.failedPersistence ? <PillButton label="Retry save" variant="secondary" onPress={() => void editor.retryPersistence()} /> : null}
        </> : null}
        {stage === 'preview' ? <>
          {slot.error && slot.errorKind !== 'selection'
            ? <PillButton label="Try again" onPress={() => { action.current = 'uploaded'; void editor.retry(target.angle); }} testID="photo-use" />
            : editor.failedPersistence
              ? <PillButton label="Retry save" onPress={() => void editor.retryPersistence()} testID="photo-use" />
              : <PillButton label="Use this photo" onPress={() => { action.current = 'uploaded'; void editor.save(); }} testID="photo-use" />}
          <Link label="Retake" danger onPress={() => editor.clearPending(target.angle)} />
        </> : null}
        {stage === 'uploading' ? <PillButton label={action.current === 'removed' ? 'Removing' : 'Uploading'} variant="secondary" disabled onPress={() => undefined} /> : null}
        {stage === 'done' ? <PillButton label="Done" onPress={editor.requestClose} testID="photo-done" /> : null}
      </View>
    </DesignSheet>
  );
}

function Link({ label, onPress, danger = false }: { label: string; onPress: () => void; danger?: boolean }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={{ minHeight: 44, alignItems: 'center', justifyContent: 'center' }}>
      <Text variant="bodyStrong" tone={danger ? 'danger' : 'brandInk'}>{label}</Text>
    </Pressable>
  );
}
