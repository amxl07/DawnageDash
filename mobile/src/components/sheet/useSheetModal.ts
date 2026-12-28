import type { BottomSheetModal } from '@gorhom/bottom-sheet';
import { useCallback, useEffect, useRef, type RefObject } from 'react';
import { AccessibilityInfo, BackHandler, findNodeHandle, Platform, type TextInput, type View } from 'react-native';

type WebFocusable = { focus: (options?: { preventScroll: boolean }) => void };
function isWebFocusable(node: unknown): node is WebFocusable {
  return typeof node === 'object' && node !== null && 'focus' in node && typeof node.focus === 'function';
}

/**
 * Gorhom's box around a sheet hides what is outside it, but a browser still scrolls it to bring a focused field into
 * view: the sheet then stands too high, with an empty strip below. `clip` can't be scrolled, and what was scrolled goes back.
 */
function holdStill(node: unknown) {
  if (typeof HTMLElement === 'undefined' || !(node instanceof HTMLElement)) return;
  for (let box = node.parentElement; box && box !== document.body; box = box.parentElement) {
    if (getComputedStyle(box).overflowY !== 'hidden' || box.scrollHeight <= box.clientHeight) continue;
    box.scrollTop = 0;
    box.style.overflow = 'clip';
  }
}

/**
 * The behaviour every sheet shares, whatever it looks like: present and dismiss in step with `visible`,
 * move accessibility focus to the title on open and back to the trigger on close, Android back closes,
 * and a sheet that can't be dismissed yet re-presents itself. Used by the v1 Sheet and the v2 DesignSheet.
 */
export function useSheetModal({ visible, onClose, dismissible = true, backAsks = false, returnFocusRef }: {
  visible: boolean;
  onClose: () => void;
  dismissible?: boolean;
  /** Android back calls onClose also while the sheet can't be dismissed, as a drag does: onClose asks first. */
  backAsks?: boolean;
  returnFocusRef?: RefObject<View | TextInput | null>;
}) {
  const ref = useRef<BottomSheetModal>(null);
  const titleRef = useRef<View>(null);
  const hasFocusedTitle = useRef(false);
  const controlledDismissPending = useRef(false);
  const restoreFocusPending = useRef(false);
  const wasVisible = useRef(false);


  useEffect(() => {
    if (!visible) {
      const shouldRestoreFocus = wasVisible.current;
      if (!shouldRestoreFocus) return;
      wasVisible.current = false;
      hasFocusedTitle.current = false;
      controlledDismissPending.current = true;
      restoreFocusPending.current = shouldRestoreFocus;
      ref.current?.dismiss();
      return;
    }

    wasVisible.current = true;
    hasFocusedTitle.current = false;
    controlledDismissPending.current = false;
    restoreFocusPending.current = false;
    ref.current?.present();
  }, [returnFocusRef, visible]);

  const restoreTriggerFocus = useCallback(() => {
    if (!restoreFocusPending.current) return;
    restoreFocusPending.current = false;
    const trigger = returnFocusRef?.current;
    if (!trigger) return;
    if (Platform.OS === 'web') {
      if (isWebFocusable(trigger)) (trigger as WebFocusable).focus({ preventScroll: true });
      return;
    }
    const triggerHandle = findNodeHandle(trigger);
    if (triggerHandle != null) AccessibilityInfo.setAccessibilityFocus(triggerHandle);
  }, [returnFocusRef]);

  useEffect(() => {
    if (!visible) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (dismissible || backAsks) onClose();
      return true;
    });
    return () => subscription.remove();
  }, [backAsks, dismissible, onClose, visible]);

  const handleSheetChange = useCallback(
    (index: number) => {
      if (Platform.OS === 'web' && index >= 0) holdStill(titleRef.current);
      if (!visible || index < 0 || hasFocusedTitle.current) return;

      hasFocusedTitle.current = true;
      if (Platform.OS === 'web') {
        // Move accessibility focus without displacing the presented sheet.
        if (isWebFocusable(titleRef.current)) (titleRef.current as WebFocusable).focus({ preventScroll: true });
        return;
      }
      const titleHandle = findNodeHandle(titleRef.current);
      if (titleHandle != null) AccessibilityInfo.setAccessibilityFocus(titleHandle);
    },
    [visible],
  );

  const handleDismiss = useCallback(() => {
    if (controlledDismissPending.current) {
      controlledDismissPending.current = false;
      restoreTriggerFocus();
      return;
    }

    if (!dismissible && visible) {
      ref.current?.present();
      onClose();
      return;
    }
    restoreFocusPending.current = wasVisible.current;
    wasVisible.current = false;
    restoreTriggerFocus();
    onClose();
  }, [dismissible, onClose, restoreTriggerFocus, visible]);

  return { ref, titleRef, handleSheetChange, handleDismiss };
}
