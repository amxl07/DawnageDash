import AsyncStorage from '@react-native-async-storage/async-storage';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useEffect, useLayoutEffect, useRef } from 'react';
import { View } from 'react-native';

import { Surface, Text } from '@/design';
import { useAuth } from '@/contexts/AuthContext';
import { valuesFrom } from '@/features/checkin/v2/meal-values';
import { useHomeLocal } from '@/features/home/useHomeLocal';
import { LINE, RunButton } from '@/features/running/v2/parts';
import { useRecentCheckIns } from '@/hooks/useDashboardData';
import { calendarDaysEnding } from '@/lib/dates';
import { knownNumber } from '../../../../../shared/meal-log';
import { checkInNumbers } from '../checkin-numbers';
import type { DayMeal } from '../day-model';
import { DAYS_SHOWN } from './DayStrip';
import { dayName, kcalWords, numberWords } from './meal-words';

/** From this difference on a check-in is worth changing, in kcal. */
const WORTH_ASKING = 50;

/**
 * What this phone has asked already: a day ("2026-12-29") for which it asked to add calories, and a day with its calories ("2026-12-29 1640")
 * for which it asked to change them. undefined while that isn't known: better not to ask than to ask twice.
 */
function useAsked(today: string): { asked: string[] | undefined; remember: (what: string) => void } {
  const userId = useAuth().user?.id;
  const queryClient = useQueryClient();
  const queryKey = ['checkInOffers', userId];
  const storageKey = `checkin-offer:${userId}`;
  const { data: asked } = useQuery({ queryKey, enabled: Boolean(userId), queryFn: async () => JSON.parse(await AsyncStorage.getItem(storageKey) ?? '[]') as string[] });
  const remember = (what: string) => {
    const [date, calories] = what.split(' ');
    // Only the last calories of a day count. And a day that Nutrition doesn't show any more is never asked for again.
    const others = (asked ?? []).filter((each) => !calories || !each.startsWith(`${date} `));
    const marks = [...others, what].filter((each) => calendarDaysEnding(today, DAYS_SHOWN).includes(each.split(' ')[0]));
    queryClient.setQueryData(queryKey, marks);
    void AsyncStorage.setItem(storageKey, JSON.stringify(marks)).catch(() => undefined);
  };
  return { asked, remember };
}

/**
 * Whether a meal of the day was logged or changed after its check-in was last sent, by the server's clock. So nobody is asked about a number
 * that they typed knowing all their meals. A meal that still waits has no time of the server yet.
 */
function isOlderThanMeals(sentAt: string | null | undefined, day: DayMeal[]): boolean {
  const logs = day.flatMap(({ log }) => (log ? [log] : []));
  return logs.every(({ delivery }) => delivery === 'synced') && logs.some((log) => Date.parse(log.updated_at) > Date.parse(sentAt ?? ''));
}

/**
 * Once every meal of a day is known: a way to add its calories to a check-in that was sent without any, or to bring one up to date that was
 * sent before the last meal. The client sends it, nothing is changed here.
 */
export function CheckInOffer({ date, today, day, ...place }: { date: string; today: string; day: DayMeal[] } & Pick<QuestionProps, 'onShown' | 'onMoved'>) {
  const router = useRouter();
  const checkIns = useRecentCheckIns();
  const sent = checkIns.data?.find((row) => row.date === date);
  // One that waits on the phone may have calories by now.
  const isSettled = useHomeLocal(today).data?.checkIns.every(({ payload }) => payload.date !== date) ?? false;
  const { asked, remember } = useAsked(today);
  const numbers = checkInNumbers(day);
  const { calorieIntake } = valuesFrom(numbers);
  if (!numbers.complete || calorieIntake === undefined || !sent || !isSettled || !asked) return null;

  const says = knownNumber(sent.calorie_intake);
  const mark = says === null ? date : `${date} ${calorieIntake}`;
  if (asked.includes(mark)) return null;
  // While the check-ins are read anew this one may have been changed just now.
  if (says !== null && (Math.abs(calorieIntake - says) < WORTH_ASKING || checkIns.isFetching || !isOlderThanMeals(sent.updated_at, day))) return null;

  const kcal = kcalWords(calorieIntake);
  const whose = `${date === today ? 'today' : dayName(date, today)}’s check-in`;
  const { text, label, about, meals } = says === null
    ? { text: `Add ${kcal} to ${whose}?`, label: 'Add', about: `${kcal} to ${whose}`, meals: '1' }
    : { text: `Your meals now add up to ${kcal}. ${whose[0].toUpperCase()}${whose.slice(1)} says ${numberWords(says)}.`, label: 'Update', about: `${whose} to ${kcal}`, meals: 'replace' };
  return (
    <Question {...place} text={text} label={label} about={about} onNo={() => remember(mark)} onYes={() => {
      remember(mark);
      router.push({ pathname: '/(app)/daily-check-in', params: { date, edit: '1', meals } });
    }} />
  );
}

type QuestionProps = {
  text: string; label: string; about: string; onNo: () => void; onYes: () => void;
  /** It is there, or it says another number now. */
  onShown?: (question: View, text: string) => void;
  /** What is below it has moved, because it came or because it went. */
  onMoved?: () => void;
};

function Question({ text, label, about, onNo, onYes, onShown, onMoved }: QuestionProps) {
  const box = useRef<View>(null);
  useLayoutEffect(() => { onMoved?.(); return onMoved; }, [onMoved]);
  useEffect(() => { if (box.current) onShown?.(box.current, text); }, [onShown, text]);
  return (
    <View ref={box} testID="check-in-question" style={{ marginBottom: 14 }}>
      <Surface variant="raised" radius="list" style={{ paddingTop: 12, paddingBottom: 6, paddingHorizontal: 14 }}>
        <Text variant="button" style={LINE}>{text}</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'flex-end', gap: 8, marginTop: 4 }}>
          <RunButton label="Not now" onPress={onNo} />
          <RunButton label={label} about={about} onPress={onYes} />
        </View>
      </Surface>
    </View>
  );
}
