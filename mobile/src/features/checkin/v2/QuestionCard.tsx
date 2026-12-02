import { Pressable, View } from 'react-native';

import { Icon, Surface, Text, useDesignTheme } from '@/design';
import { designRadius } from '@/theme/tokens';
import { selectedChoice, type ChoiceQuestion } from './checkin-questions';

/**
 * One check-in question (inventory §1.4 "Question step"): four words in a 2×2 grid. The hidden stacked
 * cards of the prototype are left out (a prototype flaw); the confirm disc shows while the flow advances.
 */
export function QuestionCard({ question, value, onChoose, confirming }: {
  question: ChoiceQuestion;
  value: number | string | null;
  onChoose: (value: number | string) => void;
  confirming: boolean;
}) {
  const { colors } = useDesignTheme();
  const selected = selectedChoice(question, value as never);
  return (
    <Surface variant="raised" style={{ padding: 22, paddingTop: 28, overflow: 'hidden', transform: confirming ? [{ scale: 0.98 }, { translateY: -3 }] : undefined }}>
      {confirming ? <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ position: 'absolute', top: 18, right: 18, width: 54, height: 54, borderRadius: 27, backgroundColor: colors.ink }} /> : null}
      <Text variant="kicker" tone="brandInk">{question.kicker}</Text>
      <Text variant="question" accessibilityRole="header" style={{ marginTop: 12, marginBottom: 8, maxWidth: 280 }}>{question.question}</Text>
      <Text tone="muted" style={{ marginBottom: 27 }}>{question.hint}</Text>
      <View accessibilityRole="radiogroup" accessibilityLabel={question.question} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        {question.choices.map((choice, index) => {
          const isSelected = index === selected;
          const hint = index === 0 ? question.low : index === question.choices.length - 1 ? question.high : undefined;
          return (
            <Pressable
              key={choice.label}
              onPress={() => onChoose(choice.value)}
              accessibilityRole="radio"
              accessibilityLabel={hint ? `${choice.label}, ${hint}` : choice.label}
              accessibilityState={{ selected: isSelected }}
              style={({ pressed }) => ({
                width: '47%', flexGrow: 1, minHeight: question.compact ? 100 : 106, padding: 15, borderRadius: designRadius.tile, justifyContent: 'flex-end',
                backgroundColor: isSelected ? colors.ink : colors.sunken, transform: [{ scale: pressed ? 0.98 : 1 }],
              })}
            >
              {isSelected ? <View style={{ position: 'absolute', top: 13, right: 13 }}><Icon name="check" size={17} color={colors.canvas} /></View> : null}
              <Text variant="button" style={{ color: isSelected ? colors.canvas : colors.ink }}>{choice.label}</Text>
              {hint ? <Text style={{ marginTop: 5, color: isSelected ? colors.canvas : colors.muted, opacity: isSelected ? 0.75 : 1 }}>{hint}</Text> : null}
            </Pressable>
          );
        })}
      </View>
    </Surface>
  );
}
