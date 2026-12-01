import { Pressable, View } from 'react-native';

import { Avatar, ListGroup, ListRow, PillButton, StatusPill, Text, useDesignTheme, type IconName } from '@/design';

export type YouRoute = 'weekly-feedback' | 'measurements' | 'media' | 'profile' | 'settings';

export type YouViewProps = {
  name: string | null;
  programLabel: string | null;
  coachAssigned: boolean;
  onOpen: (route: YouRoute) => void;
  onPrivacyPolicy: (() => void) | null;
  exporting: boolean;
  onExport: () => void;
  deleting: boolean;
  onSignOut: () => void;
  onDelete: () => void;
  version: string | null;
};

type Row = { title: string; subtitle: string; icon: IconName; route: YouRoute };
const COACHING: Row[] = [{ title: 'Weekly feedback', subtitle: 'Reflect on your week', icon: 'clipboard', route: 'weekly-feedback' }];
const PROGRESS: Row[] = [
  { title: 'Measurements', subtitle: 'Body measurements and trends', icon: 'chart', route: 'measurements' },
  { title: 'Progress photos', subtitle: 'Front, side and back', icon: 'camera', route: 'media' },
];
const ACCOUNT: Row[] = [
  { title: 'Profile', subtitle: 'Personal details', icon: 'user', route: 'profile' },
  { title: 'Settings', subtitle: 'Reminders and theme', icon: 'bell', route: 'settings' },
];

function Group({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={{ marginBottom: 24 }}>
      <Text variant="kicker" tone="muted" style={{ marginBottom: 9, marginLeft: 5 }}>{label}</Text>
      <ListGroup>{children}</ListGroup>
    </View>
  );
}

/** The prototype's You tab (inventory §1.9), keeping Privacy policy and Delete account, plus Export my data. */
export function YouView(props: YouViewProps) {
  const { colors } = useDesignTheme();
  const rows = (items: Row[]) => items.map((row, index) => (
    <ListRow key={row.route} title={row.title} subtitle={row.subtitle} icon={row.icon} divider={index > 0} onPress={() => props.onOpen(row.route)} />
  ));
  return (
    <View>
      <View style={{ alignItems: 'center', marginBottom: 32 }}>
        <Avatar name={props.name} size="large" />
        <Text variant="title" style={{ marginTop: 15, marginBottom: 5, textAlign: 'center' }}>{props.name?.trim() || 'Your account'}</Text>
        {props.programLabel ? <Text tone="muted" style={{ marginBottom: 12 }}>{props.programLabel}</Text> : null}
        {props.coachAssigned ? <View style={{ alignSelf: 'center' }}><StatusPill label="Coach assigned" /></View> : null}
      </View>
      <Group label="Coaching">{rows(COACHING)}</Group>
      <Group label="Progress">{rows(PROGRESS)}</Group>
      <Group label="Account">
        {rows(ACCOUNT)}
        <ListRow
          title="Export my data"
          subtitle={props.exporting ? 'Preparing your file…' : 'Download a copy of your records'}
          icon="download"
          divider
          busy={props.exporting}
          onPress={props.onExport}
        />
        {props.onPrivacyPolicy ? <ListRow title="Privacy policy" icon="list" divider onPress={props.onPrivacyPolicy} /> : null}
      </Group>
      <View style={{ marginTop: 4, gap: 8 }}>
        <PillButton label="Sign out" variant="secondary" onPress={props.onSignOut} />
        <Pressable
          onPress={props.onDelete}
          disabled={props.deleting}
          accessibilityRole="button"
          accessibilityLabel="Delete account"
          accessibilityState={{ disabled: props.deleting, busy: props.deleting }}
          style={({ pressed }) => ({ minHeight: 44, alignItems: 'center', justifyContent: 'center', opacity: props.deleting ? 0.5 : pressed ? 0.7 : 1 })}
        >
          <Text tone="brandInk">{props.deleting ? 'Deleting account…' : 'Delete account'}</Text>
        </Pressable>
      </View>
      {props.version ? <Text tone="muted" style={{ textAlign: 'center', margin: 18, color: colors.muted }}>{`Dawnage · Version ${props.version}`}</Text> : null}
    </View>
  );
}
