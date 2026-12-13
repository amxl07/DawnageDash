import DateTimePicker from '@react-native-community/datetimepicker';
import Constants from 'expo-constants';
import { useRouter } from 'expo-router';
import { Linking, Platform } from 'react-native';

import { DesignScreen } from '@/design';
import { useThemePreference } from '@/theme';
import { useReminderSettings, WEEKDAYS } from '../useReminderSettings';
import { ReminderDaySheet, ReminderPermissionSheet, SettingsView, type ReminderRowView } from './SettingsView';

const fmtTime = (hour: number, minute: number) => {
  const date = new Date();
  date.setHours(hour, minute, 0, 0);
  return date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
};
/** The web app has no reminders yet (web push is a later phase); Settings says so instead of showing switches. */
export const WEB_REMINDERS_NOTE = 'Reminders come in a later update';
const STATUS = { scheduled: 'Scheduled on this device', off: 'Not scheduled', pending: 'Device schedule needs updating', unavailable: 'Device schedule unavailable' } as const;

/** Settings in the new design over `useReminderSettings` (Phase 5c). `extra` carries the preview-build switch. */
export function SettingsV2({ extra }: { extra?: React.ReactNode }) {
  const router = useRouter();
  const { preference, setPreference } = useThemePreference();
  const r = useReminderSettings();
  const { settings } = r;
  const reminders: ReminderRowView[] = [
    { key: 'daily', name: 'Daily check-in', on: r.dailySwitchEnabled, status: r.unavailable ? null : STATUS[r.delivery.daily],
      when: settings.dailyEnabled ? fmtTime(settings.dailyHour, settings.dailyMinute) : 'Off' },
    { key: 'weekly', name: 'Weekly check-in', on: r.weeklySwitchEnabled, status: r.unavailable ? null : STATUS[r.delivery.weekly],
      when: settings.weeklyEnabled ? `${WEEKDAYS[settings.weeklyWeekday - 1]} · ${fmtTime(settings.weeklyHour, settings.weeklyMinute)}` : 'Off' },
  ];
  const notices: React.ComponentProps<typeof SettingsView>['notices'] = [
    { text: 'Times follow your device timezone.', tone: 'muted' },
    ...(r.unavailable ? [{ text: 'Reminders aren’t available in this preview. Set them up on your device.', tone: 'muted' as const }] : []),
    ...(r.reminderError || r.delivery.daily === 'pending' || r.delivery.weekly === 'pending'
      ? [{ text: r.reminderError ?? undefined, tone: 'danger' as const, action: { label: 'Retry reminder setup', onPress: r.retrySetup } }] : []),
    ...(!r.unavailable && r.scheduled === null ? [{ text: 'Reminder status couldn’t be checked.', tone: 'muted' as const, action: { label: 'Refresh reminder status', onPress: () => r.refreshScheduled() } }] : []),
    ...(r.showPermissionDenied ? [{ text: 'Notifications are turned off for Dawnage, so reminders can’t be scheduled.', tone: 'danger' as const, action: { label: 'Open Settings', onPress: () => void Linking.openSettings() } }] : []),
  ];
  const pickerHour = r.picker === 'weekly' ? settings.weeklyHour : settings.dailyHour;
  const pickerMinute = r.picker === 'weekly' ? settings.weeklyMinute : settings.dailyMinute;
  return (
    <DesignScreen testID="settings-v2">
      <SettingsView
        reminders={reminders}
        remindersNote={Platform.OS === 'web' ? WEB_REMINDERS_NOTE : undefined}
        disabled={r.busy || r.unavailable || !r.loaded}
        notices={notices}
        appearance={preference}
        version={Constants.expoConfig?.version ?? null}
        extra={extra}
        // v1: a reminder the OS has blocked can only be switched off.
        onToggle={(key, value) => r.toggle(key, r.permissionGranted === false && (key === 'daily' ? settings.dailyEnabled : settings.weeklyEnabled) ? false : value)}
        onChangeTime={r.setPicker}
        onChangeDay={() => r.setDayPicker(true)}
        onAppearance={setPreference}
        onBack={() => router.back()}
      />
      <ReminderPermissionSheet visible={r.showExplainer !== null} onClose={() => r.setShowExplainer(null)}
        onAllow={() => { const which = r.showExplainer; r.setShowExplainer(null); if (which) void r.enable(which); }} />
      <ReminderDaySheet visible={r.dayPicker} days={WEEKDAYS} selected={settings.weeklyWeekday} onClose={() => r.setDayPicker(false)}
        onSelect={(weeklyWeekday) => { void r.persist({ ...settings, weeklyWeekday }); r.setDayPicker(false); }} />
      {r.picker ? (
        <DateTimePicker mode="time" display={Platform.OS === 'ios' ? 'spinner' : 'default'}
          value={(() => { const date = new Date(); date.setHours(pickerHour, pickerMinute, 0, 0); return date; })()}
          onChange={(_event, selected) => {
            const which = r.picker;
            r.setPicker(null);
            if (!selected || !which) return;
            void r.persist(which === 'daily'
              ? { ...settings, dailyHour: selected.getHours(), dailyMinute: selected.getMinutes() }
              : { ...settings, weeklyHour: selected.getHours(), weeklyMinute: selected.getMinutes() });
          }} />
      ) : null}
    </DesignScreen>
  );
}
