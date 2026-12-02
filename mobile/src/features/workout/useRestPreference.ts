import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useRef, useState } from 'react';

/** The account's rest auto-start preference, kept on this device (Phase 7: out of v1's RestDock). */
export type RestPreference = { autoStart: boolean; seconds: number | null };
const defaults: RestPreference = { autoStart: false, seconds: null };
export function useRestPreference(userId: string) {
  const owner = useRef(userId); owner.current = userId;
  const [value, setValue] = useState<{ owner: string; preference: RestPreference }>({ owner: userId, preference: defaults });
  const [error, setError] = useState<string | null>(null);
  const version = useRef(0);
  useEffect(() => {
    const currentVersion = ++version.current;
    setError(null); setValue({ owner: userId, preference: defaults });
    void AsyncStorage.getItem(`workout-rest-preference:${userId}`).then((raw) => {
      if (!raw || owner.current !== userId || version.current !== currentVersion) return;
      const parsed = JSON.parse(raw) as RestPreference;
      if (typeof parsed.autoStart !== 'boolean' || (parsed.seconds !== null && (!Number.isFinite(parsed.seconds) || parsed.seconds <= 0))) throw new Error('Invalid rest preference');
      setValue({ owner: userId, preference: parsed });
    }).catch(() => { if (owner.current === userId) setError('Couldn’t read your rest preference. Auto-start is off.'); });
    return () => { version.current += 1; };
  }, [userId]);
  const change = useCallback(async (preference: RestPreference) => {
    const currentVersion = ++version.current;
    try {
      await AsyncStorage.setItem(`workout-rest-preference:${userId}`, JSON.stringify(preference));
      if (owner.current === userId && version.current === currentVersion) { setValue({ owner: userId, preference }); setError(null); }
    } catch { if (owner.current === userId) setError('Couldn’t save your rest preference. Try again.'); }
  }, [userId]);
  return { preference: value.owner === userId ? value.preference : defaults, change, error: value.owner === userId ? error : null };
}
