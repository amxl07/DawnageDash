import AsyncStorage from '@react-native-async-storage/async-storage';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';

import { clearExportFiles } from '@/features/account/exportMyData';
import { deletePack, setPackOwner } from '@/lib/gym-pack';
import { clearPhotoTempFiles } from '@/lib/photoTempFiles';
import { cancelAll } from '@/lib/reminders';

/**
 * When an account signs out (or another account takes over), drop its data from memory and remove its
 * gym-ready pack, settings, reminders and photo temp files from the phone. Drafts and queued saves stay:
 * they are unsent work and wait for the same account to sign in again.
 */
export function useSignOutCleanup(userId: string | null, authSettled = true): void {
  const queryClient = useQueryClient();
  const previous = useRef<string | null>(null);
  useEffect(() => {
    // The gym-ready pack only ever holds the signed-in account. Nobody signed in once auth settles
    // (expired, or signed out elsewhere): no pack may stay on the phone.
    setPackOwner(userId);
    if (authSettled && !userId) deletePack();
  }, [authSettled, userId]);
  useEffect(() => {
    const before = previous.current;
    previous.current = userId;
    if (!before || before === userId) return;
    queryClient.clear();
    deletePack();
    clearExportFiles();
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
