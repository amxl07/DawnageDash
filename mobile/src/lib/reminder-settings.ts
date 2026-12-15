import AsyncStorage from '@react-native-async-storage/async-storage';

/** Reminder settings and their delivery status: no OS calls, so native and web share them (reminders.ts, reminders.web.ts). */

export const DAILY_ID = 'daily-checkin-reminder';
export const WEEKLY_ID = 'weekly-checkin-reminder';
const SETTINGS_KEY = 'reminder-settings';

export type ReminderSettings = {
  dailyEnabled: boolean;
  dailyHour: number;
  dailyMinute: number;
  weeklyEnabled: boolean;
  /** 1 = Sunday … 7 = Saturday (expo-notifications convention). */
  weeklyWeekday: number;
  weeklyHour: number;
  weeklyMinute: number;
};

export const DEFAULT_SETTINGS: ReminderSettings = {
  dailyEnabled: false,
  dailyHour: 8,
  dailyMinute: 0,
  weeklyEnabled: false,
  weeklyWeekday: 1, // Sunday
  weeklyHour: 18,
  weeklyMinute: 0,
};

export async function loadSettings(): Promise<ReminderSettings> {
  const raw = await AsyncStorage.getItem(SETTINGS_KEY);
  return raw ? { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as ReminderSettings) } : DEFAULT_SETTINGS;
}

export async function saveSettings(s: ReminderSettings): Promise<void> {
  await AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
}

export type ReminderDelivery = 'off' | 'scheduled' | 'pending' | 'unavailable';
export function reminderDelivery(settings: ReminderSettings, scheduled: { identifier: string; trigger: unknown }[] | null): Record<'daily' | 'weekly', ReminderDelivery> {
  const status = (which: 'daily' | 'weekly'): ReminderDelivery => {
    if (scheduled === null) return 'unavailable';
    const record = scheduled.find((item) => item.identifier === (which === 'daily' ? DAILY_ID : WEEKLY_ID));
    const enabled = which === 'daily' ? settings.dailyEnabled : settings.weeklyEnabled;
    if (!enabled) return record ? 'pending' : 'off';
    if (!record || !record.trigger || typeof record.trigger !== 'object') return 'pending';
    const raw = record.trigger as Record<string, unknown>;
    const parts = raw.dateComponents && typeof raw.dateComponents === 'object' ? raw.dateComponents as Record<string, unknown> : raw;
    const hour = which === 'daily' ? settings.dailyHour : settings.weeklyHour;
    const minute = which === 'daily' ? settings.dailyMinute : settings.weeklyMinute;
    return parts.hour === hour && parts.minute === minute && (which === 'daily' || parts.weekday === settings.weeklyWeekday) ? 'scheduled' : 'pending';
  };
  return { daily: status('daily'), weekly: status('weekly') };
}
