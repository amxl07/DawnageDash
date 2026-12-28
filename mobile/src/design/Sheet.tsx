import {
  BottomSheetBackdrop,
  BottomSheetModal,
  BottomSheetScrollView,
  useBottomSheetTimingConfigs,
  type BottomSheetBackdropProps,
} from '@gorhom/bottom-sheet';
import { useCallback, type ReactNode } from 'react';
import { Pressable, View, useWindowDimensions } from 'react-native';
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
export function DesignSheet({ visible, onClose, kicker, title, children, dismissible = true, list = false }: {
  visible: boolean; onClose: () => void; kicker?: string; title: string; children: ReactNode;
  /** For a virtualised list child (a `BottomSheetFlatList`): a fixed 85% height and no outer scroll view. */
  list?: boolean;
  /** False while work is unsaved or in flight: a drag, a tap outside or Android back leaves the sheet there and calls onClose to ask. */
  dismissible?: boolean;
}) {
  const { colors, shadow } = useDesignTheme();
  const { reduced } = useMotion();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const { ref, titleRef, handleSheetChange, handleDismiss } = useSheetModal({ visible, onClose, dismissible, backAsks: true });
  const animationConfigs = useBottomSheetTimingConfigs({ duration: reduced ? 0 : designMotion.duration.sheet, easing: Easing.bezier(0.25, 0.1, 0.25, 1) });

  const renderBackdrop = useCallback((props: BottomSheetBackdropProps) => (
    <BottomSheetBackdrop {...props} appearsOnIndex={0} disappearsOnIndex={-1} opacity={0.4} pressBehavior="close" style={[props.style, { backgroundColor: colors.ink }]} />
  ), [colors.ink]);

  const renderHandle = useCallback(() => (
    <View style={{ paddingTop: 10, paddingHorizontal: 20 }}>
      <View style={{ alignSelf: 'center', width: 40, height: 5, borderRadius: designRadius.pill, backgroundColor: colors.line, marginBottom: 14 }} />
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12 }}>
        <View ref={titleRef} style={{ flex: 1, minWidth: 0 }}>
          {kicker ? <Text variant="kicker" tone="brandInk">{kicker}</Text> : null}
          <Text variant="title" accessibilityRole="header">{title}</Text>
        </View>
        <Pressable
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel={`Close ${title}`}
          hitSlop={4}
          style={({ pressed }) => ({ width: 44, height: 44, borderRadius: designRadius.pill, backgroundColor: colors.sunken, boxShadow: shadow.inset, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.7 : 1 })}
        >
          <Icon name="close" size={20} color={colors.ink} />
        </Pressable>
      </View>
    </View>
  ), [colors.line, colors.sunken, colors.ink, kicker, onClose, shadow.inset, title, titleRef]);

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
      enablePanDownToClose
      animationConfigs={animationConfigs}
      backgroundStyle={{ backgroundColor: colors.raised, borderTopLeftRadius: designRadius.sheet, borderTopRightRadius: designRadius.sheet }}
    >
      {list ? <View style={{ flex: 1, paddingTop: 16, paddingBottom: insets.bottom }}>{children}</View> : (
        <BottomSheetScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 16, paddingBottom: insets.bottom + 20 }}>
          {children}
        </BottomSheetScrollView>
      )}
    </BottomSheetModal>
  );
}
