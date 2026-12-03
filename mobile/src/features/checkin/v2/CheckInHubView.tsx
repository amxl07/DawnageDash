import type { ReactNode } from 'react';
import { Pressable, View } from 'react-native';

import { Icon, ListGroup, ListRow, PageHeading, PillButton, ProgressTrack, SectionTitle, Skeleton, StateCard, Surface, Text, useDesignTheme } from '@/design';
import { CHECK_IN_QUESTIONS, selectedChoice } from './checkin-questions';
import { CheckInCalendar, type CheckInCalendarProps } from './CheckInCalendar';

export type HubState =
  | { kind: 'loading' }
  | { kind: 'start' }
  | { kind: 'resume'; answered: number; total: number }
  | { kind: 'recorded'; dayNumber: number | null; pending: 'queued' | 'blocked' | null };

export type PastDay = { date: string; title: string; detail: string; status: 'synced' | 'queued' | 'blocked' };

export type CheckInHubViewProps = {
  dateLabel: string;
  state: HubState;
  earlierDraft: { label: string; onOpen: () => void } | null;
  localError: { onRetry: () => void } | null;
  historyUnavailable: boolean;
  week: { letter: string; date: number; done: boolean; today: boolean }[];
  calendar: CheckInCalendarProps;
  pastDays: PastDay[];
  onStart: () => void;
  onEdit: () => void;
  onSession: () => void;
  onOpen: (date: string) => void;
};

const STATUS: Record<PastDay['status'], string> = { synced: 'Synced', queued: 'Saved here', blocked: 'Needs attention' };

/** "Steady energy · 72.6 kg": an older 1–10 energy shows its nearest word (decision 3). */
export function pastDayDetail(row: { energy_level: number | null; morning_weight: number | string | null }): string {
  const energy = CHECK_IN_QUESTIONS[0];
  const index = selectedChoice(energy, row.energy_level);
  const weight = row.morning_weight === null || row.morning_weight === '' ? NaN : Number(row.morning_weight);
  const parts = [index >= 0 ? `${energy.choices[index].label} energy` : null, Number.isFinite(weight) ? `${weight.toFixed(1)} kg` : null].filter(Boolean);
  return parts.length ? parts.join(' · ') : 'Saved check-in';
}

function Mark({ size }: { size: number }) {
  const { colors } = useDesignTheme();
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: colors.ink, alignItems: 'center', justifyContent: 'center' }}>
      <Icon name="check" size={Math.round(size * 0.47)} color={colors.canvas} />
    </View>
  );
}

function DayPill({ day }: { day: number }) {
  return (
    <Surface variant="raised" radius="pill" style={{ alignSelf: 'center', minHeight: 28, paddingHorizontal: 13, justifyContent: 'center' }}>
      <Text tone="muted">{`Day ${day}`}</Text>
    </Surface>
  );
}

export function Link({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={{ minHeight: 44, alignItems: 'center', justifyContent: 'center' }}>
      <Text variant="bodyStrong" tone="brandInk">{label}</Text>
    </Pressable>
  );
}

/** The recorded day (inventory §1.4 "Submitted / summary"): shared by the hub and the editor's done view. */
export function RecordedSummary({ title, message, dayNumber, week, blocked, celebrate = false, children }: {
  title: string; message: string; dayNumber: number | null; week: CheckInHubViewProps['week'] | null; blocked: (() => void) | null; celebrate?: boolean; children: ReactNode;
}) {
  const { colors } = useDesignTheme();
  const done = week?.filter((day) => day.done).length ?? 0;
  return (
    <View style={{ alignItems: 'center' }} testID="checkin-receipt">
      {blocked ? (
        <View style={{ alignSelf: 'stretch' }}>
          <StateCard kind="local" icon="bell" title="Your record needs attention" message="Your values are kept on this phone. Open it to review and retry." actionLabel="Review" onAction={blocked} />
        </View>
      ) : null}
      <View style={{ marginTop: 10, marginBottom: 13, borderRadius: 34, boxShadow: celebrate ? `0 0 0 10px ${colors.soft}` : undefined }}><Mark size={68} /></View>
      {dayNumber ? <DayPill day={dayNumber} /> : null}
      <Text variant="title" accessibilityRole="header" style={{ marginTop: 12, textAlign: 'center' }}>{title}</Text>
      <Text tone="muted" style={{ textAlign: 'center', marginTop: 6, maxWidth: 290 }}>{message}</Text>
      {week ? (
        <Surface variant="raised" style={{ padding: 18, marginTop: 18, alignSelf: 'stretch' }}>
          <View style={{ flexDirection: 'row', gap: 6 }}>
            {week.map((day, index) => (
              <View key={index} style={{ flex: 1, alignItems: 'center', gap: 6 }} accessible accessibilityLabel={`${day.date}, ${day.done ? 'checked in' : day.today ? 'today' : 'no check-in'}`}>
                <Text tone="muted">{day.letter}</Text>
                <View style={{ width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center',
                  backgroundColor: day.done ? (day.today ? colors.brandFill : colors.ink) : colors.sunken }}>
                  {day.done ? <Icon name="check" size={11} color={day.today ? colors.onBrandFill : colors.canvas} /> : <Text tone="muted">{day.date}</Text>}
                </View>
              </View>
            ))}
          </View>
          <Text variant="value" style={{ marginTop: 14, fontSize: 21 }}>{`${done} `}<Text tone="muted">of 7 days this week</Text></Text>
        </Surface>
      ) : null}
      <View style={{ alignSelf: 'stretch', marginTop: 17, gap: 9 }}>{children}</View>
    </View>
  );
}

function Today({ props }: { props: CheckInHubViewProps }) {
  const { state } = props;
  if (state.kind === 'loading') return <><Skeleton height={190} /><Skeleton height={60} /></>;
  if (state.kind === 'resume') {
    return (
      <View style={{ alignItems: 'center' }}>
        <Text tone="muted" style={{ marginTop: 20, marginBottom: 7 }}>{props.dateLabel}</Text>
        <Text variant="headline" accessibilityRole="header" style={{ textAlign: 'center' }}>{'Continue where\nyou left off.'}</Text>
        <Text tone="muted" style={{ marginTop: 9, marginBottom: 24 }}>Your answers are saved on this device.</Text>
        <Surface variant="raised" style={{ padding: 24, alignSelf: 'stretch' }}>
          <View style={{ marginBottom: 23 }}><Mark size={50} /></View>
          <Text variant="kicker" tone="brandInk">Daily check-in</Text>
          <Text variant="section" style={{ fontSize: 20, marginTop: 4 }}>{`${state.answered} of ${state.total} answered`}</Text>
          <Text tone="muted">Your next answer is ready when you are.</Text>
          <View style={{ marginVertical: 20 }}><ProgressTrack size="card" value={state.total ? state.answered / state.total : 0} accessibilityLabel={`${state.answered} of ${state.total} answered`} /></View>
          <PillButton label="Continue check-in" onPress={props.onStart} testID="checkin-start" />
        </Surface>
      </View>
    );
  }
  if (state.kind === 'recorded') {
    return (
      <RecordedSummary
        title={state.pending === 'blocked' ? 'Today is saved on this phone.' : 'Today is recorded.'}
        message={state.pending === 'blocked' ? 'It hasn’t reached your coach yet.'
          : state.pending === 'queued' ? 'Saved on this device. It sends when you’re back online.' : 'Your check-in is ready for your coach.'}
        dayNumber={state.dayNumber}
        week={props.week}
        blocked={state.pending === 'blocked' ? props.onStart : null}
      >
        <PillButton label="Start today’s session" variant="secondary" onPress={props.onSession} />
        <Link label="Edit today’s check-in" onPress={props.onEdit} />
      </RecordedSummary>
    );
  }
  return (
    <Surface variant="raised" style={{ padding: 24, gap: 6 }}>
      <Text variant="kicker" tone="brandInk">{props.dateLabel}</Text>
      <Text variant="section">Today’s check-in</Text>
      <Text tone="muted" style={{ marginBottom: 14 }}>A quick, honest picture for you and your coach. About a minute.</Text>
      <PillButton label="Check in for today" onPress={props.onStart} testID="checkin-start" />
    </Surface>
  );
}

/** Decision 15: the Check In hub (today, resume, recorded) and history (inventory §1.4 Resume/Summary, §1.5). */
export function CheckInHubView(props: CheckInHubViewProps) {
  return (
    <View>
      <PageHeading kicker="Your day" title="Check In" />
      <Today props={props} />
      {props.earlierDraft ? (
        <Surface variant="sunken" style={{ padding: 18, marginTop: 12, gap: 6 }}>
          <Text variant="bodyStrong">An earlier draft</Text>
          <Text tone="muted">{`Your check-in for ${props.earlierDraft.label} is saved on this device.`}</Text>
          <Link label="Continue saved draft" onPress={props.earlierDraft.onOpen} />
        </Surface>
      ) : null}
      {props.localError ? <StateCard kind="local" icon="clock" title="Saved records are unavailable" message="Retry before starting another check-in to recover any unfinished draft." actionLabel="Retry" onAction={props.localError.onRetry} /> : null}
      <SectionTitle title="Check-in history" />
      <CheckInCalendar {...props.calendar} />
      {props.historyUnavailable ? <Text tone="muted" style={{ marginTop: 10 }}>Recent synced records are unavailable. You can still open a day to recover its local record.</Text> : null}
      {props.pastDays.length ? (
        <>
          <SectionTitle title="Past days" />
          <ListGroup>
            {props.pastDays.map((day, index) => (
              <ListRow key={day.date} title={day.title} subtitle={`${day.detail} · ${STATUS[day.status]}`} divider={index > 0} onPress={() => props.onOpen(day.date)} />
            ))}
          </ListGroup>
        </>
      ) : null}
    </View>
  );
}
