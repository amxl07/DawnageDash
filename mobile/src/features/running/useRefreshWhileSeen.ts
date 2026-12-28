import { useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { AppState } from 'react-native';

/** Reads again when the client comes to a screen, and when the app comes back with it open, as after a tap on "Your coach replied". */
export function useRefreshWhileSeen(refresh: () => void): void {
  useFocusEffect(useCallback(() => {
    refresh();
    const app = AppState.addEventListener('change', (state) => { if (state === 'active') refresh(); });
    return () => app.remove();
  }, [refresh]));
}
