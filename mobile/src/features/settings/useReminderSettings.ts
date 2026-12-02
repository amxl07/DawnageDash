import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import {
  DEFAULT_SETTINGS,
  applyReminderSettings,
  hasPermission,
  listScheduled,
  loadSettings,
  requestPermission,
  reconcile,
  remindersAvailable,
  reminderDelivery,
  waitForReminderChanges,
  type ReminderSettings,
} from '@/lib/reminders';

export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** Settings' reminder state and actions, shared by the v1 and v2 screens (Phase 5c). Permission is asked only when turning a reminder on. */
export function useReminderSettings() {
  const [settings, setSettings] = useState<ReminderSettings>(DEFAULT_SETTINGS);
  const [permissionDenied, setPermissionDenied] = useState(false);
  const [permissionGranted, setPermissionGranted] = useState<boolean | null>(null);
  const [showExplainer, setShowExplainer] = useState<null | 'daily' | 'weekly'>(null);
  const [picker, setPicker] = useState<null | 'daily' | 'weekly'>(null);
  const [dayPicker, setDayPicker] = useState(false);
  const [scheduled, setScheduled] = useState<Awaited<ReturnType<typeof listScheduled>> | null>(null);
  const [reminderError, setReminderError] = useState<string | null>(null);
  const [unavailable, setUnavailable] = useState(!remindersAvailable());
  const updating = useRef(false);
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const refreshGeneration = useRef(0);
  const delivery = reminderDelivery(settings, scheduled);
  const showPermissionDenied = permissionDenied || (permissionGranted === false && (settings.dailyEnabled || settings.weeklyEnabled));
  const dailySwitchEnabled = settings.dailyEnabled && permissionGranted !== false;
  const weeklySwitchEnabled = settings.weeklyEnabled && permissionGranted !== false;

  const refreshScheduled = useCallback((repair = false) => {
    const generation = ++refreshGeneration.current;
    void (async () => {
      if (repair) await reconcile().catch(() => {});
      else await waitForReminderChanges();
      if (generation !== refreshGeneration.current) return;
      const [schedule, permission] = await Promise.allSettled([listScheduled(), hasPermission()]);
      if (generation !== refreshGeneration.current) return;
      if (schedule.status === 'fulfilled') {
        setScheduled(schedule.value);
      } else { setScheduled(null); }
      if (permission.status === 'fulfilled') {
        setPermissionGranted(permission.value);
        if (permission.value) setPermissionDenied(false);
      } else { setPermissionGranted(null); setScheduled(null); }
    })();
  }, []);

  useEffect(() => {
    void loadSettings().then((saved) => { setSettings(saved); setLoaded(true); }).catch(() => setReminderError('Your saved reminder preferences couldn’t load. Retry before changing them.'));
  }, []);
  useFocusEffect(useCallback(() => { refreshScheduled(true); }, [refreshScheduled]));
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => { if (state === 'active') refreshScheduled(true); });
    return () => { subscription.remove(); refreshGeneration.current += 1; };
  }, [refreshScheduled]);

  const persist = async (next: ReminderSettings) => {
    if (updating.current || !loaded) return;
    updating.current = true; setBusy(true); setReminderError(null);
    refreshGeneration.current += 1;
    try {
      const applied = await applyReminderSettings(next);
      setSettings(next);
      if (!applied) setReminderError('Your preferences are saved. Some device schedules still need to be applied.');
    } catch { setReminderError('We couldn’t save all reminder changes. Review the schedule and try again.'); }
    finally { updating.current = false; setBusy(false); refreshScheduled(); }
  };

  /** Only ever ask when the user turns something ON — never on launch. */
  const enable = async (which: 'daily' | 'weekly') => {
    if (!remindersAvailable()) { setUnavailable(true); return; }
    let granted = false;
    try { granted = (await hasPermission()) || (await requestPermission()); }
    catch { setReminderError('Reminder permissions are unavailable. Try again later.'); return; }
    if (!granted) {
      setPermissionDenied(true);
      return;
    }
    setPermissionDenied(false);
    await persist(
      which === 'daily'
        ? { ...settings, dailyEnabled: true }
        : { ...settings, weeklyEnabled: true },
    );
  };

  const toggle = (which: 'daily' | 'weekly', value: boolean) => {
    if (value) {
      if (permissionGranted === true) {
        void persist(which === 'daily' ? { ...settings, dailyEnabled: true } : { ...settings, weeklyEnabled: true });
      } else setShowExplainer(which);
    }
    else
      void persist(
        which === 'daily'
          ? { ...settings, dailyEnabled: false }
          : { ...settings, weeklyEnabled: false },
      );
  };

  const retrySetup = () => {
    void loadSettings().then((saved) => { setSettings(saved); setLoaded(true); setReminderError(null); if (loaded) return persist(saved); refreshScheduled(); })
      .catch(() => setReminderError('Saved preferences are still unavailable. Please try again.'));
  };

  return {
    settings, delivery, permissionGranted, showPermissionDenied, dailySwitchEnabled, weeklySwitchEnabled,
    showExplainer, setShowExplainer, picker, setPicker, dayPicker, setDayPicker, scheduled, reminderError, unavailable, busy, loaded,
    refreshScheduled, persist, enable, toggle, retrySetup,
  };
}
