import { useLocalSearchParams, useRouter } from 'expo-router';
import { useRef, useState, type ReactNode } from 'react';
import type { ScrollView } from 'react-native';
import { useWindowDimensions, View } from 'react-native';

import { DesignScreen, Icon, PillButton, Skeleton, StateCard, SubpageHeading, Surface, Text, useDesignTheme } from '@/design';
import { useAuth } from '@/contexts/AuthContext';
import { useHomeDate } from '@/features/home/useHomeDate';
import { useCoach } from '@/hooks/useCoach';
import { format } from '@/lib/date-fns';
import { parseLocalDate } from '@/lib/dates';
import * as Haptics from '@/lib/haptics';
import { designRadius } from '@/theme/tokens';
import { painText, paceText, targetText, timeText, weekNow, weekRange, type PlannedRun, type RunningPlan } from '../../../../../shared/running-plan';
import { saveRun } from '../runOutbox';
import { effortFeel, findRun, lastOfType, loggedText, mayLog, runTitle } from '../running-model';
import { useRefreshWhileSeen } from '../useRefreshWhileSeen';
import { inputOf, useRunning, type Running, type ShownLog } from '../useRunning';
import { LogRunSheet } from './LogRunSheet';
import { CardTitle, FromCoach, LINE, RunButton, RunCardSurface, RunChip } from './parts';

const one = (param: string | string[] | undefined) => (Array.isArray(param) ? param[0] : param);
const day = (date: string, pattern: string) => format(parseLocalDate(date), pattern);

/** /(app)/run?plan=…&run=…: one run, planned or done. With log=1 it opens "Log run". */
export function RunScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ plan?: string | string[]; run?: string | string[]; log?: string | string[] }>();
  const running = useRunning();
  useRefreshWhileSeen(running.refresh);
  const toPlan = () => router.replace({ pathname: '/(app)/(tabs)/plans', params: { view: 'running' } });
  const back = () => (router.canGoBack() ? router.back() : toPlan());
  const page = (content: ReactNode) => <DesignScreen><SubpageHeading kicker="RUNNING PLAN" title="Run" onBack={back} />{content}</DesignScreen>;

  if (running.state === 'loading') return page(<><Skeleton height={170} radius="list" /><Skeleton height={130} radius="list" /></>);
  if (running.state === 'error') return page(<StateCard icon="run" title="Your running plan didn’t load" message="Your runs are safe. Try again to see them." actionLabel="Try again" onAction={running.refresh} />);
  const plan = [running.plan, ...running.earlier].find((each) => each?.id === one(params.plan)) ?? null;
  const id = one(params.run) ?? '';
  return <Run key={id} plan={plan} id={id} logs={running.logs} replies={running.replies} asksToLog={one(params.log) === '1'} onBack={back}
    missing={page(<StateCard kind="local" icon="run" title="This run isn’t in your plan" message="Your coach may have changed the plan." actionLabel="See your plan" onAction={toPlan} />)} />;
}

function Run({ plan, id, logs, replies, asksToLog, onBack, missing }: Pick<Running, 'plan' | 'logs' | 'replies'> & { id: string; asksToLog: boolean; onBack: () => void; missing: ReactNode }) {
  const { user } = useAuth();
  const { data: coach } = useCoach();
  const today = useHomeDate();
  const scroll = useRef<ScrollView>(null);
  const run = plan && findRun(plan, id, logs, replies, today);
  const [sheet, setSheet] = useState({ open: Boolean(asksToLog && plan && run && !run.item.log && mayLog(plan, run.item.week, today)), times: 0 });
  const [saved, setSaved] = useState(false);
  // The coach may take the run, or the plan, away while the client is typing. What they type must stay.
  const last = useRef<{ plan: RunningPlan; run: NonNullable<typeof run> } | null>(null);
  if (plan && run) last.current = { plan, run };
  const shown = plan && run ? { plan, run } : sheet.open ? last.current : null;
  if (!shown) return missing;

  const { item, number, week } = shown.run;
  const { log, reply } = item;
  const loggable = !log && mayLog(shown.plan, item.week, today);
  const openSheet = () => setSheet(({ times }) => ({ open: true, times: times + 1 }));
  const onSaved = () => {
    setSaved(true);
    setSheet((before) => ({ ...before, open: false }));
    scroll.current?.scrollTo({ y: 0, animated: false });
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
  };
  const coachName = coach?.kind === 'assigned' ? coach.coach.full_name : null;
  const kicker = number === null ? day(item.date, 'EEEE d MMM') : `Run ${number} · ${day(item.date, 'EEEE d MMM')}`;

  return (
    <>
      <DesignScreen scrollRef={scroll} footer={saved && log ? <PillButton variant="brand" label="Done" onPress={onBack} /> : loggable ? <PillButton variant="brand" label="Log this run" onPress={openSheet} testID="log-this-run" /> : undefined}>
        {saved && log ? <SavedHeading log={log} /> : <SubpageHeading kicker={kicker} title={runTitle((log?.planned ?? item.run).type)} onBack={onBack} />}
        {log ? (
          <>
            <Delivery log={log} onRetry={() => { if (user) void saveRun(user.id, inputOf(log)); }} />
            <Done log={log} gone={Boolean(item.gone)} onEdit={openSheet} />
            <RunCardSurface><CardTitle>{`Runs ${week.done} of ${week.planned} ${item.week === weekNow(shown.plan, today) && shown.plan.status === 'active' ? 'this week' : `in week ${item.week}`}`}</CardTitle></RunCardSurface>
            {reply ? <FromCoach name={coachName} kicker="Coach feedback" body={reply} /> : log.delivery === 'blocked' ? null : <RunCardSurface><CardTitle>Coach feedback</CardTitle><Text style={{ ...LINE, marginTop: 5 }}>Your coach will see this run.</Text></RunCardSurface>}
          </>
        ) : (
          <>
            {loggable ? null : (
              <Text tone="muted" style={{ ...LINE, marginBottom: 14 }}>{shown.plan.status === 'ended' ? 'Your coach ended this plan.' : `You can log this run from ${day(weekRange(shown.plan.first_monday, item.week).from, 'EEEE d MMMM')}.`}</Text>
            )}
            <Planned run={item.run} coachName={coachName} last={lastOfType(logs, item.run)} />
          </>
        )}
      </DesignScreen>
      <LogRunSheet key={sheet.times} visible={sheet.open} plan={shown.plan} item={item} number={number} today={today} onClose={() => setSheet((before) => ({ ...before, open: false }))} onSaved={onSaved} />
    </>
  );
}

function SavedHeading({ log }: { log: ShownLog }) {
  const { colors } = useDesignTheme();
  const refused = log.delivery === 'blocked';
  const easy = log.pain === 'none' && log.planned.effort !== null && log.effort <= log.planned.effort;
  return (
    <View accessibilityLiveRegion="polite" style={{ marginBottom: 18 }}>
      <View style={{ width: 54, height: 54, borderRadius: designRadius.pill, backgroundColor: colors.soft, alignItems: 'center', justifyContent: 'center', marginBottom: 12 }}><Icon name={refused ? 'clock' : 'check'} size={28} color={colors.brandInk} /></View>
      <Text variant="kicker" tone="brandInk">{refused ? 'Not sent yet' : 'Run logged'}</Text>
      <Text variant="headline" accessibilityRole="header" style={{ marginTop: 4 }}>{refused ? 'Kept on this phone.' : easy ? 'Nice and easy.' : 'Run recorded.'}</Text>
      {refused || log.pain === 'none' ? null : <Text style={{ ...LINE, marginTop: 6 }}>Your coach will see that it hurt.</Text>}
    </View>
  );
}

function Delivery({ log, onRetry }: { log: ShownLog; onRetry: () => void }) {
  if (log.delivery === 'synced') return null;
  return (
    <RunCardSurface>
      {log.delivery === 'queued' ? <Text tone="brandInk" accessibilityLiveRegion="polite" style={LINE}>Saved on this phone. It will be sent when you’re online.</Text> : (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
          <Text tone="danger" accessibilityLiveRegion="polite" style={{ ...LINE, flexShrink: 1 }}>This run couldn’t be sent.</Text>
          <RunButton label="Try again" onPress={onRetry} />
        </View>
      )}
    </RunCardSurface>
  );
}

/** What was planned beside what was done, from the run's own copy of the plan. */
function Done({ log, gone, onEdit }: { log: ShownLog; gone: boolean; onEdit: () => void }) {
  const { planned } = log;
  const pain = painText(log);
  return (
    <>
      <RunCardSurface>
        <CardTitle>Planned and done</CardTitle>
        <View style={{ marginTop: 2, marginBottom: 8 }}>
          <Text tone="muted" style={LINE}>{day(log.date, 'EEEE d MMMM')}</Text>
          {gone ? <Text tone="muted" style={LINE}>Not in the plan any more</Text> : null}
        </View>
        <Row name="Time" planned={planned.minutes === null ? null : timeText(planned.minutes * 60)} value={timeText(log.duration_seconds)} />
        <Row name="Distance" planned={planned.km === null ? null : `${planned.km} km`} value={`${log.distance_km} km`} />
        <Row name="Pace" value={paceText(log.distance_km, log.duration_seconds) ?? '–'} />
        {log.average_heart_rate === null ? null : <Row name="Average heart rate" value={`${log.average_heart_rate} bpm`} />}
        {planned.intensity ? <Row name="Planned intensity" value={planned.intensity} /> : null}
        <Row name="Effort" planned={planned.effort === null ? null : String(planned.effort)} value={String(log.effort)} />
        {log.effort === planned.effort || pain ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
            {log.effort === planned.effort ? <RunChip label="Right on target" tone="success" /> : null}
            {pain ? <RunChip label="Pain reported" tone="danger" /> : null}
          </View>
        ) : null}
        {pain ? <Text style={{ ...LINE, marginTop: 8 }}>{pain}</Text> : null}
        <View style={{ alignSelf: 'flex-end', marginTop: 4, marginBottom: -6 }}><RunButton label="Edit run" onPress={onEdit} /></View>
      </RunCardSurface>
      {log.notes ? <RunCardSurface><CardTitle>Your notes</CardTitle><Text style={{ ...LINE, marginTop: 5 }}>{log.notes}</Text></RunCardSurface> : null}
    </>
  );
}

function Planned({ run, coachName, last }: { run: PlannedRun; coachName: string | null; last: ShownLog | null }) {
  return (
    <>
      <RunCardSurface>
        <Row first name="Workout" value={run.type} />
        <Row name={run.minutes === null ? 'Distance' : 'Time'} value={targetText(run)} />
        {run.intensity ? <Row name="Intensity" value={run.intensity} /> : null}
      </RunCardSurface>
      {run.effort === null ? null : <TargetEffort effort={run.effort} />}
      {run.note?.trim() ? <FromCoach name={coachName} kicker="Coach note" body={run.note.trim()} /> : null}
      {last ? (
        <RunCardSurface>
          <CardTitle>Last time</CardTitle>
          <Text tone="muted" style={{ ...LINE, marginTop: 4 }}>{day(last.date, 'EEE d MMM')}</Text>
          <Text variant="bodyStrong" style={{ ...LINE, marginTop: 2 }}>{loggedText(last)}</Text>
        </RunCardSurface>
      ) : null}
      {run.type === 'Zone 2' ? (
        <Surface variant="sunken" radius="list" style={{ paddingVertical: 14, paddingHorizontal: 16, marginBottom: 12 }}>
          <CardTitle>What is Zone 2?</CardTitle>
          <Text style={{ ...LINE, marginTop: 5 }}>Easy, steady running. Keep your breathing calm enough to chat. Walk briefly if you need to stay easy.</Text>
        </Surface>
      ) : null}
    </>
  );
}

const BANDS = [['Very easy', '1–2'], ['Easy', '3–4'], ['Moderate', '5–6'], ['Hard', '7–8'], ['Max', '9–10']];

function TargetEffort({ effort }: { effort: number }) {
  const { colors, shadow } = useDesignTheme();
  // Five equal columns are too narrow for the words on the smallest phones.
  const equal = useWindowDimensions().width >= 360;
  return (
    <RunCardSurface>
      <View accessible accessibilityLabel={`Target effort: ${effort} of 10. ${effortFeel(effort)}`}>
        <CardTitle>{`Target effort ${effort} of 10`}</CardTitle>
        <Text tone="muted" style={{ ...LINE, marginTop: 4 }}>{effortFeel(effort)}</Text>
        <View style={{ flexDirection: 'row', gap: 4, marginTop: 12 }}>
          {Array.from({ length: 10 }, (_, index) => <View key={index} style={{ flex: 1, height: 9, borderRadius: designRadius.pill, backgroundColor: index < effort ? colors.brand : colors.sunken, boxShadow: index < effort ? undefined : shadow.inset }} />)}
        </View>
        <View style={{ flexDirection: 'row', gap: 4, marginTop: 9 }}>
          {BANDS.map(([name, range]) => (
            <View key={name} style={{ flexGrow: 1, flexShrink: 1, flexBasis: equal ? 0 : 'auto', alignItems: 'center' }}>
              <Text tone="muted" numberOfLines={1} maxFontSizeMultiplier={1} style={{ fontSize: 11 }}>{name}</Text>
              <Text variant="bodyStrong" maxFontSizeMultiplier={1.2}>{range}</Text>
            </View>
          ))}
        </View>
      </View>
    </RunCardSurface>
  );
}

function Row({ name, value, planned = null, first = false }: { name: string; value: string; planned?: string | null; first?: boolean }) {
  const { colors } = useDesignTheme();
  return (
    <View accessible accessibilityLabel={planned === null ? `${name}: ${value}` : `${name}: planned ${planned}, done ${value}`}
      style={{ minHeight: 42, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: 12, paddingVertical: 8, borderTopWidth: first ? 0 : 1, borderTopColor: colors.line }}>
      <Text tone="muted" style={LINE}>{name}</Text>
      <Text variant="bodyStrong" style={{ ...LINE, flexShrink: 1, textAlign: 'right' }}>{planned === null ? value : `${planned} → ${value}`}</Text>
    </View>
  );
}
