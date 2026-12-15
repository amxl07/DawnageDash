import { format } from '@/lib/date-fns';
import { useRouter } from 'expo-router';
import { useState } from 'react';

import { DesignScreen } from '@/design';
import { useDailyCheckIns } from '@/hooks/useDashboardData';
import { useMeasurements } from '@/hooks/useMeasurements';
import { localDateString, parseLocalDate } from '@/lib/dates';
import { MEASUREMENT_FIELDS } from '@/lib/measurement-validation';
import { num, type BodyMeasurement } from '@/types/db';
import { weightTrend, type WeightRange } from '../weightTrend';
import { MeasurementSheetV2 } from './MeasurementSheetV2';
import { MeasurementsView, type MeasurementCard } from './MeasurementsView';

const cm = (value: number) => String(Math.round(value * 10) / 10);
const has = (row: BodyMeasurement, key: (typeof MEASUREMENT_FIELDS)[number]['key']) => num(row[key]) > 0;

/** Phase 5a Ruling 7: the newest entry's value per field and the change since the previous entry that has it. */
export function latestCards(rows: readonly BodyMeasurement[]): MeasurementCard[] | null {
  if (!rows.length) return null;
  const [latest, ...older] = rows;
  return MEASUREMENT_FIELDS.map(({ key, label }) => {
    if (!has(latest, key)) return { key, label, value: null, change: null };
    const before = older.find((row) => has(row, key));
    const delta = before ? Math.round((num(latest[key]) - num(before[key])) * 10) / 10 : 0;
    return { key, label, value: cm(num(latest[key])), change: before && delta !== 0 ? { text: `${delta > 0 ? '+' : '−'}${cm(Math.abs(delta))}`, down: delta < 0 } : null };
  });
}

export const recordedCount = (row: BodyMeasurement) => MEASUREMENT_FIELDS.filter(({ key }) => has(row, key)).length;

/** Measurements in the new design over the v1 data and save logic (Phase 5a). */
export function MeasurementsV2() {
  const router = useRouter();
  const { data: rows, isLoading, isError, refetch } = useMeasurements();
  const { data: checkIns } = useDailyCheckIns();
  const [range, setRange] = useState<WeightRange>('weekly');
  const [selected, setSelected] = useState<number | null>(null);
  const [sheet, setSheet] = useState<{ editing: BodyMeasurement | null } | null>(null);
  const [payoff, setPayoff] = useState<string | null>(null);
  const trend = weightTrend(checkIns ?? [], range, localDateString());
  const retry = () => void refetch();
  const state = isLoading ? { kind: 'loading' as const } : isError && rows === undefined ? { kind: 'error' as const, onRetry: retry } : { kind: 'ready' as const };
  return (
    <DesignScreen testID="measurements-v2">
      <MeasurementsView
        state={state}
        refreshError={isError && rows !== undefined ? retry : null}
        payoff={payoff}
        range={range}
        points={trend.points}
        change={trend.change}
        selected={selected}
        latest={latestCards(rows ?? [])}
        history={(rows ?? []).map((row) => {
          const count = recordedCount(row);
          return { id: row.id, title: format(parseLocalDate(row.date), 'd MMMM yyyy'), detail: `${count} ${count === 1 ? 'measurement' : 'measurements'}`, onPress: () => setSheet({ editing: row }) };
        })}
        onRange={(next) => { setRange(next); setSelected(null); }}
        onSelect={setSelected}
        onAdd={() => setSheet({ editing: null })}
        onBack={() => router.back()}
      />
      <MeasurementSheetV2 visible={sheet !== null} editing={sheet?.editing ?? null} previous={rows?.[0] ?? null} onSaved={setPayoff} onClose={() => setSheet(null)} />
    </DesignScreen>
  );
}
