import AsyncStorage from '@react-native-async-storage/async-storage';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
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
import { dayName, kcalWords } from './meal-words';

/** The days for which this phone has asked already. undefined while that isn't known: better not to ask than to ask twice. */
function useAsked(today: string): { asked: string[] | undefined; remember: (date: string) => void } {
  const userId = useAuth().user?.id;
  const queryClient = useQueryClient();
  const queryKey = ['checkInOffers', userId];
  const storageKey = `checkin-offer:${userId}`;
  const { data: asked } = useQuery({ queryKey, enabled: Boolean(userId), queryFn: async () => JSON.parse(await AsyncStorage.getItem(storageKey) ?? '[]') as string[] });
  const remember = (date: string) => {
    // A day that Nutrition doesn't show any more is never asked for again.
    const days = [...(asked ?? []), date].filter((each) => calendarDaysEnding(today, DAYS_SHOWN).includes(each));
    queryClient.setQueryData(queryKey, days);
    void AsyncStorage.setItem(storageKey, JSON.stringify(days)).catch(() => undefined);
  };
  return { asked, remember };
}

/** Once every meal of a day is known, and its check-in was sent without calories: a way to add them. The client sends it, nothing is changed here. */
export function CheckInOffer({ date, today, day }: { date: string; today: string; day: DayMeal[] }) {
  const router = useRouter();
  const sent = useRecentCheckIns().data?.find((row) => row.date === date);
  // One that waits on the phone may have calories by now.
  const isSettled = useHomeLocal(today).data?.checkIns.every(({ payload }) => payload.date !== date) ?? false;
  const { asked, remember } = useAsked(today);
  const numbers = checkInNumbers(day);
  const { calorieIntake } = valuesFrom(numbers);
  if (!numbers.complete || calorieIntake === undefined || !sent || knownNumber(sent.calorie_intake) !== null || !isSettled || !asked || asked.includes(date)) return null;

  const what = `${kcalWords(calorieIntake)} to ${date === today ? 'today' : dayName(date, today)}’s check-in`;
  return (
    <Surface variant="raised" radius="list" style={{ paddingTop: 12, paddingBottom: 6, paddingHorizontal: 14, marginBottom: 14 }}>
      <Text variant="button" style={LINE}>{`Add ${what}?`}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'flex-end', gap: 8, marginTop: 4 }}>
        <RunButton label="Not now" onPress={() => remember(date)} />
        <RunButton label="Add" about={what} onPress={() => {
          remember(date);
          router.push({ pathname: '/(app)/daily-check-in', params: { date, edit: '1', meals: '1' } });
        }} />
      </View>
    </Surface>
  );
}
