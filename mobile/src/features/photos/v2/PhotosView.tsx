import { LinearGradient } from 'expo-linear-gradient';
import { Pressable, View } from 'react-native';

import { DesignSheet, Icon, Skeleton, StateCard, SubpageHeading, Surface, Text, useDesignTheme } from '@/design';
import type { AngleKey } from '@/lib/photos';
import { designPhoto } from '@/theme/tokens';
import type { PhotoUrl } from '../signPhotos';
import { PhotoImage } from './PhotoImage';

/** Grid order and names from the design (inventory §1.12). */
export const POSES: { angle: AngleKey; name: string }[] = [
  { angle: 'front', name: 'Front' }, { angle: 'side_left', name: 'Side left' }, { angle: 'side_right', name: 'Side right' }, { angle: 'back', name: 'Back' },
];

/** The design's pose guide: head, torso and two legs. */
export function PoseSilhouette({ scale = 1, opacity = 0.18, color }: { scale?: number; opacity?: number; color?: string }) {
  const { colors } = useDesignTheme();
  const ink = color ?? colors.ink;
  return (
    <View pointerEvents="none" accessible={false} style={{ width: 52, height: 140, alignItems: 'center', opacity, transform: [{ scale }] }}>
      <View style={{ width: 28, height: 28, borderRadius: 14, borderWidth: 2, borderColor: ink }} />
      <View style={{ width: 42, height: 68, marginTop: 4, borderTopLeftRadius: 19, borderTopRightRadius: 19, borderBottomLeftRadius: 12, borderBottomRightRadius: 12, backgroundColor: ink }} />
      <View style={{ flexDirection: 'row', gap: 4, marginTop: -2 }}>
        <View style={{ width: 13, height: 58, borderRadius: 7, backgroundColor: ink, transform: [{ rotate: '3deg' }] }} />
        <View style={{ width: 13, height: 58, borderRadius: 7, backgroundColor: ink, transform: [{ rotate: '-3deg' }] }} />
      </View>
    </View>
  );
}

export type PhotoSlotView = { angle: AngleKey; name: string; photo: PhotoUrl | undefined; filled: boolean };
export type PhotosViewProps = {
  state: { kind: 'loading' } | { kind: 'error'; onRetry: () => void } | { kind: 'ready' };
  refreshError: (() => void) | null;
  coachName: string | null;
  dateLabel: string;
  shortDate: string;
  /** False when an older set is shown from the history. */
  isCurrent: boolean;
  slots: PhotoSlotView[];
  photosLoading: boolean;
  onRetryPhotos: () => void;
  onSlot: (angle: AngleKey) => void;
  onReplace: (angle: AngleKey) => void;
  onHistory: (() => void) | null;
  onThisWeek: () => void;
  onBack: () => void;
};

function Slot({ slot, shortDate, loading, onRetry, onPress, onReplace }: { slot: PhotoSlotView; shortDate: string; loading: boolean; onRetry: () => void; onPress: () => void; onReplace: () => void }) {
  const { colors, shadow } = useDesignTheme();
  if (!slot.filled) {
    return (
      <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${slot.name}: add photo`} testID={`photo-slot-${slot.angle}`}
        style={({ pressed }) => ({ height: 222, borderRadius: 24, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.raised, boxShadow: shadow.raised, alignItems: 'center', justifyContent: 'flex-end', paddingBottom: 22, overflow: 'hidden', opacity: pressed ? 0.8 : 1 })}>
        <View style={{ position: 'absolute', top: 31 }}><PoseSilhouette /></View>
        <View style={{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.raised, boxShadow: shadow.raised, marginBottom: 10 }}>
          <Icon name="camera" size={19} />
        </View>
        <Text variant="bodyStrong">{slot.name}</Text>
        <Text tone="muted">Add photo</Text>
      </Pressable>
    );
  }
  return (
    <View style={{ height: 222, borderRadius: 24, overflow: 'hidden', backgroundColor: colors.raised, boxShadow: shadow.raised }}>
      <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${slot.name}, ${shortDate}. Open full screen`} testID={`photo-slot-${slot.angle}`} style={{ flex: 1 }}>
        <PhotoImage photo={slot.photo} loading={loading} onRetry={onRetry} label={`${slot.name}, ${shortDate}`} />
        <LinearGradient colors={['transparent', designPhoto.shade]} pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingTop: 34, paddingHorizontal: 14, paddingBottom: 13 }}>
          <Text variant="bodyStrong" style={{ color: designPhoto.onPhoto }}>{slot.name} <Text style={{ color: designPhoto.onPhoto }}>{shortDate}</Text></Text>
        </LinearGradient>
      </Pressable>
      <Pressable onPress={onReplace} accessibilityRole="button" accessibilityLabel={`Replace ${slot.name} photo`} hitSlop={4}
        style={{ position: 'absolute', top: 6, right: 6, minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}>
        <View style={{ borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5, backgroundColor: designPhoto.busy }}>
          <Text variant="bodyStrong" style={{ color: designPhoto.onPhoto }}>Replace</Text>
        </View>
      </Pressable>
    </View>
  );
}

/** Inventory §1.12 grid page (Phase 5b Rulings 1–3). Props only. */
export function PhotosView(props: PhotosViewProps) {
  const heading = <SubpageHeading kicker="PROGRESS" title="Progress photos" onBack={props.onBack} />;
  if (props.state.kind === 'loading') {
    return (
      <View testID="progress-skeleton" accessible accessibilityRole="progressbar" accessibilityLabel="Loading progress photos" accessibilityState={{ busy: true }}>
        {heading}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 11 }}>
          {POSES.map((pose) => <View key={pose.angle} style={{ flexBasis: '47%', flexGrow: 1 }}><Skeleton height={222} radius="list" /></View>)}
        </View>
      </View>
    );
  }
  if (props.state.kind === 'error') return <>{heading}<StateCard icon="camera" title="Progress photos didn’t load" actionLabel="Try again" onAction={props.state.onRetry} /></>;
  return (
    <View>
      {heading}
      <Text tone="muted" style={{ marginTop: -8, marginHorizontal: 2, marginBottom: 14 }}>
        {`Private to you${props.coachName ? ` and ${props.coachName}` : ''}. Use the guides for consistent photos.`}
      </Text>
      {props.refreshError ? <StateCard icon="camera" title="Photo history couldn’t refresh" message="Your saved photo sets are still shown below. Retry when you’re connected." actionLabel="Try again" onAction={props.refreshError} /> : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 8, marginHorizontal: 2 }}>
        <Text variant="bodyStrong" style={{ flex: 1 }}>{props.dateLabel}</Text>
        {!props.isCurrent ? (
          <Pressable onPress={props.onThisWeek} accessibilityRole="button" style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 8 }}>
            <Text variant="bodyStrong" tone="brandInk">Back to this week</Text>
          </Pressable>
        ) : null}
        {props.onHistory ? (
          <Pressable onPress={props.onHistory} accessibilityRole="button" testID="photo-history" style={{ minHeight: 44, justifyContent: 'center', paddingLeft: 8 }}>
            <Text variant="bodyStrong" tone="brandInk">View history</Text>
          </Pressable>
        ) : null}
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 11 }}>
        {props.slots.map((slot) => (
          <View key={slot.angle} style={{ flexBasis: '47%', flexGrow: 1 }}>
            <Slot slot={slot} shortDate={props.shortDate} loading={props.photosLoading} onRetry={props.onRetryPhotos}
              onPress={() => props.onSlot(slot.angle)} onReplace={() => props.onReplace(slot.angle)} />
          </View>
        ))}
      </View>
      <Surface variant="raised" style={{ padding: 15, marginTop: 14, flexDirection: 'row', gap: 12 }}>
        <PhotoTipIcon />
        <View style={{ flex: 1 }}>
          <Text variant="bodyStrong">For a clearer comparison</Text>
          <Text tone="muted">Use the same lighting, distance and relaxed pose each time.</Text>
        </View>
      </Surface>
    </View>
  );
}

function PhotoTipIcon() {
  const { colors } = useDesignTheme();
  return <Icon name="sun" size={19} color={colors.brandInk} />;
}

export type PhotoHistorySet = { date: string; week: string; baseline: boolean; dateLabel: string; thumbs: { name: string; photo: PhotoUrl | undefined; filled: boolean }[] };

/** "View history": every set, newest first; choosing one shows it in the grid. */
export function PhotoHistorySheet({ visible, sets, loading, onRetry, onSelect, onClose }: {
  visible: boolean; sets: PhotoHistorySet[]; loading: boolean; onRetry: () => void; onSelect: (date: string) => void; onClose: () => void;
}) {
  const { colors } = useDesignTheme();
  return (
    <DesignSheet visible={visible} onClose={onClose} kicker="Progress photos" title="Photo history">
      {sets.map((set, index) => (
        <Pressable key={set.date} onPress={() => onSelect(set.date)} accessibilityRole="button"
          accessibilityLabel={`${set.week}${set.baseline ? ', baseline' : ''}, ${set.dateLabel}, ${set.thumbs.filter((thumb) => thumb.filled).length} of 4 photos`}
          style={({ pressed }) => ({ paddingVertical: 12, borderTopWidth: index ? 1 : 0, borderTopColor: colors.line, opacity: pressed ? 0.7 : 1, gap: 8 })}>
          <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}>
            <Text variant="bodyStrong">{set.week}</Text>
            {set.baseline ? <Text variant="kicker" tone="brandInk">Baseline</Text> : null}
            <Text tone="muted" style={{ marginLeft: 'auto' }}>{set.dateLabel}</Text>
          </View>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {set.thumbs.map((thumb) => (
              <View key={thumb.name} style={{ flex: 1, aspectRatio: 3 / 4, borderRadius: 12, overflow: 'hidden', backgroundColor: colors.sunken }}>
                {thumb.filled ? <PhotoImage photo={thumb.photo} loading={loading} onRetry={onRetry} label={`${thumb.name}, ${set.dateLabel}`} /> : null}
              </View>
            ))}
          </View>
        </Pressable>
      ))}
    </DesignSheet>
  );
}
