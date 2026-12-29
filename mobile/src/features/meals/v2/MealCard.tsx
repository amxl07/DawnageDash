import { useRef, useState } from 'react';
import { Pressable, View, useWindowDimensions } from 'react-native';
import Animated from 'react-native-reanimated';

import { Icon, Text, useDesignTheme, type IconName } from '@/design';
import { LINE } from '@/features/running/v2/parts';
import * as Haptics from '@/lib/haptics';
import { useMotion } from '@/theme';
import { designMotion, designRadius } from '@/theme/tokens';
import type { DayMeal } from '../day-model';
import type { MealPhoto } from '../useMealPhotos';
import { Card, Head, LoggedMealCard, NAME, SIDE } from './LoggedMealCard';
import { kcalWords, mealName, NOT_SAVED, openLabel, planLines } from './meal-words';

export type MealAnswerNow = 'as_planned' | 'skipped';
export type MealCardProps = {
  day: DayMeal;
  /** Whether the client has a plan at all: without one a meal has nothing it could be "as". */
  hasPlan: boolean;
  photo: MealPhoto;
  coach: string | null;
  /** Saves at once. It fails only when the phone can't keep the meal. */
  onAnswer: (status: MealAnswerNow) => Promise<unknown>;
  /** The page of this meal: to log it with foods or a photo, to look at it, to change it. */
  onOpen: () => void;
  onSendAgain: () => void;
  onRetryPhoto: () => void;
};

/** One meal of a day: still to be logged (here), or logged (LoggedMealCard). */
export function MealCard(props: MealCardProps) {
  const { day, onAnswer } = props;
  /** It was answered here a moment ago. */
  const justNow = useRef(false);
  const answer = async (status: MealAnswerNow) => {
    justNow.current = true;
    try {
      await onAnswer(status);
    } catch (error) {
      justNow.current = false;
      throw error;
    }
  };
  if (day.log) return <LoggedMealCard {...props} log={day.log} justNow={justNow} />;
  return day.plan ? <PlannedMeal {...props} plan={day.plan} onAnswer={answer} /> : <OtherMeal {...props} />;
}

function PlannedMeal({ day: { meal, next }, plan, onAnswer, onOpen }: MealCardProps & { plan: NonNullable<DayMeal['plan']> }) {
  const { colors } = useDesignTheme();
  const { reduced } = useMotion();
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState(false);
  const saving = useRef(false);
  const [first, ...rest] = planLines(plan);
  const name = mealName(meal);
  const label = openLabel(meal, plan, next);
  // The next one shows its answers anyway, so there is something to open only when the plan says more than one line. One line is there in full.
  const opens = !next || rest.length > 0;

  const answer = async (status: MealAnswerNow) => {
    if (saving.current) return;
    saving.current = true;
    setFailed(false);
    void Haptics.selectionAsync();
    try {
      await onAnswer(status);
    } catch {
      setFailed(true);
    } finally {
      saving.current = false;
    }
  };

  const head = (
    <>
      {next ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 2 }}>
          <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: colors.brand }} />
          <Text variant="kicker" tone="brandInk">Next</Text>
        </View>
      ) : null}
      <Head name={name} calories={kcalWords(plan.calories)} line={first} isCut={opens && !open} accessory={opens ? (
        <Animated.View style={[{ transform: [{ rotate: open ? '-90deg' : '90deg' }] }, reduced ? null : { transitionProperty: 'transform', transitionDuration: designMotion.duration.rise, transitionTimingFunction: designMotion.easing }]}>
          <Icon name="arrow" size={15} color={colors.muted} />
        </Animated.View>
      ) : null} />
    </>
  );
  const more = open ? rest : [];
  const space = { paddingTop: 12, paddingHorizontal: SIDE, paddingBottom: more.length ? 4 : 12 };
  return (
    <Card next={next}>
      {opens ? (
        <Pressable onPress={() => setOpen((now) => !now)} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ expanded: open }} aria-expanded={open} style={({ pressed }) => ({ ...space, opacity: pressed ? 0.7 : 1 })}>{head}</Pressable>
      ) : <View accessible role="group" accessibilityLabel={label} style={space}>{head}</View>}
      {/* Below the button, not in it: a screen reader reads a button by its name alone. */}
      {more.length ? <View style={{ gap: 4, paddingHorizontal: SIDE, paddingBottom: 12 }}>{more.map((line, index) => <Text key={`${index}-${line}`} style={LINE}>{line}</Text>)}</View> : null}
      {next || open ? (
        <Answers about={name} answers={[
          { label: 'Ate as planned', icon: 'check', onPress: () => void answer('as_planned') },
          { label: 'Something else', icon: 'food', onPress: onOpen },
          { label: 'Skipped', icon: 'minus', onPress: () => void answer('skipped') },
        ]} />
      ) : null}
      {failed ? <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={{ ...LINE, paddingHorizontal: SIDE, paddingBottom: 12 }}>{NOT_SAVED}</Text> : null}
    </Card>
  );
}

/** Three alike: none of them is the better answer. */
function Answers({ about, answers }: { about: string; answers: { label: string; icon: IconName; onPress: () => void }[] }) {
  const { colors, shadow } = useDesignTheme();
  const large = useWindowDimensions().fontScale >= 1.3;
  return (
    <View testID="meal-answers" style={{ flexDirection: large ? 'column' : 'row', gap: 5, paddingHorizontal: SIDE, paddingBottom: SIDE }}>
      {answers.map(({ label, icon, onPress }) => (
        <Pressable
          key={label}
          onPress={onPress}
          accessibilityRole="button"
          accessibilityLabel={`${label}, ${about}`}
          style={({ pressed }) => ({
            flex: large ? undefined : 1, minHeight: large ? 48 : 58, borderRadius: designRadius.chip, backgroundColor: colors.sunken, boxShadow: shadow.inset, opacity: pressed ? 0.6 : 1,
            flexDirection: large ? 'row' : 'column', alignItems: 'center', gap: large ? 10 : 4, paddingVertical: 9, paddingHorizontal: large ? 14 : 2,   // so that "Something else" is one line on a phone of 390
          })}
        >
          <Icon name={icon} size={17} color={colors.ink} />
          <Text variant="bodyStrong" style={{ textAlign: large ? 'left' : 'center', flexShrink: 1 }}>{label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

/** What was eaten outside the plan, or any meal of a client without one: there is only the page to log it on. */
function OtherMeal({ day: { meal }, hasPlan, onOpen }: MealCardProps) {
  const { colors, shadow } = useDesignTheme();
  const name = mealName(meal);
  const about = 'Something outside the plan?';
  return (
    <Card>
      <Pressable onPress={onOpen} accessibilityRole="button" accessibilityLabel={hasPlan ? `${name}. ${about}` : `Log meal, ${name}`}
        style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 64, paddingVertical: 10, paddingHorizontal: SIDE, opacity: pressed ? 0.7 : 1 })}>
        <View style={{ flex: 1 }}>
          <Text variant="button" style={NAME}>{name}</Text>
          {hasPlan ? <Text tone="muted" style={LINE}>{about}</Text> : null}
        </View>
        <View style={{ minWidth: 44, minHeight: 44, borderRadius: designRadius.pill, backgroundColor: colors.sunken, boxShadow: shadow.inset, alignItems: 'center', justifyContent: 'center', paddingHorizontal: hasPlan ? 0 : 16 }}>
          {hasPlan ? <Icon name="plus" size={18} /> : <Text variant="button">Log meal</Text>}
        </View>
      </Pressable>
    </Card>
  );
}
