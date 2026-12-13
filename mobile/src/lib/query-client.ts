import NetInfo from '@react-native-community/netinfo';
import { onlineManager, QueryClient, type Query } from '@tanstack/react-query';
import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';

/**
 * Queries always run (they fail fast offline and show a calm "Connect" state), but a query that already
 * holds data, such as one restored from the gym-ready pack, is not refetched on mount while offline:
 * pack screens keep working normally until the signal returns, then refresh on reconnect.
 */
export function refetchOnMountWhenUseful(query: Pick<Query, 'state'>): boolean {
  return onlineManager.isOnline() || query.state.data === undefined;
}

export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: 1, staleTime: 30_000, networkMode: 'always', refetchOnMount: refetchOnMountWhenUseful },
      // Saves go through the outbox, which handles offline itself; never pause them.
      mutations: { networkMode: 'always' },
    },
  });
}

/** TanStack learns the phone's connection from NetInfo, so queries refresh when the signal returns. */
export function wireOnlineManager(target: Pick<Window, 'addEventListener'> | undefined = Platform.OS === 'web' && typeof window !== 'undefined' ? window : undefined): void {
  onlineManager.setEventListener((setOnline) =>
    NetInfo.addEventListener((state) => setOnline(state.isConnected !== false && state.isInternetReachable !== false)),
  );
  // Web: where navigator.connection exists (Chrome), NetInfo listens only to its change event, which Chrome
  // doesn't fire when the connection drops. The page's offline and online events do fire; re-read on them.
  target?.addEventListener('offline', () => { void NetInfo.refresh(); });
  target?.addEventListener('online', () => { void NetInfo.refresh(); });
}

/** TanStack's view of the connection (NetInfo-fed): screens skip a doomed wait for the server when offline. */
export function useIsOnline(): boolean {
  return useSyncExternalStore((listener) => onlineManager.subscribe(listener), () => onlineManager.isOnline());
}
