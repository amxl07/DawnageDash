import { Pressable, View } from 'react-native';

import { DesignSheet, Icon, PillButton, SectionTitle, Segmented, SubpageHeading, Surface, Text, useDesignTheme } from '@/design';

export type ReminderRowView = {
  key: 'daily' | 'weekly';
  name: string;
  /** "8:00 pm", "Sunday · 6:00 pm", or "Off". */
  when: string;
  /** From v1's delivery state; null while it can't be checked. */
  status: string | null;
  on: boolean;
};
export type Appearance = 'light' | 'dark' | 'system';
export type SettingsViewProps = {
  reminders: ReminderRowView[];
  /** Shown in place of the reminder rows where reminders can't be set (the web app). */
  remindersNote?: string;
  disabled: boolean;
  /** v1's notices (preview unavailable, errors, denied), each with an optional action. */
  notices: { text?: string; tone: 'muted' | 'danger'; action?: { label: string; onPress: () => void } }[];
  appearance: Appearance;
  version: string | null;
  extra?: React.ReactNode;
  onToggle: (key: 'daily' | 'weekly', value: boolean) => void;
  onChangeTime: (key: 'daily' | 'weekly') => void;
  onChangeDay: () => void;
  onAppearance: (value: Appearance) => void;
  onBack: () => void;
};

function Toggle({ on, label, disabled, onChange }: { on: boolean; label: string; disabled: boolean; onChange: (value: boolean) => void }) {
  const { colors, shadow } = useDesignTheme();
  return (
    <Pressable onPress={() => onChange(!on)} disabled={disabled} accessibilityRole="switch" accessibilityLabel={label} accessibilityState={{ checked: on, disabled }}
      hitSlop={7} style={{ width: 52, height: 30, borderRadius: 15, padding: 3, backgroundColor: on ? colors.ink : colors.sunken, boxShadow: on ? undefined : shadow.inset, opacity: disabled ? 0.5 : 1, alignItems: on ? 'flex-end' : 'flex-start' }}>
      <View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: on ? colors.canvas : colors.raised, boxShadow: shadow.raised }} />
    </Pressable>
  );
}

function Link({ label, onPress, disabled }: { label: string; onPress: () => void; disabled: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityState={{ disabled }} style={{ minHeight: 44, justifyContent: 'center', opacity: disabled ? 0.5 : 1 }}>
      <Text variant="bodyStrong" tone="brandInk">{label}</Text>
    </Pressable>
  );
}

/** Inventory §1.15 Settings (Phase 5c Rulings 1–4). Props only. */
export function SettingsView(props: SettingsViewProps) {
  const { colors } = useDesignTheme();
  return (
    <View>
      <SubpageHeading kicker="ACCOUNT" title="Settings" onBack={props.onBack} />
      <SectionTitle title="Reminders" />
      {props.remindersNote ? (
        <Surface variant="raised" style={{ paddingHorizontal: 17, paddingVertical: 16 }}>
          <Text tone="muted" testID="reminders-note">{props.remindersNote}</Text>
        </Surface>
      ) : null}
      {props.remindersNote ? null : <Surface variant="raised" style={{ paddingHorizontal: 17 }}>
        {props.reminders.map((row, index) => (
          <View key={row.key} style={{ paddingTop: 14, paddingBottom: 6, borderTopWidth: index ? 1 : 0, borderTopColor: colors.line }}>
            <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10 }}>
              <View style={{ flex: 1 }}>
                <Text variant="bodyStrong">{row.name}</Text>
                <Text>{row.when}</Text>
                {row.status ? <Text tone="muted" accessibilityLiveRegion="polite">{row.status}</Text> : null}
              </View>
              <Toggle on={row.on} label={`${row.name} reminder`} disabled={props.disabled} onChange={(value) => props.onToggle(row.key, value)} />
            </View>
            {row.on ? (
              <View style={{ flexDirection: 'row', gap: 18 }}>
                <Link label="Change time" disabled={props.disabled} onPress={() => props.onChangeTime(row.key)} />
                {row.key === 'weekly' ? <Link label="Change day" disabled={props.disabled} onPress={props.onChangeDay} /> : null}
              </View>
            ) : <View style={{ height: 8 }} />}
          </View>
        ))}
      </Surface>}
      {props.remindersNote ? null : props.notices.map((notice) => (
        <View key={notice.text ?? notice.action?.label} style={{ marginTop: 10, marginHorizontal: 3 }}>
          {notice.text ? <Text tone={notice.tone} accessibilityLiveRegion="polite">{notice.text}</Text> : null}
          {notice.action ? <Link label={notice.action.label} disabled={false} onPress={notice.action.onPress} /> : null}
        </View>
      ))}
      <SectionTitle title="Appearance" />
      <Segmented label="Appearance" value={props.appearance} onChange={props.onAppearance}
        options={[{ value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }, { value: 'system', label: 'Match device' }]} />
      {props.extra}
      {props.version ? <Text tone="muted" style={{ textAlign: 'center', marginTop: 24 }}>{`Dawnage ${props.version}`}</Text> : null}
    </View>
  );
}

/** The design's permission sheet, shown before the OS prompt. */
export function ReminderPermissionSheet({ visible, onAllow, onClose }: { visible: boolean; onAllow: () => void; onClose: () => void }) {
  const { colors } = useDesignTheme();
  return (
    <DesignSheet visible={visible} onClose={onClose} title="Turn on reminders?">
      <View style={{ width: 54, height: 54, borderRadius: 27, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.soft, marginBottom: 12 }}>
        <Icon name="bell" size={24} color={colors.brandInk} />
      </View>
      <Text tone="muted" style={{ marginBottom: 16 }}>Allow Dawnage to keep your daily and weekly check-ins on track.</Text>
      <PillButton label="Turn on reminders" onPress={onAllow} testID="reminders-allow" />
      <Pressable onPress={onClose} accessibilityRole="button" style={{ minHeight: 44, alignItems: 'center', justifyContent: 'center', marginTop: 4 }}>
        <Text variant="bodyStrong" tone="muted">Not now</Text>
      </Pressable>
    </DesignSheet>
  );
}

/** v1's "Which day?" choices. */
export function ReminderDaySheet({ visible, days, selected, onSelect, onClose }: { visible: boolean; days: string[]; selected: number; onSelect: (weekday: number) => void; onClose: () => void }) {
  const { colors } = useDesignTheme();
  return (
    <DesignSheet visible={visible} onClose={onClose} title="Which day?">
      {days.map((day, index) => {
        const isSelected = selected === index + 1;
        return (
          <Pressable key={day} onPress={() => onSelect(index + 1)} accessibilityRole="radio" accessibilityState={{ selected: isSelected }}
            style={{ minHeight: 48, flexDirection: 'row', alignItems: 'center', borderTopWidth: index ? 1 : 0, borderTopColor: colors.line }}>
            <Text style={{ flex: 1 }}>{day}</Text>
            {isSelected ? <Icon name="check" size={18} /> : null}
          </Pressable>
        );
      })}
    </DesignSheet>
  );
}
