import { useState } from 'react';
import { View } from 'react-native';

import { DesignSheet, PillButton, Text, useDesignTheme } from '@/design';
import { CHECK_IN_QUESTIONS } from '@/features/checkin/v2/checkin-questions';
import { QuestionCard } from '@/features/checkin/v2/QuestionCard';

const ENERGY = CHECK_IN_QUESTIONS.find((question) => question.id === 'energyLevel')!;
const STEPS = [
  ['01', 'How you felt', 'Rate energy and stress. There are no perfect answers.'],
  ['02', 'How you recovered', 'Sleep means the night before the selected day. Record your weight, calories, water, steps and macros each day. All check-in fields are required.'],
  ['03', 'How your day went', 'Record training and nutrition, then review your answers. Log individual workout sets in your workout session.'],
] as const;

/** The practice check-in (Phase 7 Ruling 3). Practice stays inside this sheet: nothing is saved. */
export function CheckInGuideSheetV2({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { colors } = useDesignTheme();
  const [energy, setEnergy] = useState<number | string | null>(null);
  return (
    <DesignSheet visible={visible} onClose={onClose} title="Your daily check-in">
      <Text variant="section" style={{ marginBottom: 6 }}>A small pause. A useful picture.</Text>
      <Text tone="muted" style={{ marginBottom: 16 }}>Tell your coach how your day went. Follow the check-in time you agree on, and answer for the date shown.</Text>
      <View style={{ backgroundColor: colors.soft, borderRadius: 24, padding: 14, marginBottom: 18 }}>
        <Text variant="kicker" tone="brandInk" style={{ marginBottom: 8 }}>Practice — nothing is saved</Text>
        <QuestionCard question={ENERGY} value={energy} onChoose={setEnergy} confirming={false} />
      </View>
      {STEPS.map(([number, title, detail], index) => (
        <View key={number} style={{ flexDirection: 'row', gap: 13, paddingVertical: 14, borderTopWidth: index ? 1 : 0, borderTopColor: colors.line }}>
          <Text variant="kicker" tone="brandInk" style={{ width: 24, letterSpacing: 0 }}>{number}</Text>
          <View style={{ flex: 1 }}><Text variant="bodyStrong">{title}</Text><Text tone="muted">{detail}</Text></View>
        </View>
      ))}
      <View style={{ marginTop: 12 }}><PillButton label="Got it" onPress={onClose} testID="guide-done" /></View>
    </DesignSheet>
  );
}
