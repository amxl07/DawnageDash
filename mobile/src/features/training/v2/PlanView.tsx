import { Pressable, View } from 'react-native';

import { Icon, SectionTitle, Skeleton, StateCard, Surface, Text, useDesignTheme } from '@/design';
import { CoachAvatar } from '@/features/coach/CoachAvatar';
import { designRadius } from '@/theme/tokens';
import type { DayCardState } from '../plan-labels';

export type PlanDayItem = { key: string; number: number; title: string; meta: string; state: DayCardState; onOpen: () => void; onStart?: () => void };
export type PlanViewProps = {
  state: { kind: 'loading' } | { kind: 'empty' } | { kind: 'error'; title: string; message: string; onRetry: () => void } | { kind: 'ready' };
  refreshErrors: { title: string; message: string; onRetry: () => void }[];
  /** "Coach updated your plan 3 days ago", only after a coach change. */
  changedNote: string | null;
  templateNote: boolean;
  resume: { title: string; onPress: () => void } | null;
  days: PlanDayItem[];
  notes: { training: string | null; cardio: string | null; steps: string | null };
};

const STATE_WORDS: Record<DayCardState, string | null> = { done: 'logged this week', next: 'up next', active: 'in progress', later: 'later this week', preview: 'preview', unknown: null };

/** The prototype's Training Plan segment (inventory §1.6). */
export function PlanView({ state, refreshErrors, changedNote, templateNote, resume, days, notes }: PlanViewProps) {
  if (state.kind === 'loading') return <View><Skeleton height={118} radius="list" /><Skeleton height={118} radius="list" /><Skeleton height={118} radius="list" /></View>;
  if (state.kind === 'error') return <StateCard icon="training" title={state.title} message={state.message} actionLabel="Try again" onAction={state.onRetry} />;
  if (state.kind === 'empty') return <StateCard icon="training" title="Your plan comes next." message="Your training plan will appear here when it is assigned." />;
  return (
    <View>
      {refreshErrors.map((error) => <StateCard key={error.title} icon="training" title={error.title} message={error.message} actionLabel="Try again" onAction={error.onRetry} />)}
      {changedNote ? <Text tone="brandInk" style={{ marginBottom: 12 }}>{changedNote}</Text> : null}
      {templateNote ? <Text tone="muted" style={{ marginBottom: 12 }}>Preview these exercises. Your coach can assign a plan tailored to you before you start.</Text> : null}
      {resume ? <ResumeBanner title={resume.title} onPress={resume.onPress} /> : null}
      {days.length ? days.map((day) => <DayCard key={day.key} day={day} />)
        : <StateCard kind="local" icon="training" title="No sessions in this plan" message="Check with your coach for the session details." />}
      {notes.training || notes.cardio || notes.steps ? <CoachNotes notes={notes} /> : null}
    </View>
  );
}

function ResumeBanner({ title, onPress }: { title: string; onPress: () => void }) {
  const { colors } = useDesignTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`Continue your session, ${title}`}
      style={({ pressed }) => ({ minHeight: 74, borderRadius: designRadius.tile, backgroundColor: colors.soft, flexDirection: 'row', alignItems: 'center', gap: 11, padding: 12, marginBottom: 12, opacity: pressed ? 0.8 : 1 })}
    >
      <View style={{ width: 40, height: 40, borderRadius: designRadius.pill, backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' }}><Icon name="clock" size={20} color={colors.brandInk} /></View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text variant="kicker" tone="brandInk">Your session is still here</Text>
        <Text variant="list">{title}</Text>
      </View>
      <Icon name="arrow" size={20} color={colors.ink} />
    </Pressable>
  );
}

function NumberCircle({ number, state }: { number: number; state: DayCardState }) {
  const { colors } = useDesignTheme();
  if (state === 'done') {
    return <View style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: colors.ink, alignItems: 'center', justifyContent: 'center' }}><Icon name="check" size={17} color={colors.canvas} /></View>;
  }
  const strong = state === 'next' || state === 'active';
  // Small white text sits on brandFill, never on brand (decision 10).
  return (
    <View style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: strong ? colors.brandFill : colors.sunken, alignItems: 'center', justifyContent: 'center' }}>
      <Text variant="bodyStrong" tone={strong ? 'onBrandFill' : 'muted'}>{String(number)}</Text>
    </View>
  );
}

function DayCard({ day }: { day: PlanDayItem }) {
  const { colors } = useDesignTheme();
  const words = STATE_WORDS[day.state];
  const badge = day.state === 'next' ? 'Up next' : day.state === 'active' ? 'In progress' : null;
  return (
    <Surface variant="raised" radius="list" style={{ marginBottom: 12, overflow: 'hidden' }}>
      <Pressable
        onPress={day.onOpen}
        accessibilityRole="button"
        accessibilityLabel={`${day.title}, ${day.meta}${words ? `, ${words}` : ''}`}
        style={({ pressed }) => ({ minHeight: 74, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 15, opacity: pressed ? 0.8 : 1 })}
      >
        <NumberCircle number={day.number} state={day.state} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text variant="list">{day.title}</Text>
          <Text tone="muted">{day.meta}</Text>
          {badge ? (
            <View style={{ alignSelf: 'flex-start', minHeight: 24, borderRadius: designRadius.pill, backgroundColor: colors.soft, paddingHorizontal: 9, justifyContent: 'center', marginTop: 7 }}>
              <Text variant="bodyStrong" tone="brandInk">{badge}</Text>
            </View>
          ) : null}
        </View>
        <Icon name="arrow" size={17} color={colors.ink} />
      </Pressable>
      <DayFooter day={day} />
    </Surface>
  );
}

function DayFooter({ day }: { day: PlanDayItem }) {
  const { colors } = useDesignTheme();
  if (day.state === 'unknown') return null;
  const action = (day.state === 'next' || day.state === 'active') && day.onStart;
  return (
    <View style={{ minHeight: 44, borderTopWidth: 1, borderTopColor: colors.line, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', paddingVertical: 5, paddingHorizontal: 14, gap: 6 }}>
      {action ? (
        <Pressable
          onPress={day.onStart}
          accessibilityRole="button"
          accessibilityLabel={`${day.state === 'active' ? 'Continue' : 'Start'} Day ${day.number}`}
          hitSlop={6}
          style={({ pressed }) => ({ height: 36, minWidth: 80, borderRadius: designRadius.pill, backgroundColor: colors.ink, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16, opacity: pressed ? 0.8 : 1 })}
        >
          <Text variant="bodyStrong" style={{ color: colors.canvas }}>{day.state === 'active' ? 'Continue' : 'Start'}</Text>
        </Pressable>
      ) : day.state === 'done' ? (
        <><Icon name="check" size={13} color={colors.muted} /><Text tone="muted">Logged this week</Text></>
      ) : (
        <Text tone="muted">{day.state === 'preview' ? 'Preview' : 'Later this week'}</Text>
      )}
    </View>
  );
}

function CoachNotes({ notes }: { notes: PlanViewProps['notes'] }) {
  return (
    <>
      <SectionTitle title="Coach notes" />
      <Surface variant="raised" style={{ padding: 18, flexDirection: 'row', gap: 13, alignItems: 'flex-start' }}>
        <CoachAvatar size="small" opens />
        <View style={{ flex: 1, gap: 10 }}>
          {notes.training ? <Text>{notes.training}</Text> : null}
          {notes.cardio ? <View><Text variant="kicker" tone="muted">Cardio</Text><Text>{notes.cardio}</Text></View> : null}
          {notes.steps ? <View><Text variant="kicker" tone="muted">Steps</Text><Text>{notes.steps}</Text></View> : null}
        </View>
      </Surface>
    </>
  );
}
