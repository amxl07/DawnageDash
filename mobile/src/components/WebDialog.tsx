/**
 * Native apps use the system alert (Alert.alert). React Native Web's Alert does nothing, so the web app
 * swaps in WebDialog.web.tsx; on native both of these are no-ops.
 */
export function installWebAlert(): void {}

export function WebDialogHost(): null {
  return null;
}
