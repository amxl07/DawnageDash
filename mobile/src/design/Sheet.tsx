import {
  BottomSheetBackdrop,
  BottomSheetModal,
  BottomSheetScrollView,
  useBottomSheetTimingConfigs,
  type BottomSheetBackdropProps,
} from '@gorhom/bottom-sheet';
import { useCallback, type ReactNode, type RefObject } from 'react';
import { Platform, Pressable, View, useWindowDimensions } from 'react-native';
import { Easing } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useSheetModal } from '@/components/sheet/useSheetModal';
import { useMotion } from '@/theme';
import { designMotion, designRadius } from '@/theme/tokens';
import { Icon } from './Icon';
import { Text } from './Text';
import { useDesignTheme } from './theme';

const LIST_SNAP = ['85%'];

/**
 * The v2 bottom sheet (decisions 12 and 14): native @gorhom/bottom-sheet, 240 ms ease, drag down, a tap
 * outside or the close button closes it. Fits its content up to 90% of the screen. Behaviour is shared
 * with the v1 Sheet through useSheetModal.
 */
export function DesignSheet({ visible, onClose, kicker, title, children, dismissible = true, list = false, smallTitle = false, ground = 'raised', over = false, returnFocusRef }: {
  visible: boolean; onClose: () => void; kicker?: string; title: string; children: ReactNode;
  /** The title as small as a kicker: what is in the sheet has a larger one of its own. */
  smallTitle?: boolean;
  /** `canvas` for a sheet with raised cards in it, like a page. */
  ground?: 'raised' | 'canvas';
  /** Stands over the sheet that is open; otherwise that one makes room and comes back afterwards. */
  over?: boolean;
  /** What the reader returns to when it closes. */
  returnFocusRef?: RefObject<View | null>;
  /** For a virtualised list child (a `BottomSheetFlatList`): a fixed 85% height and no outer scroll view. */
  list?: boolean;
  /** False while work is unsaved or in flight: a drag, a tap outside or Android back leaves the sheet there and calls onClose to ask. */
  dismissible?: boolean;
}) {
  const { colors, isDark, shadow } = useDesignTheme();
  const { reduced } = useMotion();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const { ref, titleRef, handleSheetChange, handleDismiss } = useSheetModal({ visible, onClose, dismissible, backAsks: true, returnFocusRef });
  const animationConfigs = useBottomSheetTimingConfigs({ duration: reduced ? 0 : designMotion.duration.sheet, easing: Easing.bezier(0.25, 0.1, 0.25, 1) });

  // The close button stands out from the ground: sunken in a raised one, raised on the page's.
  const well = ground === 'canvas' ? colors.raised : colors.sunken;

  // Ink is nearly white in the dark, and a veil of it would light up the screen behind.
  const scrim = isDark || ground === 'canvas';
  const renderBackdrop = useCallback((props: BottomSheetBackdropProps) => (
    <BottomSheetBackdrop {...props} appearsOnIndex={0} disappearsOnIndex={-1} opacity={scrim ? 1 : 0.4} pressBehavior="close"
      style={[props.style, { backgroundColor: scrim ? colors.scrim : colors.ink }]} />
  ), [colors.ink, colors.scrim, scrim]);

  const renderHandle = useCallback(() => (
    <View style={{ paddingTop: 10, paddingHorizontal: 20 }}>
      <View style={{ alignSelf: 'center', width: 40, height: 5, borderRadius: designRadius.pill, backgroundColor: colors.line, marginBottom: 14 }} />
      <View style={{ flexDirection: 'row', alignItems: smallTitle ? 'center' : 'flex-start', gap: 12 }}>
        {/* A browser puts the reader's focus only on what can hold it. */}
        <View ref={titleRef} tabIndex={Platform.OS === 'web' ? -1 : undefined} style={{ flex: 1, minWidth: 0 }}>
          {kicker ? <Text variant="kicker" tone="brandInk">{kicker}</Text> : null}
          <Text variant={smallTitle ? 'kicker' : 'title'} tone={smallTitle ? 'muted' : 'ink'} accessibilityRole="header">{title}</Text>
        </View>
        <Pressable
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel={`Close ${title}`}
          hitSlop={4}
          style={({ pressed }) => ({ width: 44, height: 44, borderRadius: designRadius.pill, backgroundColor: well, boxShadow: ground === 'canvas' ? shadow.raised : shadow.inset, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.7 : 1 })}
        >
          <Icon name="close" size={20} color={colors.ink} />
        </Pressable>
      </View>
    </View>
  ), [colors.line, colors.ink, ground, kicker, onClose, shadow.inset, shadow.raised, smallTitle, title, titleRef, well]);

  return (
    <BottomSheetModal
      ref={ref}
      onChange={handleSheetChange}
      onDismiss={handleDismiss}
      backdropComponent={renderBackdrop}
      handleComponent={renderHandle}
      enableDynamicSizing={!list}
      snapPoints={list ? LIST_SNAP : undefined}
      maxDynamicContentSize={height * 0.9}
      stackBehavior={over ? 'push' : 'switch'}
      enablePanDownToClose
      animationConfigs={animationConfigs}
      backgroundStyle={{ backgroundColor: colors[ground], borderTopLeftRadius: designRadius.sheet, borderTopRightRadius: designRadius.sheet }}
    >
      {list ? <View style={{ flex: 1, paddingTop: 16, paddingBottom: insets.bottom }}>{children}</View> : (
        <BottomSheetScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 16, paddingBottom: insets.bottom + 20 }}>
          {children}
        </BottomSheetScrollView>
      )}
    </BottomSheetModal>
  );
}
