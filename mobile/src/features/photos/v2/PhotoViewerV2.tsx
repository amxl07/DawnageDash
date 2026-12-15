import { format } from '@/lib/date-fns';
import { useMemo, useRef, useState } from 'react';
import { Modal, PanResponder, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon, Text } from '@/design';
import { parseLocalDate } from '@/lib/dates';
import { designPhoto } from '@/theme/tokens';
import type { PhotoUrl } from '../signPhotos';
import { PhotoImage } from './PhotoImage';

export type ViewerEntry = { date: string; reference: string };
const SWIPE = 60;
export const clampSplit = (value: number) => Math.min(90, Math.max(10, Math.round(value)));

/**
 * Inventory §1.12 viewer (Phase 5b Ruling 5): the pose across dates, oldest first, and a compare split with
 * the baseline. Full-size photos mount only here (Ruling 8).
 */
export function PhotoViewerV2({ name, entries, start, baseline, urls, loading, onRetry, onClose }: {
  name: string;
  entries: ViewerEntry[];
  start: number;
  /** The pose's Week 0 photo; compare is offered for any other date. */
  baseline: ViewerEntry | null;
  urls: Record<string, PhotoUrl>;
  loading: boolean;
  onRetry: () => void;
  onClose: () => void;
}) {
  const safe = useSafeAreaInsets();
  const [index, setIndex] = useState(start);
  const [compare, setCompare] = useState(false);
  const [split, setSplit] = useState(52);
  const [width, setWidth] = useState(0);
  const entry = entries[Math.min(index, entries.length - 1)];
  const canCompare = Boolean(baseline && entry && baseline.reference !== entry.reference);
  const comparing = compare && canCompare;
  const go = (delta: number) => setIndex((current) => Math.min(entries.length - 1, Math.max(0, current + delta)));
  const live = useRef({ comparing, split, width, go });
  live.current = { comparing, split, width, go };
  const grabbed = useRef(52);
  const pan = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_event, gesture) => Math.abs(gesture.dx) > 8 && Math.abs(gesture.dx) > Math.abs(gesture.dy),
    onPanResponderGrant: () => { grabbed.current = live.current.split; },
    onPanResponderMove: (_event, gesture) => {
      const { comparing: inCompare, width: stage } = live.current;
      if (inCompare && stage) setSplit(clampSplit(grabbed.current + (gesture.dx / stage) * 100));
    },
    onPanResponderRelease: (_event, gesture) => {
      if (live.current.comparing) return;
      if (gesture.dx <= -SWIPE) live.current.go(1);
      else if (gesture.dx >= SWIPE) live.current.go(-1);
    },
  }), []);
  if (!entry) return null;
  const day = (value: string, pattern: string) => format(parseLocalDate(value), pattern);
  const image = (target: ViewerEntry) => (
    <PhotoImage tone="dark" photo={urls[target.reference]} loading={loading} onRetry={onRetry} label={`${name}, ${day(target.date, 'd MMMM yyyy')}`} />
  );
  const round = (icon: 'arrow' | 'close', label: string, onPress: () => void, disabled = false, flip = false) => (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }}
      style={{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: designPhoto.control, opacity: disabled ? 0.4 : 1, transform: flip ? [{ scaleX: -1 }] : undefined }}>
      <Icon name={icon} size={20} color={designPhoto.onPhoto} />
    </Pressable>
  );

  return (
    <Modal visible animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View style={{ flex: 1, backgroundColor: designPhoto.viewer, paddingTop: safe.top, paddingBottom: safe.bottom }} testID="photo-viewer">
        <View style={{ height: 82, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 5 }}>
          <View style={{ width: 54, alignItems: 'center' }}>{round('close', 'Close photo viewer', onClose)}</View>
          <View style={{ flex: 1, alignItems: 'center' }}>
            <Text variant="bodyStrong" accessibilityRole="header" style={{ color: designPhoto.onPhoto }}>Progress photos</Text>
            <Text style={{ color: designPhoto.caption }}>{`${name} · ${day(entry.date, 'd MMMM yyyy')}`}</Text>
          </View>
          <View style={{ width: 60, alignItems: 'center' }}>
            {canCompare ? (
              <Pressable onPress={() => setCompare((value) => !value)} accessibilityRole="button" accessibilityLabel={comparing ? 'Show single photo' : 'Compare with baseline'}
                style={{ minHeight: 44, minWidth: 44, alignItems: 'center', justifyContent: 'center' }}>
                <Text variant="bodyStrong" style={{ color: designPhoto.onPhoto }}>{comparing ? 'Single' : 'Compare'}</Text>
              </Pressable>
            ) : null}
          </View>
        </View>
        <View style={{ flex: 1, backgroundColor: designPhoto.stage, overflow: 'hidden' }} onLayout={(event) => setWidth(event.nativeEvent.layout.width)} {...pan.panHandlers}>
          {image(entry)}
          {comparing && baseline ? (
            <>
              <View pointerEvents="none" style={{ position: 'absolute', top: 0, bottom: 0, left: 0, width: `${split}%`, overflow: 'hidden', borderRightWidth: 2, borderRightColor: designPhoto.onPhoto }}>
                <View style={{ width, height: '100%' }}>{image(baseline)}</View>
              </View>
              <View accessible accessibilityRole="adjustable" accessibilityLabel="Comparison split" accessibilityValue={{ min: 10, max: 90, now: split, text: `${split}% baseline` }}
                accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
                onAccessibilityAction={(event) => setSplit((value) => clampSplit(value + (event.nativeEvent.actionName === 'increment' ? 10 : -10)))}
                style={{ position: 'absolute', top: '50%', left: `${split}%`, marginLeft: -22, marginTop: -22, width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: designPhoto.onPhoto }}>
                <Text variant="bodyStrong" style={{ color: designPhoto.viewer }}>↔</Text>
              </View>
              <Text style={[styles.tag, { left: 12 }]}>{day(baseline.date, 'd MMM')}</Text>
              <Text style={[styles.tag, { right: 12 }]}>{day(entry.date, 'd MMM')}</Text>
            </>
          ) : null}
        </View>
        <View style={{ height: 98, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 18 }}>
          {round('arrow', 'Previous date', () => go(-1), index === 0, true)}
          <Text accessibilityLiveRegion="polite" style={{ color: designPhoto.caption }}>{`${index + 1} of ${entries.length} · Swipe between dates`}</Text>
          {round('arrow', 'Next date', () => go(1), index >= entries.length - 1)}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  tag: { position: 'absolute', bottom: 12, color: designPhoto.onPhoto, backgroundColor: designPhoto.busy, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4, overflow: 'hidden' },
});
