import { Pressable, View } from 'react-native';

import { Icon, ListGroup, ListRow, SectionTitle, Segmented, Skeleton, StateCard, SubpageHeading, Surface, Text, useDesignTheme } from '@/design';
import type { WeightPoint, WeightRange } from '../weightTrend';
import { WeightChart } from './WeightChart';

export type MeasurementCard = { key: string; label: string; value: string | null; change: { text: string; down: boolean } | null };
export type MeasurementsViewProps = {
  state: { kind: 'loading' } | { kind: 'error'; onRetry: () => void } | { kind: 'ready' };
  /** Saved rows are shown but the latest refresh failed. */
  refreshError: (() => void) | null;
  payoff: string | null;
  range: WeightRange;
  points: WeightPoint[];
  change: number | null;
  selected: number | null;
  /** Null until there is a first entry. */
  latest: MeasurementCard[] | null;
  history: { id: string; title: string; detail: string; onPress: () => void }[];
  onRange: (range: WeightRange) => void;
  onSelect: (index: number) => void;
  onAdd: () => void;
  onBack: () => void;
};

const RANGES: { value: WeightRange; label: string }[] = [{ value: 'daily', label: 'Daily' }, { value: 'weekly', label: 'Weekly' }, { value: 'monthly', label: 'Monthly' }];

/** Inventory §1.11 Measurements (Phase 5a Rulings 6–8). Props only. */
export function MeasurementsView(props: MeasurementsViewProps) {
  const { colors } = useDesignTheme();
  const heading = <SubpageHeading kicker="PROGRESS" title="Measurements" onBack={props.onBack} />;
  if (props.state.kind === 'loading') {
    return (
      <View testID="progress-skeleton" accessible accessibilityRole="progressbar" accessibilityLabel="Loading measurement progress" accessibilityState={{ busy: true }}>
        {heading}
        <View style={{ gap: 12 }}><Skeleton height={44} /><Skeleton height={240} /><Skeleton height={112} /><Skeleton height={112} /></View>
      </View>
    );
  }
  if (props.state.kind === 'error') return <>{heading}<StateCard icon="chart" title="Measurements didn’t load" actionLabel="Try again" onAction={props.state.onRetry} /></>;
  return (
    <View>
      {heading}
      {props.refreshError ? <StateCard icon="chart" title="Measurements couldn’t refresh" message="Your saved measurements are still shown below. Retry when you’re connected." actionLabel="Try again" onAction={props.refreshError} /> : null}
      {props.payoff ? (
        <Surface variant="raised" style={{ padding: 14, marginBottom: 12, flexDirection: 'row', gap: 8, alignItems: 'center' }}>
          <Icon name="check" size={18} color={colors.success} />
          <Text variant="bodyStrong" accessibilityLiveRegion="polite" style={{ color: colors.success, flex: 1 }}>{props.payoff}</Text>
        </Surface>
      ) : null}
      <Segmented label="Weight range" value={props.range} options={RANGES} onChange={props.onRange} />
      <View style={{ marginTop: 12 }}>
        <WeightChart points={props.points} change={props.change} selected={props.selected} onSelect={props.onSelect} />
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <View style={{ flex: 1 }}><SectionTitle title="Latest measurements" /></View>
        <Pressable onPress={props.onAdd} accessibilityRole="button" testID="measurement-add" hitSlop={4}
          style={{ minHeight: 44, justifyContent: 'center', paddingLeft: 8, marginTop: 18 }}>
          <Text variant="bodyStrong" tone="brandInk">Add measurements</Text>
        </Pressable>
      </View>
      {props.latest ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          {props.latest.map((card) => (
            <Surface key={card.key} variant="raised" style={{ flexBasis: '47%', flexGrow: 1, minHeight: 112, padding: 16, gap: 4 }}
              accessible accessibilityLabel={`${card.label}: ${card.value ? `${card.value} cm` : 'not recorded'}${card.change ? `, ${card.change.text} cm since the previous entry` : ''}`}>
              <Text tone="muted">{card.label}</Text>
              <Text variant="value" style={{ fontSize: 20, lineHeight: 26 }}>{card.value ? `${card.value} cm` : '—'}</Text>
              {card.change ? <Text tone="muted" variant="bodyStrong">{`${card.change.down ? '↓' : '↑'} ${card.change.text}`}</Text> : null}
            </Surface>
          ))}
        </View>
      ) : (
        <StateCard kind="local" icon="chart" title="No measurements yet" message="Your first entry becomes the baseline every future week is compared against." actionLabel="Add your first" onAction={props.onAdd} />
      )}
      {props.history.length ? (
        <>
          <SectionTitle title="History" />
          <ListGroup>
            {props.history.map((row, index) => (
              <ListRow key={row.id} title={row.title} subtitle={row.detail} divider={index > 0} onPress={row.onPress} accessibilityLabel={`${row.title}, ${row.detail}. Edit`} />
            ))}
          </ListGroup>
        </>
      ) : null}
    </View>
  );
}
