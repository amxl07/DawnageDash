import { Pressable, View } from 'react-native';

import { Icon, PillButton, SectionTitle, Skeleton, StateCard, Surface, Text, useDesignTheme, type IconName } from '@/design';
import { initial } from '@/design/Avatar';
import { CoachAvatar } from '@/features/coach/CoachAvatar';
import { CoachLine } from '@/features/coach/CoachLine';
import { designRadius, designShadow } from '@/theme/tokens';
import type { LoggedMealType } from '../../../../../shared/meal-log';
import { MealsCard, type HomeMeals } from './MealsCard';

export type WeekDayState = 'done' | 'miss' | 'today' | 'future' | 'attention';

export type HomeViewProps = {
  state: { kind: 'loading' } | { kind: 'error'; onRetry: () => void } | { kind: 'ready' };
  dateLabel: string;
  greeting: string;
  firstName: string;
  dayNumber: number | null;
  goal: { done: number; planned: number } | null;
  action: { label: string; onPress: () => void } | null;
  attention: { title: string; message: string; onOpen: () => void } | null;
  /** Sections that couldn't load; the rest of Home still shows. */
  problems?: { title: string; onRetry: () => void }[];
  /** Today's meals, for a client with a meal plan. null also while something of them isn't known. */
  meals?: (HomeMeals & { onLog: (meal: LoggedMealType) => void }) | null;
  coach: { name: string; onDismiss: () => void; onOpen: () => void } | null;
  session: { title: string; detail: string; onStart: () => void } | null;
  /** The run planned for today, until it is logged. */
  run?: { type: string; target: string; onLog: () => void } | null;
  week: { label: string; short: string; date: number; state: WeekDayState }[];
  metrics: { steps: { value: number; when: string } | null; weight: { value: number; bars: number[] } | null };
  weekly: { sessions: { done: number; planned: number } | null; checkIns: { done: number; elapsed: number } };
  assessment: { completed: number; total: number } | null;
  onProfile: () => void;
  onCheckIn: () => void;
  onTraining: () => void;
  onNutrition: () => void;
  onProgress: () => void;
  onHistory: () => void;
  onAssessment: () => void;
};

const DAY_STATE_LABEL: Record<WeekDayState, string> = { done: 'Checked in', miss: 'Missed', today: 'Today', future: 'Upcoming', attention: 'Needs attention' };

function Disc({ icon, size = 48 }: { icon: IconName; size?: number }) {
  return (
    <Surface variant="raised" radius="pill" style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Icon name={icon} size={22} />
    </Surface>
  );
}

function Header({ props }: { props: HomeViewProps }) {
  const { colors } = useDesignTheme();
  return (
    <>
      <View style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Text tone="muted">{props.dateLabel}</Text>
        <Pressable onPress={props.onProfile} accessibilityRole="button" accessibilityLabel="You" hitSlop={2}
          style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: colors.ink, alignItems: 'center', justifyContent: 'center' }}>
          <Text variant="bodyStrong" style={{ color: colors.canvas }}>{initial(props.firstName)}</Text>
        </Pressable>
      </View>
      <View style={{ alignItems: 'center', paddingTop: 20, paddingBottom: 28, gap: 12 }}>
        <Text variant="greeting" accessibilityRole="header" style={{ textAlign: 'center' }}>{`${props.greeting},\n${props.firstName}`}</Text>
        {props.dayNumber ? (
          <Surface variant="raised" radius="pill" style={{ minHeight: 28, paddingHorizontal: 13, justifyContent: 'center' }}>
            <Text tone="muted">{`Day ${props.dayNumber}`}</Text>
          </Surface>
        ) : null}
        <CoachLine />
      </View>
    </>
  );
}

function GoalCard({ props }: { props: HomeViewProps }) {
  const { colors } = useDesignTheme();
  const action = props.action ?? { label: 'Check in for today', onPress: props.onCheckIn };
  const goal = props.goal;
  return (
    <Surface variant="sunken" style={{ padding: 20, paddingTop: 22, gap: 18 }}>
      <View style={{ flexDirection: 'row', gap: 12 }}>
        <Pressable onPress={action.onPress} accessibilityRole="button" style={{ flex: 1, gap: 6 }}>
          <Text variant="section" style={{ fontSize: 18, lineHeight: 24 }}>{goal ? `You're ${goal.done} of ${goal.planned} sessions into this week` : 'Your plan comes next'}</Text>
          <Text variant="bodyStrong" tone="brandInk">{action.label}</Text>
        </Pressable>
        <Pressable onPress={action.onPress} accessibilityRole="button" accessibilityLabel={action.label}
          style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: colors.brandFill, alignItems: 'center', justifyContent: 'center', boxShadow: designShadow.brandButton }}>
          <Icon name="bolt" size={20} color={colors.onBrandFill} />
        </Pressable>
      </View>
      {goal ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 13 }}>
          <View style={{ flex: 1, height: 17, padding: 3, borderRadius: designRadius.pill, backgroundColor: colors.progressTrack }}>
            <View style={{ width: `${Math.round(Math.min(1, goal.planned ? goal.done / goal.planned : 0) * 100)}%`, height: '100%', borderRadius: designRadius.pill, backgroundColor: colors.raised, boxShadow: '0 2px 4px rgba(0,0,0,0.1)' }} />
          </View>
          <Text variant="bodyStrong" accessibilityLabel={`${goal.done} of ${goal.planned} sessions`} style={{ fontSize: 14 }}>
            {goal.done}<Text tone="muted">{`/${goal.planned}`}</Text>
          </Text>
        </View>
      ) : null}
    </Surface>
  );
}

function QuickActions({ props }: { props: HomeViewProps }) {
  const tiles: { label: string; icon: IconName; onPress: () => void }[] = [
    { label: 'Check in', icon: 'check', onPress: props.onCheckIn },
    { label: 'Workout', icon: 'training', onPress: props.onTraining },
    { label: 'Meals', icon: 'food', onPress: props.onNutrition },
    { label: 'Progress', icon: 'chart', onPress: props.onProgress },
  ];
  return (
    <View style={{ flexDirection: 'row', gap: 9, marginTop: 22, marginBottom: 32 }}>
      {tiles.map((tile) => (
        <Pressable key={tile.label} onPress={tile.onPress} accessibilityRole="button" accessibilityLabel={tile.label} style={{ flex: 1 }}>
          <Surface variant="sunken" radius="pill" style={{ minHeight: 105, alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 9, paddingHorizontal: 4 }}>
            <Disc icon={tile.icon} />
            <Text style={{ textAlign: 'center' }}>{tile.label}</Text>
          </Surface>
        </Pressable>
      ))}
    </View>
  );
}

function CoachCard({ coach }: { coach: NonNullable<HomeViewProps['coach']> }) {
  const { colors } = useDesignTheme();
  const white = colors.onBrandFill;
  return (
    // The photo stands half over the card, but within what holds both: Android passes on no touch from beyond it.
    <View style={{ paddingTop: 25, marginBottom: 8, alignItems: 'center' }}>
    <View style={{ backgroundColor: colors.brand, borderRadius: designRadius.card, paddingTop: 40, paddingHorizontal: 22, paddingBottom: 20, alignItems: 'center', alignSelf: 'stretch' }}>
      <View style={{ backgroundColor: white, borderRadius: designRadius.pill, minHeight: 29, paddingHorizontal: 12, justifyContent: 'center' }}>
        <Text variant="bodyStrong" style={{ color: colors.tabActiveInk }}>{`${coach.name}, your coach`}</Text>
      </View>
      {/* Large white text: brand is allowed behind it (decision 10). */}
      <Text variant="section" style={{ color: white, fontSize: 18, lineHeight: 25, textAlign: 'center', marginTop: 20, marginBottom: 22 }}>
        Your plan has been updated. Have a look before your next session.
      </Text>
      <View style={{ flexDirection: 'row', gap: 10, alignSelf: 'stretch' }}>
        <Pressable onPress={coach.onDismiss} accessibilityRole="button" accessibilityLabel="Not now"
          style={{ flex: 1, minHeight: 44, borderRadius: designRadius.pill, borderWidth: 1, borderColor: 'rgba(255,255,255,0.7)', backgroundColor: colors.brandFill, alignItems: 'center', justifyContent: 'center' }}>
          <Text variant="bodyStrong" style={{ color: white }}>Not now</Text>
        </Pressable>
        <Pressable onPress={coach.onOpen} accessibilityRole="button" accessibilityLabel="Open plan"
          style={{ flex: 1, minHeight: 44, borderRadius: designRadius.pill, backgroundColor: white, alignItems: 'center', justifyContent: 'center' }}>
          <Text variant="bodyStrong" style={{ color: colors.tabActiveInk }}>Open plan</Text>
        </Pressable>
      </View>
    </View>
      <View style={{ position: 'absolute', top: 0, width: 50, height: 50, borderRadius: 25, backgroundColor: colors.canvas, alignItems: 'center', justifyContent: 'center' }}>
        <CoachAvatar size="small" opens />
      </View>
    </View>
  );
}

function WeekStrip({ days }: { days: HomeViewProps['week'] }) {
  const { colors } = useDesignTheme();
  return (
    <Surface variant="sunken" style={{ flexDirection: 'row', gap: 5, padding: 7, borderRadius: 24 }}>
      {days.map((day) => {
        const today = day.state === 'today';
        const cell = (
          <View style={{ alignItems: 'center', gap: 5, paddingTop: 9, paddingBottom: 5, minHeight: 79 }}>
            <Text tone="muted">{day.short}</Text>
            <Text variant="bodyStrong">{day.date}</Text>
            {day.state === 'done' ? <View style={{ width: 18, height: 18, borderRadius: 9, backgroundColor: colors.ink, alignItems: 'center', justifyContent: 'center' }}><Icon name="check" size={12} color={colors.canvas} /></View>
              : day.state === 'miss' ? <View style={{ width: 16, height: 16, borderRadius: 8, borderWidth: 1.5, borderColor: colors.line }} />
                : day.state === 'attention' ? <View style={{ width: 16, height: 16, borderRadius: 8, borderWidth: 2, borderColor: colors.brand }} />
                  : today ? <View style={{ width: 18, height: 18, borderRadius: 9, backgroundColor: colors.brandFill, alignItems: 'center', justifyContent: 'center' }}><Icon name="plus" size={12} color={colors.onBrandFill} /></View>
                    : <View style={{ height: 18 }} />}
          </View>
        );
        return (
          <View key={day.label} accessible accessibilityLabel={`${day.label} ${day.date}, ${DAY_STATE_LABEL[day.state]}`} style={{ flex: 1 }}>
            {today ? <Surface variant="raised" style={{ borderRadius: 19 }}>{cell}</Surface> : cell}
          </View>
        );
      })}
    </Surface>
  );
}

function Metrics({ metrics }: { metrics: HomeViewProps['metrics'] }) {
  const { colors } = useDesignTheme();
  const { steps, weight } = metrics;
  if (!steps && !weight) return null;
  const low = weight ? Math.min(...weight.bars) : 0;
  const span = weight ? Math.max(...weight.bars) - low || 1 : 1;
  return (
    <View style={{ flexDirection: 'row', gap: 12, marginTop: 12 }}>
      {steps ? (
        <Surface variant="sunken" style={{ flex: 1, minHeight: 138, padding: 17 }}>
          <Text tone="muted">Steps</Text>
          <Text variant="value" style={{ marginTop: 7 }}>{steps.value.toLocaleString('en-US')}</Text>
          <Text tone="muted">{steps.when}</Text>
        </Surface>
      ) : null}
      {weight ? (
        <Surface variant="sunken" style={{ flex: 1, minHeight: 138, padding: 17 }}>
          <Text tone="muted">Morning weight</Text>
          <Text variant="value" style={{ marginTop: 7 }}>{weight.value.toFixed(1)}<Text tone="muted">{' kg'}</Text></Text>
          <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 6, height: 39, marginTop: 'auto' }}>
            {weight.bars.map((value, index) => (
              <View key={index} style={{ width: 5, borderRadius: 5, height: 12 + Math.round(((value - low) / span) * 19), backgroundColor: index === weight.bars.length - 1 ? colors.brand : colors.line }} />
            ))}
          </View>
        </Surface>
      ) : null}
    </View>
  );
}

function WeeklyCard({ weekly }: { weekly: HomeViewProps['weekly'] }) {
  const { colors } = useDesignTheme();
  const rows = [
    ...(weekly.sessions ? [{ label: 'Training', value: `${weekly.sessions.done}/${weekly.sessions.planned}`, unit: 'sessions', color: colors.ink }] : []),
    { label: 'Check-ins', value: `${weekly.checkIns.done}/${weekly.checkIns.elapsed}`, unit: 'days', color: colors.brand },
  ];
  return (
    <Surface variant="sunken" style={{ marginTop: 12, padding: 15, minHeight: 154, overflow: 'hidden', justifyContent: 'flex-end' }}>
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
        style={{ position: 'absolute', left: -80, top: -13, width: 180, height: 180, borderRadius: 90, borderWidth: 17, borderColor: colors.ink, borderRightColor: 'transparent', borderBottomColor: 'transparent', transform: [{ rotate: '35deg' }] }}>
        <View style={{ position: 'absolute', inset: 14, borderRadius: 90, borderWidth: 13, borderColor: colors.brand, borderRightColor: 'transparent', borderBottomColor: 'transparent' }} />
      </View>
      <Surface variant="raised" style={{ borderRadius: 20, padding: 15, width: 220, alignSelf: 'flex-end' }}>
        <Text tone="muted">This week</Text>
        {rows.map((row) => (
          <View key={row.label} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 10 }}>
            <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: row.color }} />
            <Text>{row.label}</Text>
            <Text style={{ marginLeft: 'auto' }}><Text variant="bodyStrong">{row.value}</Text>{` ${row.unit}`}</Text>
          </View>
        ))}
      </Surface>
    </Surface>
  );
}

function Loading() {
  return (
    <View style={{ gap: 13 }}>
      <View style={{ width: '62%' }}><Skeleton height={43} /></View>
      <Skeleton height={170} />
      <View style={{ flexDirection: 'row', gap: 9 }}>{[0, 1, 2, 3].map((index) => <View key={index} style={{ flex: 1 }}><Skeleton height={100} /></View>)}</View>
      <Skeleton height={145} />
      <Skeleton height={76} />
    </View>
  );
}

/** The prototype's Home (inventory §1.3), with Rulings 5–8 of the Phase 4b plan. */
export function HomeView(props: HomeViewProps) {
  if (props.state.kind === 'loading') return <Loading />;
  if (props.state.kind === 'error') {
    const { onRetry } = props.state;
    return (
      <View style={{ marginTop: 100 }}>
        <StateCard kind="local" icon="training" title="Your plan couldn’t load." message="Your daily record is still available." actionLabel="Open daily record" onAction={props.onCheckIn} />
        <Pressable onPress={onRetry} accessibilityRole="button" accessibilityLabel="Try again" style={{ minHeight: 44, alignItems: 'center', justifyContent: 'center' }}>
          <Text variant="bodyStrong" tone="brandInk">Try again</Text>
        </Pressable>
      </View>
    );
  }
  return (
    <View>
      <Header props={props} />
      {props.attention ? <StateCard kind="local" icon="bell" title={props.attention.title} message={props.attention.message} actionLabel="Review" onAction={props.attention.onOpen} /> : null}
      {props.problems?.map((problem) => <StateCard key={problem.title} icon="clock" title={problem.title} actionLabel="Try again" onAction={problem.onRetry} />)}
      <GoalCard props={props} />
      <QuickActions props={props} />
      {props.meals ? <MealsCard {...props.meals} /> : null}
      {props.coach ? <CoachCard coach={props.coach} /> : null}
      {props.session || props.run ? <SectionTitle title="Your training" /> : null}
      {props.session ? (
        <Surface variant="sunken" style={{ padding: 20 }}>
          <Text variant="kicker" tone="brandInk">Next session</Text>
          <Text variant="section" style={{ fontSize: 19, marginTop: 6 }}>{props.session.title}</Text>
          <Text tone="muted" style={{ marginBottom: 16 }}>{props.session.detail}</Text>
          <PillButton label="Start session" onPress={props.session.onStart} />
        </Surface>
      ) : null}
      {props.run ? (
        <Surface variant="sunken" style={{ padding: 20, marginTop: props.session ? 12 : 0 }}>
          <Text variant="kicker" tone="brandInk">Today’s run</Text>
          <Text variant="section" style={{ fontSize: 19, marginTop: 6 }}>{props.run.type}</Text>
          <Text tone="muted" style={{ marginBottom: 16 }}>{props.run.target}</Text>
          <PillButton label="Log run" onPress={props.run.onLog} />
        </Surface>
      ) : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <SectionTitle title="This week" />
        <Pressable onPress={props.onHistory} accessibilityRole="button" accessibilityLabel="Check-in history" style={{ minHeight: 44, justifyContent: 'center', marginTop: 18 }}>
          <Text variant="bodyStrong" tone="brandInk">History</Text>
        </Pressable>
      </View>
      <WeekStrip days={props.week} />
      <Metrics metrics={props.metrics} />
      <WeeklyCard weekly={props.weekly} />
      {props.assessment ? (
        <Pressable onPress={props.onAssessment} accessibilityRole="button" accessibilityLabel={`A fuller picture of you. Assessment, ${props.assessment.completed} of ${props.assessment.total} sections`}>
          <Surface variant="raised" style={{ marginTop: 12, minHeight: 74, padding: 13, borderRadius: 22, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <Disc icon="clipboard" size={40} />
            <View style={{ flex: 1 }}>
              <Text style={{ marginBottom: 4 }}>A fuller picture of you</Text>
              <Text tone="muted">{`Assessment · ${props.assessment.completed} of ${props.assessment.total} sections`}</Text>
            </View>
            <Icon name="arrow" size={22} />
          </Surface>
        </Pressable>
      ) : null}
    </View>
  );
}
