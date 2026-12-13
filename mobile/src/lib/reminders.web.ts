import { saveSettings, type ReminderSettings } from './reminder-settings';

/**
 * The web app has no local reminders yet (Settings says "Reminders come in a later update"); web push is a
 * later phase. Same interface as reminders.ts, with nothing scheduled, so expo-notifications never loads on web.
 */

export * from './reminder-settings';

export const remindersAvailable = (): boolean => false;
export const ensureAndroidChannel = async (): Promise<void> => undefined;
export const requestPermission = async (): Promise<boolean> => false;
export const hasPermission = async (): Promise<boolean> => false;
export const scheduleDaily = async (_hour: number, _minute: number): Promise<void> => undefined;
export const scheduleWeekly = async (_weekday: number, _hour: number, _minute: number): Promise<void> => undefined;
export const cancelDaily = async (): Promise<void> => undefined;
export const cancelWeekly = async (): Promise<void> => undefined;
export const cancelAll = async (): Promise<void> => undefined;
export const waitForReminderChanges = async (): Promise<void> => undefined;
export const reconcile = async (): Promise<void> => undefined;
/** Keeps the choice (it is only a preference here); reports that nothing was scheduled. */
export async function applyReminderSettings(settings: ReminderSettings): Promise<boolean> {
  await saveSettings(settings);
  return false;
}
export const listScheduled = async (): Promise<never[]> => [];
