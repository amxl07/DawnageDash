import { useQuery } from '@tanstack/react-query';
import { addDays, addMonths, format } from '@/lib/date-fns';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';

import { DesignScreen } from '@/design';
import { useAuth } from '@/contexts/AuthContext';
import { useHomeDate } from '@/features/home/useHomeDate';
import { useHomeLocal } from '@/features/home/useHomeLocal';
import { resolveProgramStatus } from '@/features/program/program-status';
import { readCheckInDraft } from '@/hooks/useCheckInDraft';
import { useDailyCheckIns, useLatestCheckIn, useRecentCheckIns } from '@/hooks/useDashboardData';
import { useUserProfile } from '@/hooks/usePlans';
import { parseLocalDate } from '@/lib/dates';
import { resolveCheckInEntry, type CheckInEntryParams } from '../checkin-entry';
import { localCheckInDays } from '../dateHistory';
import { draftProgress } from './checkin-questions';
import type { CalendarMark } from './CheckInCalendar';
import { CheckInHubView, pastDayDetail, type CheckInHubViewProps, type PastDay } from './CheckInHubView';

/** Browsing never creates a draft: the editor (daily-check-in) owns every write, as in the v1 hub. */
export function CheckInHubV2() {
  const router = useRouter();
  const { user } = useAuth();
  const params = useLocalSearchParams<CheckInEntryParams>();
  const today = useHomeDate();
  const history = useRecentCheckIns();
  const latest = useLatestCheckIn();
  const local = useHomeLocal(today);
  const profile = useUserProfile();
  const [month, setMonth] = useState(today.slice(0, 7));
  const [fullWanted, setFullWanted] = useState(false);
  const full = useDailyCheckIns(fullWanted);

  // Tab and notification intents: open the editor, or just land on the hub (history is always on screen).
  const consumed = useRef<string | null>(null);
  const entry = useMemo(() => resolveCheckInEntry({ date: params.date, history: params.history, edit: params.edit }, today), [params.date, params.history, params.edit, today]);
  useEffect(() => {
    if (entry.destination === 'hub' && !entry.history) { consumed.current = null; return; }
    const key = JSON.stringify(entry);
    if (consumed.current === key) return;
    consumed.current = key;
    router.setParams({ date: undefined, history: undefined, edit: undefined });
    if (entry.destination === 'editor') router.push({ pathname: '/(app)/daily-check-in', params: entry.params });
  }, [entry, router]);

  const draftMeta = local.data?.checkInDraft;
  const draft = useQuery({
    queryKey: ['checkInDraftForm', user?.id, draftMeta?.date, draftMeta?.savedAt],
    enabled: Boolean(user?.id && draftMeta),
    queryFn: () => readCheckInDraft(user!.id, draftMeta!.date),
  });

  const rows = useMemo(() => full.data ?? history.data ?? (latest.data ? [latest.data] : []), [full.data, history.data, latest.data]);
  const queued = useMemo(() => local.data?.checkIns ?? [], [local.data?.checkIns]);
  const localDays = useMemo(() => localCheckInDays(queued), [queued]);
  const pendingToday = localDays.find((day) => day.date === today);
  const savedToday = rows.some((row) => row.date === today);
  const program = resolveProgramStatus({
    today, startDate: profile.data?.package_start_date, checkInDates: rows.map((row) => row.date),
    pendingDates: localDays.map((day) => day.date), ready: profile.data !== undefined && profile.data !== null,
  });

  const state: CheckInHubViewProps['state'] = local.isLoading || (history.isLoading && latest.data === undefined) ? { kind: 'loading' }
    : pendingToday || savedToday ? { kind: 'recorded', dayNumber: program.kind === 'active' ? program.day : null, pending: pendingToday?.status ?? null }
      : draftMeta?.date === today && draft.data ? { kind: 'resume', ...draftProgress(draft.data.form) }
        : { kind: 'start' };

  // A blocked record has not reached the coach, so it does not count toward the week.
  const recorded = new Set([...rows.map((row) => row.date), ...localDays.filter((day) => day.status !== 'blocked').map((day) => day.date)]);
  const monday = parseLocalDate(today);
  monday.setDate(monday.getDate() - (monday.getDay() + 6) % 7);
  const week = Array.from({ length: 7 }, (_, index) => {
    const date = addDays(monday, index);
    const key = format(date, 'yyyy-MM-dd');
    return { letter: format(date, 'EEEEE'), date: date.getDate(), done: recorded.has(key), today: key === today };
  });

  const marked: Record<string, CalendarMark> = Object.fromEntries(rows.map((row) => [row.date, 'done' as CalendarMark]));
  for (const day of localDays) marked[day.date] = day.status;
  const earliest = full.data?.reduce<string | null>((min, row) => (!min || row.date < min ? row.date : min), null);
  const minMonth = full.data ? (earliest ?? today).slice(0, 7) : format(addMonths(parseLocalDate(today), -1), 'yyyy-MM');
  // Until full history loads one month back is allowed; once it shows that month is before the first record, move up.
  useEffect(() => { if (full.data && month < minMonth) setMonth(minMonth); }, [full.data, month, minMonth]);

  const pastDays: PastDay[] = [
    ...rows.filter((row) => row.date < today && !localDays.some((day) => day.date === row.date))
      .map((row) => ({ date: row.date, detail: pastDayDetail(row), status: 'synced' as const })),
    ...queued.filter((item) => item.payload.date < today)
      .map((item) => ({ date: item.payload.date, detail: pastDayDetail(item.payload), status: localDays.find((day) => day.date === item.payload.date)?.status ?? 'queued' })),
  ].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 14)
    .map((day) => ({ ...day, title: format(parseLocalDate(day.date), 'EEEE, d MMMM') }));

  const open = (date: string, edit = false) => router.push({ pathname: '/(app)/daily-check-in', params: edit ? { date, edit: '1' } : { date } });

  return (
    <DesignScreen root testID="checkin-hub">
      <CheckInHubView
        dateLabel={format(parseLocalDate(today), 'EEEE, d MMMM')}
        state={state}
        earlierDraft={draftMeta && draftMeta.date !== today ? { label: format(parseLocalDate(draftMeta.date), 'EEEE, d MMMM'), onOpen: () => open(draftMeta.date) } : null}
        localError={local.isError ? { onRetry: () => { void local.refetch(); } } : null}
        historyUnavailable={history.isError && latest.data === undefined}
        week={week}
        calendar={{ month, today, minMonth, marked, onSelect: (date) => open(date), onMonth: (next) => { setFullWanted(true); setMonth(next); } }}
        pastDays={pastDays}
        onStart={() => open(today)}
        onEdit={() => open(today, true)}
        onSession={() => router.push({ pathname: '/(app)/(tabs)/plans', params: { view: 'plan' } })}
        onOpen={(date) => open(date)}
      />
    </DesignScreen>
  );
}
