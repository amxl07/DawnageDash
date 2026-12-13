import { Pressable, TextInput, View } from 'react-native';

import { Icon, Surface, Text, useDesignTheme } from '@/design';
import { designRadius, designType } from '@/theme/tokens';
import type { FormState } from '../model';
import { CHECK_IN_NUMBERS, selectedChoice, visibleQuestions, type ChoiceQuestion } from './checkin-questions';
import { formatNumber } from '@/design/NumberStepper';
import { fieldFont } from '@/design/fieldFont';

export type ReviewTarget = ChoiceQuestion['id'] | 'numbers';

const GROUPS: { label: string; ids: ChoiceQuestion['id'][] }[] = [
  { label: 'Readiness', ids: ['energyLevel', 'stressLevel'] },
  { label: 'Recovery', ids: ['hungerLevel', 'digestion'] },
  { label: 'Training & nutrition', ids: ['workoutStatus', 'workoutPerformance', 'nutritionScore'] },
];
const SHORT: Record<ChoiceQuestion['id'], string> = {
  energyLevel: 'Energy', stressLevel: 'Stress', hungerLevel: 'Hunger', digestion: 'Digestion',
  workoutStatus: 'Training', workoutPerformance: 'How it went', nutritionScore: 'Nutrition',
};

function Chip({ label, value, onPress }: { label: string; value: string | null; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${label}: ${value ?? 'Not answered'}. Change`}>
      <Surface variant="raised" radius="pill" style={{ minHeight: 44, paddingVertical: 6, paddingHorizontal: 13, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <Text tone="muted">{label}</Text>
        <Text variant="bodyStrong" tone={value ? 'ink' : 'brandInk'}>{value ?? 'Not answered'}</Text>
      </Surface>
    </Pressable>
  );
}

/** Review (inventory §1.4 step 8), plus the optional note for the coach (decision 5). */
export function CheckInReview({ form, onJump, onNote }: { form: FormState; onJump: (target: ReviewTarget) => void; onNote: (notes: string) => void }) {
  const { colors } = useDesignTheme();
  const visible = new Set(visibleQuestions(form).map((question) => question.id));
  const questions = new Map(visibleQuestions(form).map((question) => [question.id, question]));
  const numbers = CHECK_IN_NUMBERS.filter((row) => !row.macro || form[row.id] !== null);
  const group = (label: string, chips: React.ReactNode) => (
    <View key={label} style={{ marginBottom: 18 }}>
      <Text variant="kicker" tone="muted" style={{ marginBottom: 7, marginLeft: 5 }}>{label}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 7 }}>{chips}</View>
    </View>
  );
  return (
    <View>
      <View style={{ alignItems: 'center', marginTop: 2, marginBottom: 20 }}>
        <View style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: colors.ink, alignItems: 'center', justifyContent: 'center', marginBottom: 12 }}>
          <Icon name="check" size={23} color={colors.canvas} />
        </View>
        <Text variant="question" accessibilityRole="header">That’s today.</Text>
        <Text tone="muted">A quick, honest picture for you and your coach.</Text>
      </View>
      {GROUPS.map((entry) => group(entry.label, entry.ids.filter((id) => visible.has(id)).map((id) => {
        const question = questions.get(id)!;
        const index = selectedChoice(question, form[id] as never);
        return <Chip key={id} label={SHORT[id]} value={index >= 0 ? question.choices[index].label : null} onPress={() => onJump(id)} />;
      })))}
      {group('Your numbers', numbers.map((row) => {
        const value = form[row.id];
        return <Chip key={row.id} label={row.label} value={value === null ? null : `${formatNumber(value, row.decimals)} ${row.unit}`} onPress={() => onJump('numbers')} />;
      }))}
      <Text variant="kicker" tone="muted" style={{ marginBottom: 7, marginLeft: 5 }}>Note for your coach</Text>
      <TextInput
        value={form.notes}
        onChangeText={onNote}
        multiline
        maxLength={500}
        accessibilityLabel="Anything to tell your coach? Optional"
        placeholder="Anything to tell your coach? (optional)"
        placeholderTextColor={colors.muted}
        maxFontSizeMultiplier={1.6}
        style={fieldFont([designType.input, { minHeight: 96, borderRadius: designRadius.input, padding: 14, color: colors.ink, backgroundColor: colors.sunken,
          borderWidth: form.notes ? 0 : 1, borderColor: colors.inputEdge, textAlignVertical: 'top' }])}
      />
    </View>
  );
}
