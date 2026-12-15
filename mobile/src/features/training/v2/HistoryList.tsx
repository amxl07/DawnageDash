import { format } from '@/lib/date-fns';
import { useRouter } from 'expo-router';
import { useScrollToTop } from 'expo-router/react-navigation';
import { useMemo, useRef, type ReactNode } from 'react';
import { FlatList, Pressable, View } from 'react-native';

import { Icon, ListGroup, ListRow, PillButton, Skeleton, StateCard, StatusPill, Text, useDesignScreenInsets, useDesignTheme } from '@/design';
import { localDateString, parseLocalDate } from '@/lib/dates';
import type { OutboxItem } from '@/lib/outbox';
import { designRadius } from '@/theme/tokens';
import { historyDetail, historySections, logSummary } from '../history-model';
import { useWorkoutHistory, type LogRow } from '../useWorkoutHistory';

type Item = { type: 'week'; key: string; label: string; first: boolean } | { type: 'log'; key: string; row: LogRow; detail: string };

function LogItem({ row, detail, onPress }: { row: LogRow; detail: string; onPress: () => void }) {
  const { colors, shadow } = useDesignTheme();
  const date = parseLocalDate(row.date);
  const title = row.title || 'Workout';
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${title}, ${format(date, 'd MMMM yyyy')}, ${detail}`}
      style={({ pressed }) => ({ minHeight: 86, borderRadius: designRadius.tile, backgroundColor: colors.raised, boxShadow: shadow.raised, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14, paddingHorizontal: 15, marginBottom: 10, opacity: pressed ? 0.8 : 1 })}
    >
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text variant="bodyStrong" tone="muted">{format(date, 'EEEE, d MMMM')}</Text>
        <Text variant="list" style={{ marginVertical: 5 }}>{title}</Text>
        <Text tone="muted">{detail}</Text>
      </View>
      <Icon name="arrow" size={17} color={colors.ink} />
    </Pressable>
  );
}

/** Training v2 History (inventory §1.6): workouts saved on the phone first, then the server's, by week. */
export function HistoryList({ header }: { header: ReactNode }) {
  const router = useRouter();
  const { colors } = useDesignTheme();
  const history = useWorkoutHistory();
  const listRef = useRef<FlatList<Item>>(null);
  useScrollToTop(listRef);
  const insets = useDesignScreenInsets(true);
  const items = useMemo<Item[]>(() => historySections(history.logs ?? [], new Date()).flatMap((section, index) => [
    { type: 'week' as const, key: `week-${section.label}`, label: section.label, first: index === 0 },
    ...section.rows.map((row) => ({ type: 'log' as const, key: row.id, row, detail: historyDetail(logSummary(row.content)) })),
  ]), [history.logs]);
  const logWorkout = () => router.push({ pathname: '/(app)/logger', params: { date: localDateString() } });
  const openLocal = (item: OutboxItem) => router.push({ pathname: '/(app)/logger', params: { date: item.date, logId: item.existingLogId ?? '', outboxId: item.id } });
  const syncLabel = [history.queuedCount ? `${history.queuedCount} waiting to sync` : null, history.blockedCount ? `${history.blockedCount} need attention` : null].filter(Boolean).join(' · ');

  const listHeader = (
    <View>
      {header}
      <View style={{ marginBottom: 16 }}><PillButton label="Log a workout" variant="secondary" onPress={logWorkout} /></View>
      {history.localError ? <StateCard kind="local" icon="clock" title={history.localError} actionLabel="Reload saved workouts" onAction={history.reloadLocal} /> : null}
      {history.localRecords.length ? (
        <View style={{ marginBottom: 22, gap: 8 }}>
          <Text variant="kicker" tone="muted" style={{ marginLeft: 5 }}>Saved on this device</Text>
          {syncLabel ? <StatusPill label={syncLabel} icon="clock" tone={history.blockedCount ? 'brand' : 'muted'} /> : null}
          <ListGroup>
            {history.localRecords.map((item, index) => {
              const blocked = item.failure?.retryable === false;
              return (
                <ListRow
                  key={item.id}
                  title={item.title || 'Workout'}
                  subtitle={blocked ? 'Needs attention' : 'Waiting to sync'}
                  icon="clock"
                  divider={index > 0}
                  accessibilityLabel={`${blocked ? 'Review blocked workout' : 'Open saved workout'} ${item.title || 'Workout'} from ${item.date}`}
                  onPress={() => openLocal(item)}
                />
              );
            })}
          </ListGroup>
        </View>
      ) : null}
    </View>
  );

  const empty = history.isLoading ? <View><Skeleton height={86} radius="tile" /><Skeleton height={86} radius="tile" /><Skeleton height={86} radius="tile" /></View>
    : history.isError ? <StateCard icon="training" title="Your workouts couldn’t load." actionLabel="Try again" onAction={history.refetch} />
      : <StateCard icon="training" title="No workouts logged yet" message="Log your first session and you’ll start seeing previous-session numbers to beat." actionLabel="Log a workout" onAction={logWorkout} />;

  return (
    <View style={{ flex: 1, backgroundColor: colors.canvas }}>
      <FlatList
        ref={listRef}
        data={history.isLoading || history.isError ? [] : items}
        keyExtractor={(item) => item.key}
        renderItem={({ item }) => item.type === 'week'
          ? <Text variant="kicker" tone="muted" style={{ marginTop: item.first ? 0 : 12, marginBottom: 8, marginLeft: 5 }}>{item.label}</Text>
          : <LogItem row={item.row} detail={item.detail} onPress={() => router.push({ pathname: '/(app)/workout-summary', params: { logId: item.row.id } })} />}
        ListHeaderComponent={listHeader}
        ListEmptyComponent={empty}
        onEndReached={history.loadMore}
        onEndReachedThreshold={0.5}
        contentContainerStyle={insets}
        showsVerticalScrollIndicator={false}
        initialNumToRender={10}
        windowSize={7}
      />
    </View>
  );
}

/** Dev gallery only: the same week labels and rows, from sample logs, without the live list. */
export function HistoryPreview({ logs }: { logs: LogRow[] }) {
  return (
    <View>
      {historySections(logs, new Date()).map((section, index) => (
        <View key={section.label}>
          <Text variant="kicker" tone="muted" style={{ marginTop: index ? 12 : 0, marginBottom: 8, marginLeft: 5 }}>{section.label}</Text>
          {section.rows.map((row) => <LogItem key={row.id} row={row} detail={historyDetail(logSummary(row.content))} onPress={() => undefined} />)}
        </View>
      ))}
    </View>
  );
}
