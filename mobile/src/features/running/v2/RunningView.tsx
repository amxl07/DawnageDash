import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { Icon, ListGroup, ListRow, SectionTitle, Skeleton, StateCard, Text, useDesignTheme } from '@/design';
import { useAuth } from '@/contexts/AuthContext';
import { useHomeDate } from '@/features/home/useHomeDate';
import type { WeekSessions } from '@/features/training/week-sessions';
import { format } from '@/lib/date-fns';
import { parseLocalDate } from '@/lib/dates';
import { designRadius } from '@/theme/tokens';
import { weekFacts, weekRange, weeksShown, type RunningPlan } from '../../../../../shared/running-plan';
import { saveRun } from '../runOutbox';
import { dayRange, easyPaces, mayLog, planRange, planStands, planTotals, runToLog, weekItems, weekReached, type RunItem } from '../running-model';
import { inputOf, type Running, type ShownLog } from '../useRunning';
import { FasterCard } from './FasterCard';
import { CardTitle, FromCoach, LINE, RunButton, RunCardSurface } from './parts';
import { RunCard } from './RunCard';
import { WeekChips } from './WeekChips';
import { WeekStrip } from './WeekStrip';

type Props = {
  running: Running;
  /** The strength sessions of this week, as Home counts them; null while they aren't known. */
  sessions: WeekSessions | null;
  coachName: string | null;
  /** Another plan takes the place of this one: start at its top. */
  onJump?: () => void;
};

/** Training, Running: where the plan stands, its weeks, and the runs of the open week. */
export function RunningView({ running, sessions, coachName, onJump }: Props) {
  const today = useHomeDate();
  const [earlierId, setEarlierId] = useState<string | null>(null);
  if (running.state === 'error') return <StateCard icon="run" title="Your running plan didn’t load" message="Your runs are safe. Try again to see them." actionLabel="Try again" onAction={running.refresh} />;
  if (running.state !== 'ready' || !running.plan) return <View><Skeleton height={96} radius="list" /><Skeleton height={118} radius="list" /><Skeleton height={118} radius="list" /></View>;

  const earlier = running.earlier.find((each) => each.id === earlierId);
  const show = (id: string | null) => { setEarlierId(id); onJump?.(); };
  if (earlier) {
    return (
      <>
        <BackToPlan onPress={() => show(null)} />
        <Plan key={earlier.id} plan={earlier} running={running} sessions={null} coachName={coachName} today={today} />
      </>
    );
  }
  return (
    <>
      <NotSent logs={running.logs} />
      <Plan key={running.plan.id} plan={running.plan} running={running} sessions={sessions} coachName={coachName} today={today} />
      {running.earlier.length ? (
        <>
          <SectionTitle title="Earlier plans" />
          <ListGroup>
            {running.earlier.map((each, index) => <ListRow key={each.id} icon="run" title={planRange(each)} subtitle={planTotals(each, running.logs)} divider={index > 0} onPress={() => show(each.id)} />)}
          </ListGroup>
        </>
      ) : null}
    </>
  );
}

/** A run that was refused, whichever week it is in: the client thinks that their coach has it. One at a time, the oldest first. */
function NotSent({ logs }: { logs: ShownLog[] }) {
  const router = useRouter();
  const [first] = logs.filter((log) => log.delivery === 'blocked').sort((a, b) => a.date.localeCompare(b.date));
  if (!first) return null;
  return (
    <RunCardSurface>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
        <Text tone="danger" style={{ ...LINE, flexShrink: 1 }}>A run couldn’t be sent. It is kept on this phone.</Text>
        <RunButton label="View run" about={format(parseLocalDate(first.date), 'EEEE d MMMM')} onPress={() => router.push({ pathname: '/(app)/run', params: { plan: first.plan_id, run: first.run_id } })} />
      </View>
    </RunCardSurface>
  );
}

function BackToPlan({ onPress }: { onPress: () => void }) {
  const { colors } = useDesignTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel="Back to your plan" style={({ pressed }) => ({ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', marginBottom: 6, opacity: pressed ? 0.7 : 1 })}>
      <View style={{ transform: [{ rotate: '180deg' }] }}><Icon name="arrow" size={17} color={colors.brandInk} /></View>
      <Text variant="button" tone="brandInk">Back to your plan</Text>
    </Pressable>
  );
}

function Plan({ plan, running, sessions, coachName, today }: Pick<Props, 'running' | 'sessions' | 'coachName'> & { plan: RunningPlan; today: string }) {
  const router = useRouter();
  const { user } = useAuth();
  const { logs, replies } = running;
  const planned = plan.weeks.length;
  const weeks = weeksShown(plan, logs);
  const stands = planStands(plan, logs, today);
  const reached = weekReached(plan, today);
  const [chosen, setChosen] = useState<number | null>(null);
  const open = Math.min(chosen ?? Math.min(Math.max(reached, 1), planned), weeks.length);

  const itemsOf = (week: number) => weekItems(plan, week, logs, replies, today);
  const items = itemsOf(open);
  const isNow = stands.kind === 'running' && open === reached;
  const dates = dayRange(weekRange(plan.first_monday, open));
  const runs = `${items.length} ${items.length === 1 ? 'run' : 'runs'}`;
  const name = isNow ? 'This week' : stands.kind === 'running' ? `Week ${open}` : `Week ${open} · ${dates}`;
  const loggable = mayLog(plan, open, today);
  const first = loggable ? runToLog(items, today) : null;
  const note = weeks[open - 1]?.note?.trim();

  const goTo = (run: string, log = false) => router.push({ pathname: '/(app)/run', params: { plan: plan.id, run, ...(log ? { log: '1' } : {}) } });

  return (
    <>
      <Text variant="kicker" tone="brandInk">Running plan</Text>
      <Text variant="headline" accessibilityRole="header" style={{ marginTop: 4 }}>{stands.kind !== 'running' ? stands.title : open <= planned ? `Week ${open} of ${planned}` : `Week ${open}`}</Text>
      <Text tone="muted" style={{ ...LINE, marginTop: 5 }}>{stands.kind === 'running' ? `${dates} · ${runs}` : stands.detail}</Text>
      <Bar weeks={planned} reached={Math.min(reached, planned)} label={stands.kind === 'running' ? `Running plan, week ${reached} of ${planned}` : `Running plan. ${stands.title}`} />
      <WeekChips
        weeks={weeks.map((_, index) => {
          const own = itemsOf(index + 1);
          return { week: index + 1, current: stands.kind === 'running' && index + 1 === reached, done: own.filter((item) => item.log).length, planned: own.length };
        })}
        open={open}
        onOpen={setChosen}
      />
      <WeekStrip firstMonday={plan.first_monday} week={open} items={items} today={today} name={isNow ? 'this week' : `week ${open}`} />
      <Numbers title={name} items={items} sessions={isNow ? sessions : null} />
      {items.length ? items.map((item, index) => (
        <RunCard
          key={item.run.id}
          item={item}
          number={index + 1}
          log={!loggable || item.log ? null : item.run.id === first ? 'large' : 'text'}
          onOpen={() => goTo(item.run.id)}
          onLog={() => goTo(item.run.id, true)}
          onRetry={() => { if (item.log && user) void saveRun(user.id, inputOf(item.log)); }}
        />
      )) : <RunCardSurface><Text tone="muted" style={LINE}>No runs in this week.</Text></RunCardSurface>}
      {note ? <FromCoach name={coachName} kicker="Coach note" body={note} /> : null}
      <FasterCard paces={easyPaces(logs.filter((log) => log.plan_id === plan.id))} />
    </>
  );
}

/** One part for each week, filled up to where the plan is. */
function Bar({ weeks, reached, label }: { weeks: number; reached: number; label: string }) {
  const { colors, shadow } = useDesignTheme();
  return (
    <View accessible accessibilityRole="progressbar" accessibilityLabel={label} accessibilityValue={{ min: 0, max: weeks, now: reached }} style={{ flexDirection: 'row', gap: 3, marginVertical: 13 }}>
      {Array.from({ length: weeks }, (_, index) => <View key={index} style={{ flex: 1, height: 5, borderRadius: designRadius.pill, backgroundColor: index < reached ? colors.brand : colors.sunken, boxShadow: index < reached ? undefined : shadow.inset }} />)}
    </View>
  );
}

/** What was done in the week, from the logs. */
function Numbers({ title, items, sessions }: { title: string; items: RunItem[]; sessions: WeekSessions | null }) {
  const { colors } = useDesignTheme();
  const logs = items.flatMap((item) => item.log ?? []);
  const facts = weekFacts({ note: null, runs: items.map((item) => item.run) }, logs);
  const minutes = Math.round(logs.reduce((sum, log) => sum + log.duration_seconds, 0) / 60);
  const targets = new Set(items.map((item) => item.run.effort));
  const target = targets.size === 1 ? items[0].run.effort : null;
  return (
    <RunCardSurface>
      <CardTitle>{title}</CardTitle>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 10 }}>
        <Figure value={`${facts.done} of ${facts.planned}`} name={facts.planned === 1 ? 'Run' : 'Runs'} label={`Runs: ${facts.done} of ${facts.planned}`} />
        <Figure value={`${minutes} min`} name={`${facts.km} km`} label={`${minutes} minutes, ${facts.km} kilometres`} />
        <Figure wide value={facts.averageEffort === null ? '–' : `${facts.averageEffort}`} beside={target === null ? null : `(target ${target})`} name="Average effort"
          label={`Average effort: ${facts.averageEffort ?? 'none yet'}${target === null ? '' : `, target ${target}`}`} />
      </View>
      {sessions ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, borderTopWidth: 1, borderTopColor: colors.line, marginTop: 12, paddingTop: 11 }}>
          <Icon name="training" size={16} color={colors.ink} />
          <Text style={{ ...LINE, flexShrink: 1 }}>{`Strength ${sessions.done} of ${sessions.planned} this week`}</Text>
        </View>
      ) : null}
    </RunCardSurface>
  );
}

function Figure({ value, beside, name, label, wide = false }: { value: string; beside?: string | null; name: string; label: string; wide?: boolean }) {
  return (
    <View accessible accessibilityLabel={label} style={{ flexGrow: wide ? 1.5 : 1, flexBasis: wide ? 112 : 70 }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: 4 }}>
        <Text variant="button" style={{ fontSize: 15, lineHeight: 20 }}>{value}</Text>
        {beside ? <Text tone="muted">{beside}</Text> : null}
      </View>
      <Text tone="muted" style={{ marginTop: 2 }}>{name}</Text>
    </View>
  );
}
