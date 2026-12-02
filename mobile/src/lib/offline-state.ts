import { useEffect, useSyncExternalStore } from 'react';

/** The offline strip's words (owner copy, 2026-12-01). Signed out, the strip asks to connect to sign in. */
export const OFFLINE_MESSAGE = "You're offline. Your workout saves on this phone and sends when you're back online.";
export const OFFLINE_SIGN_IN_MESSAGE = "You're offline. Connect to the internet to sign in.";

/**
 * Whether the phone is offline, published by the root OfflineNotice (the one place that listens to NetInfo),
 * and how many stack screens are showing the strip in their own layout instead of over it.
 */
let offline = false;
let inlineOwners = 0;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((listener) => listener());
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };

export function setAppOffline(value: boolean): void {
  if (offline === value) return;
  offline = value;
  emit();
}

export function useAppOffline(): boolean {
  return useSyncExternalStore(subscribe, () => offline, () => offline);
}

/** Stack screens (logger, check-in, settings…) reserve the strip's space in their layout while mounted. */
export function useInlineOfflineNotice(active: boolean): boolean {
  useEffect(() => {
    if (!active) return;
    inlineOwners += 1;
    emit();
    return () => { inlineOwners -= 1; emit(); };
  }, [active]);
  return useAppOffline() && active;
}

export function useInlineOfflineOwners(): number {
  return useSyncExternalStore(subscribe, () => inlineOwners, () => inlineOwners);
}
