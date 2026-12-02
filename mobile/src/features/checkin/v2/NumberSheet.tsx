import { BottomSheetTextInput } from '@gorhom/bottom-sheet';
import { useEffect, useRef, useState, type ComponentType } from 'react';
import { Pressable, TextInput, View, type TextInputProps } from 'react-native';

import { DesignSheet, Icon, PillButton, Surface, Text, useDesignTheme } from '@/design';
import { designType } from '@/theme/tokens';
import type { NumberRow } from './checkin-questions';

const REPEAT_MS = 130;

export const formatNumber = (value: number, decimals: number) =>
  value.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });

const roundTo = (value: number, decimals: number) => Number(value.toFixed(decimals));

/**
 * Typed text to a number, or null when empty. Whole-number rows drop grouping commas ("12,500" → 12500); decimal
 * rows read one comma as the decimal mark ("72,4" → 72.4) unless a dot is also there ("1,234.5" → 1234.5).
 */
export function parseTyped(text: string, decimals: number): number | null {
  const trimmed = text.trim().replace(/\s/g, '');
  if (trimmed === '') return null;
  const normal = decimals === 0 || trimmed.includes('.') ? trimmed.replace(/,/g, '') : trimmed.replace(',', '.');
  return /^-?\d*\.?\d+$/.test(normal) ? Number(normal) : NaN;
}

/**
 * The prototype's metric stepper (inventory §1.4): −/+ with press-and-hold repeat every 130 ms, clamped and
 * rounded, or "Type it". Nothing is committed until "Use this value". With no current or last value it
 * opens on typing, so no starting number is invented.
 */
export function NumberStepper({ row, value, last, onUse, Input = TextInput }: {
  row: NumberRow; value: number | null; last: number | null; onUse: (value: number | null) => void; Input?: ComponentType<TextInputProps>;
}) {
  const { colors, shadow } = useDesignTheme();
  const start = value ?? last;
  const [typing, setTyping] = useState(start === null);
  const [current, setCurrent] = useState(start ?? row.min);
  const [text, setText] = useState(start === null ? '' : String(start));
  const [error, setError] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const pressedIn = useRef(false);
  const stop = () => { if (timer.current) clearInterval(timer.current); timer.current = null; };
  useEffect(() => stop, []);

  const step = (direction: 1 | -1) => setCurrent((previous) => roundTo(Math.min(row.max, Math.max(row.min, previous + direction * row.step)), row.decimals));
  const stepper = (direction: 1 | -1) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${direction > 0 ? 'Increase' : 'Decrease'} ${row.label}`}
      onPressIn={() => { pressedIn.current = true; step(direction); stop(); timer.current = setInterval(() => step(direction), REPEAT_MS); }}
      onPressOut={stop}
      // A screen reader activates with onPress only; a finger already stepped on press-in.
      onPress={() => { if (!pressedIn.current) step(direction); pressedIn.current = false; }}
      style={({ pressed }) => ({ width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.sunken, boxShadow: shadow.inset, transform: [{ scale: pressed ? 0.96 : 1 }] })}
    >
      <Icon name={direction > 0 ? 'plus' : 'minus'} size={28} />
    </Pressable>
  );

  const use = () => {
    if (!typing) { onUse(current); return; }
    const parsed = parseTyped(text, row.decimals);
    if (parsed === null) { onUse(null); return; }
    if (!Number.isFinite(parsed) || parsed < row.min || parsed > row.max) {
      setError(`Enter a number from ${formatNumber(row.min, 0)} to ${formatNumber(row.max, 0)}.`);
      return;
    }
    // Never round silently: 12.5 steps or 72.45 kg is a typo to fix, not a value to change.
    if (roundTo(parsed, row.decimals) !== parsed) {
      setError(row.decimals ? `Use up to ${row.decimals} decimal place${row.decimals > 1 ? 's' : ''}.` : 'Enter a whole number.');
      return;
    }
    onUse(parsed);
  };

  return (
    <View style={{ alignItems: 'stretch' }}>
      <Text tone="muted" style={{ textAlign: 'center', marginBottom: 22 }}>
        {last === null ? 'No earlier value yet' : <>Last time <Text variant="bodyStrong">{`${formatNumber(last, row.decimals)} ${row.unit}`}</Text></>}
      </Text>
      {typing ? (
        <Surface variant="sunken" style={{ height: 126, borderRadius: 24, paddingHorizontal: 25, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Input
            value={text}
            onChangeText={(next) => { setText(next); setError(null); }}
            keyboardType="decimal-pad"
            accessibilityLabel={`${row.label} in ${row.unit}`}
            placeholder={last === null ? '' : formatNumber(last, row.decimals)}
            placeholderTextColor={colors.muted}
            maxFontSizeMultiplier={1.6}
            style={[designType.value, { flex: 1, fontSize: 42, lineHeight: 50, textAlign: 'center', color: colors.ink }]}
          />
          <Text tone="muted">{row.unit}</Text>
        </Surface>
      ) : (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          {stepper(-1)}
          <Surface variant="sunken" style={{ flex: 1, height: 126, borderRadius: 24, alignItems: 'center', justifyContent: 'center' }}
            accessible accessibilityLabel={`${formatNumber(current, row.decimals)} ${row.unit}`} accessibilityLiveRegion="polite">
            <Text variant="value" style={{ fontSize: 42, lineHeight: 50, letterSpacing: -1 }}>{formatNumber(current, row.decimals)}</Text>
            <Text tone="muted">{row.unit}</Text>
          </Surface>
          {stepper(1)}
        </View>
      )}
      {error ? <Text tone="danger" accessibilityRole="alert" style={{ textAlign: 'center', marginTop: 8 }}>{error}</Text> : null}
      <Pressable onPress={() => { stop(); setError(null); if (!typing) setText(String(current)); setTyping(!typing); }} accessibilityRole="button"
        style={{ minHeight: 44, alignItems: 'center', justifyContent: 'center', marginVertical: 9 }}>
        <Text variant="bodyStrong" tone="brandInk">{typing ? 'Use stepper' : 'Type it'}</Text>
      </Pressable>
      <PillButton label="Use this value" onPress={use} />
    </View>
  );
}

/** The stepper in the v2 sheet (decision 14): drag down, tap outside or Close dismisses without saving. */
export function NumberSheet({ row, value, last, onUse, onClose }: {
  row: NumberRow | null; value: number | null; last: number | null; onUse: (value: number | null) => void; onClose: () => void;
}) {
  return (
    <DesignSheet visible={row !== null} onClose={onClose} kicker="Your numbers" title={row?.label ?? ''}>
      {row ? <NumberStepper key={row.id} row={row} value={value} last={last} onUse={onUse} Input={BottomSheetTextInput as ComponentType<TextInputProps>} /> : null}
    </DesignSheet>
  );
}
