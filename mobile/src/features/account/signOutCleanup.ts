import AsyncStorage from '@react-native-async-storage/async-storage';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';

import { clearPhotoTempFiles } from '@/lib/photoTempFiles';
import { cancelAll } from '@/lib/reminders';

/**
 * When an account signs out (or another account takes over), drop its data from memory and remove its
 * settings, reminders and photo temp files from the phone. Drafts and queued saves stay: they are unsent
 * work and wait for the same account to sign in again.
 */
export function useSignOutCleanup(userId: string | null): void {
  const queryClient = useQueryClient();
  const previous = useRef<string | null>(null);
  useEffect(() => {
    const before = previous.current;
    previous.current = userId;
    if (!before || before === userId) return;
    queryClient.clear();
    void AsyncStorage.multiRemove([
      `rest-timer:${before}`,
      `workout-rest-preference:${before}`,
      `plans-last-seen:${before}`,
      `assessment-section:${before}`,
      'reminder-settings',
    ]).catch(() => undefined);
    void cancelAll();
    void clearPhotoTempFiles();
  }, [queryClient, userId]);
}
