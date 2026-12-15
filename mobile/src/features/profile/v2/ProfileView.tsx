import { BottomSheetTextInput } from '@gorhom/bottom-sheet';
import { Pressable, View } from 'react-native';

import { DesignSheet, Icon, PillButton, SectionTitle, Skeleton, StateCard, SubpageHeading, Surface, Text, useDesignTheme } from '@/design';
import { designRadius, designType } from '@/theme/tokens';
import { fieldFont } from '@/design/fieldFont';

export type ProfileRow = { key: string; label: string; value: string; onPress?: () => void; hint?: string };
export type ProfileViewProps = {
  basics: ProfileRow[];
  assessment: ProfileRow[];
  program: { start: string; end: string | null } | null;
  /** "4 of 10 sections completed"; null while it loads or can't be read. */
  assessmentProgress: string | null;
  notice: { text: string; action?: { label: string; onPress: () => void } } | null;
  disabled: boolean;
  onAssessment: () => void;
  onSignOut: () => void;
  onBack: () => void;
};

function Group({ rows, disabled }: { rows: ProfileRow[]; disabled: boolean }) {
  const { colors } = useDesignTheme();
  return (
    <Surface variant="raised" radius="list" style={{ overflow: 'hidden' }}>
      {rows.map((row, index) => {
        const locked = !row.onPress || disabled;
        return (
          <Pressable key={row.key} onPress={row.onPress} disabled={locked} accessibilityRole={row.onPress ? 'button' : undefined}
            accessibilityLabel={`${row.label}, ${row.value || 'Not set'}${row.hint ? `. ${row.hint}` : ''}`} accessibilityState={row.onPress ? { disabled: locked } : undefined}
            style={({ pressed }) => ({ minHeight: 68, flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 11, paddingHorizontal: 15,
              borderTopWidth: index ? 1 : 0, borderTopColor: colors.line, opacity: pressed ? 0.7 : 1 })}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text variant="bodyStrong">{row.label}</Text>
              <Text tone={row.value ? 'ink' : 'muted'} numberOfLines={2}>{row.value || 'Not set'}</Text>
              {row.hint ? <Text tone="muted">{row.hint}</Text> : null}
            </View>
            {row.onPress ? <Icon name="arrow" size={18} color={locked ? colors.muted : undefined} /> : null}
          </Pressable>
        );
      })}
    </Surface>
  );
}

export function ProfileLoading({ onBack }: { onBack: () => void }) {
  return (
    <View testID="profile-loading" accessible accessibilityRole="progressbar" accessibilityLabel="Loading your profile" accessibilityState={{ busy: true }}>
      <SubpageHeading kicker="ACCOUNT" title="Profile" onBack={onBack} />
      <View style={{ gap: 12 }}><Skeleton height={340} radius="list" /><Skeleton height={340} radius="list" /></View>
    </View>
  );
}

export function ProfileLoadError({ onRetry, onBack }: { onRetry: () => void; onBack: () => void }) {
  return (
    <View>
      <SubpageHeading kicker="ACCOUNT" title="Profile" onBack={onBack} />
      <StateCard icon="user" title="Couldn't load your profile" message="Your saved details have not been changed. Check your connection and retry." actionLabel="Retry" onAction={onRetry} />
    </View>
  );
}

/** Inventory §1.14 Profile (Phase 5c Rulings 9–12). Props only. */
export function ProfileView(props: ProfileViewProps) {
  const { colors, shadow } = useDesignTheme();
  return (
    <View>
      <SubpageHeading kicker="ACCOUNT" title="Profile" onBack={props.onBack} />
      {props.notice ? (
        <View style={{ marginBottom: 6, marginHorizontal: 3 }}>
          <Text tone="danger" accessibilityRole="alert" accessibilityLiveRegion="polite">{props.notice.text}</Text>
          {props.notice.action ? (
            <Pressable onPress={props.notice.action.onPress} accessibilityRole="button" style={{ minHeight: 44, justifyContent: 'center' }}>
              <Text variant="bodyStrong" tone="brandInk">{props.notice.action.label}</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
      <SectionTitle title="Basic details" />
      <Group rows={props.basics} disabled={props.disabled} />
      <SectionTitle title="Assessment" />
      <Group rows={props.assessment} disabled={props.disabled} />
      <Pressable onPress={props.onAssessment} accessibilityRole="button" testID="profile-assessment"
        accessibilityLabel={`Coaching assessment${props.assessmentProgress ? `, ${props.assessmentProgress}` : ''}`}
        style={({ pressed }) => ({ marginTop: 9, minHeight: 68, borderRadius: designRadius.tile, backgroundColor: colors.soft, flexDirection: 'row', alignItems: 'center', gap: 12, padding: 13, opacity: pressed ? 0.7 : 1 })}>
        <View style={{ width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.raised, boxShadow: shadow.raised }}>
          <Icon name="clipboard" size={18} color={colors.brandInk} />
        </View>
        <View style={{ flex: 1 }}>
          <Text variant="bodyStrong">Coaching assessment</Text>
          {props.assessmentProgress ? <Text tone="muted">{props.assessmentProgress}</Text> : null}
        </View>
        <Icon name="arrow" size={18} />
      </Pressable>
      {props.program ? (
        <>
          <SectionTitle title="Program" />
          <Group disabled rows={[
            { key: 'start', label: 'Start', value: props.program.start },
            ...(props.program.end ? [{ key: 'end', label: 'End', value: props.program.end }] : []),
          ]} />
        </>
      ) : null}
      <Pressable onPress={props.onSignOut} accessibilityRole="button" testID="profile-sign-out"
        style={({ pressed }) => ({ height: 52, marginTop: 25, marginBottom: 25, borderRadius: designRadius.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.raised, boxShadow: shadow.raised, opacity: pressed ? 0.7 : 1 })}>
        <Text variant="bodyStrong" tone="danger">Sign out</Text>
      </Pressable>
    </View>
  );
}

/** "Edit {field}": one input, Save. Errors from v1's save pipeline stay here; Save retries. */
export function ProfileEditSheet({ field, value, multiline, keyboardType, error, saving, onChange, onSave, onClose }: {
  field: string | null; value: string; multiline?: boolean; keyboardType?: 'default' | 'phone-pad'; error: string | null; saving: boolean;
  onChange: (value: string) => void; onSave: () => void; onClose: () => void;
}) {
  const { colors, shadow } = useDesignTheme();
  return (
    <DesignSheet visible={field !== null} onClose={onClose} dismissible={!saving} title={field ? `Edit ${field.toLowerCase()}` : ''}>
      <Text variant="bodyStrong" style={{ marginHorizontal: 3, marginBottom: 8 }}>{field ?? ''}</Text>
      <BottomSheetTextInput value={value} onChangeText={onChange} editable={!saving} accessibilityLabel={field ?? undefined} multiline={multiline}
        keyboardType={keyboardType ?? 'default'} autoCapitalize={field === 'Full name' ? 'words' : 'sentences'} textAlignVertical={multiline ? 'top' : 'center'}
        style={fieldFont({ ...designType.input, fontSize: 12, color: colors.ink, minHeight: multiline ? 112 : 56, borderRadius: designRadius.input, backgroundColor: colors.sunken,
          boxShadow: shadow.inset, paddingHorizontal: 16, paddingVertical: multiline ? 14 : 0, marginBottom: 14 })} />
      {error ? <Text tone="danger" accessibilityRole="alert" accessibilityLiveRegion="polite" style={{ marginBottom: 12 }}>{error}</Text> : null}
      <PillButton label={saving ? 'Saving…' : error ? 'Retry' : 'Save'} disabled={saving} onPress={onSave} testID="profile-edit-save" />
    </DesignSheet>
  );
}

export function SignOutSheet({ visible, onConfirm, onClose }: { visible: boolean; onConfirm: () => void; onClose: () => void }) {
  return (
    <DesignSheet visible={visible} onClose={onClose} title="Sign out?">
      <Text tone="muted" style={{ marginBottom: 16 }}>Your saved drafts will stay on this device.</Text>
      <PillButton label="Sign out" onPress={onConfirm} testID="profile-sign-out-confirm" />
      <Pressable onPress={onClose} accessibilityRole="button" style={{ minHeight: 44, alignItems: 'center', justifyContent: 'center', marginTop: 4 }}>
        <Text variant="bodyStrong" tone="muted">Cancel</Text>
      </Pressable>
    </DesignSheet>
  );
}
