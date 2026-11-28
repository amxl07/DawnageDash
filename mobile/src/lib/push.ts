import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { hasPermission } from './reminders';
import { supabase } from './supabase';

let registeredToken: string | null = null;

/**
 * Lets the server push to this device (e.g. "Your coach updated your plan"). Never prompts:
 * runs only when notification permission was already granted for reminders.
 */
export async function registerPushToken(): Promise<void> {
  if (Platform.OS !== 'ios' && Platform.OS !== 'android') return;
  if (!(await hasPermission())) return;
  const projectId = (Constants.expoConfig?.extra?.eas as { projectId?: string } | undefined)?.projectId;
  if (!projectId) return;
  const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
  const { error } = await supabase.rpc('register_push_token', {
    p_token: token, p_platform: Platform.OS, p_timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  });
  if (error) throw error;
  registeredToken = token;
}

/** Call before signing out, while the session can still prove ownership. */
export async function unregisterPushToken(): Promise<void> {
  const token = registeredToken;
  registeredToken = null;
  if (token) await supabase.rpc('unregister_push_token', { p_token: token }).then(() => undefined, () => undefined);
}
