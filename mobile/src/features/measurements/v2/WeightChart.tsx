import { Pressable, View } from 'react-native';
import Svg, { Circle, Line, Polyline } from 'react-native-svg';

import { Surface, Text, useDesignTheme } from '@/design';
import { formatNumber } from '@/design/NumberStepper';
import { designRadius } from '@/theme/tokens';
import type { WeightPoint } from '../weightTrend';

const W = 336;
const H = 150;
const kg = (value: number) => formatNumber(value, 1, 0);
const signed = (value: number) => `${value > 0 ? '+' : value < 0 ? '−' : ''}${kg(Math.abs(value))} kg`;

/** Inventory §1.11 `.weight-chart`: morning weight with a tappable point per day, week or month (Phase 5a Ruling 6). */
export function WeightChart({ points, change, selected, onSelect }: {
  points: WeightPoint[]; change: number | null; selected: number | null; onSelect: (index: number) => void;
}) {
  const { colors } = useDesignTheme();
  const active = selected !== null && points[selected] ? selected : points.length - 1;
  const values = points.map((point) => point.value);
  const max = Math.max(...values);
  const min = Math.min(...values);
  // At least 0.5 kg tall, centred, so a flat or tiny change doesn't fill the chart (the design's formula otherwise).
  const spread = Math.max(0.5, max - min);
  const top = (max + min) / 2 + spread / 2;
  const x = (index: number) => (points.length > 1 ? 24 + (index * (W - 48)) / (points.length - 1) : W / 2);
  const y = (value: number) => 28 + ((top - value) / spread) * 92;
  return (
    <Surface variant="raised" style={{ paddingTop: 19, paddingHorizontal: 16, paddingBottom: 13 }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
        <View accessible accessibilityLiveRegion="polite">
          <Text variant="kicker" tone="muted">Morning weight</Text>
          <Text variant="value">{points[active] ? `${kg(points[active].value)} kg` : '—'}</Text>
        </View>
        {change !== null ? (
          <View style={{ paddingVertical: 7, paddingHorizontal: 10, borderRadius: designRadius.pill, backgroundColor: colors.soft }}>
            <Text variant="bodyStrong" tone="brandInk" accessibilityLabel={`Change ${signed(change)}`}>{signed(change)}</Text>
          </View>
        ) : null}
      </View>
      {points.length >= 2 ? (
        <>
          <View style={{ height: H, marginTop: 8 }}>
            <Svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
              {[30, 75, 120].map((line) => <Line key={line} x1={20} x2={320} y1={line} y2={line} stroke={colors.line} strokeDasharray="3 5" />)}
              <Polyline points={points.map((point, index) => `${x(index)},${y(point.value)}`).join(' ')} fill="none" stroke={colors.ink} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />
              {points.map((point, index) => {
                const latest = index === points.length - 1;
                return <Circle key={point.key} cx={x(index)} cy={y(point.value)} r={index === active ? 7 : 5} fill={latest ? colors.brand : colors.raised} stroke={latest ? colors.brand : colors.ink} strokeWidth={3} />;
              })}
            </Svg>
            {points.map((point, index) => (
              <Pressable key={point.key} onPress={() => onSelect(index)} accessibilityRole="button" accessibilityState={{ selected: index === active }}
                accessibilityLabel={`${point.label}: ${kg(point.value)} kg`}
                style={{ position: 'absolute', left: `${(x(index) / W) * 100}%`, top: y(point.value) - 22, width: 44, height: 44, marginLeft: -22 }} />
            ))}
          </View>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            {points.map((point) => <Text key={point.key} tone="muted">{point.label}</Text>)}
          </View>
        </>
      ) : (
        <Text tone="muted" style={{ marginTop: 12 }}>Log your morning weight in the check-in to see a trend.</Text>
      )}
    </Surface>
  );
}
