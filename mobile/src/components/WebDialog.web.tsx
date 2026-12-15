import { useSyncExternalStore } from 'react';
import { Alert, Modal, Pressable, View, type AlertButton } from 'react-native';

import { Text, useDesignTheme } from '@/design';
import { designRadius } from '@/theme/tokens';

/**
 * React Native Web's Alert.alert is a no-op, which would leave sign out, delete account, leave workout,
 * the photo-source menu and every other confirmation as a dead button on web. The web app installs this
 * in-app dialog as Alert.alert at start-up, so the call sites stay as they are on the phone.
 *
 * Like the system alert: one at a time (later ones wait), a button closes it and then runs its handler,
 * and Escape counts as the cancel button. A dialog without a cancel button only closes through its
 * buttons, unless its only button is a plain OK.
 */

type Request = { title: string; message?: string; buttons: AlertButton[] };

const queue: Request[] = [];
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((listener) => listener());
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};
const current = () => queue[0] ?? null;

export function showDialog(title: string, message?: string, buttons?: AlertButton[]): void {
  queue.push({ title, message, buttons: buttons?.length ? buttons : [{ text: 'OK' }] });
  emit();
}

function settle(button: AlertButton | undefined): void {
  queue.shift();
  emit();
  button?.onPress?.();
}

/** Which button Escape presses: the cancel button, or a lone OK. */
export function escapeButton(buttons: AlertButton[]): AlertButton | undefined {
  return buttons.find((button) => button.style === 'cancel') ?? (buttons.length === 1 ? buttons[0] : undefined);
}

export function installWebAlert(): void {
  Alert.alert = showDialog as typeof Alert.alert;
}

export function WebDialogHost() {
  const request = useSyncExternalStore(subscribe, current, current);
  const { colors, shadow } = useDesignTheme();
  if (!request) return null;
  // The system alert puts Cancel last on a stack of buttons; keep the order otherwise.
  const ordered = [...request.buttons.filter((b) => b.style !== 'cancel'), ...request.buttons.filter((b) => b.style === 'cancel')];
  const escape = escapeButton(request.buttons);
  return (
    <Modal transparent visible animationType="fade" onRequestClose={() => { if (escape) settle(escape); }}>
      <View style={{ flex: 1, backgroundColor: colors.scrim, alignItems: 'center', justifyContent: 'center', padding: 24 }}>
        <View
          testID="web-dialog"
          role="alertdialog"
          aria-modal
          aria-label={request.title}
          style={{ width: '100%', maxWidth: 340, borderRadius: designRadius.card, backgroundColor: colors.raised, boxShadow: shadow.raised, overflow: 'hidden' }}
        >
          <View style={{ paddingHorizontal: 22, paddingTop: 22, paddingBottom: 16, gap: 6 }}>
            <Text variant="section" accessibilityRole="header">{request.title}</Text>
            {request.message ? <Text tone="muted" style={{ fontSize: 14, lineHeight: 20 }}>{request.message}</Text> : null}
          </View>
          {ordered.map((button, index) => (
            <Pressable
              key={`${button.text ?? 'OK'}-${index}`}
              testID={`web-dialog-button-${index}`}
              accessibilityRole="button"
              onPress={() => settle(button)}
              style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => ({
                minHeight: 52, paddingHorizontal: 22, justifyContent: 'center', alignItems: 'center',
                borderTopWidth: 1, borderTopColor: colors.line,
                backgroundColor: pressed || hovered ? colors.sunken : 'transparent',
              })}
            >
              <Text
                variant="button"
                style={{ color: button.style === 'destructive' ? colors.danger : button.style === 'cancel' ? colors.muted : colors.ink }}
              >
                {button.text ?? 'OK'}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>
    </Modal>
  );
}
