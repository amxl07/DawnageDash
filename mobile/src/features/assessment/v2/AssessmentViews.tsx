import type { RefObject } from 'react';
import { Pressable, TextInput, View } from 'react-native';

import { DesignSheet, Icon, PillButton, ProgressTrack, Skeleton, StateCard, SubpageHeading, Surface, Text, useDesignTheme } from '@/design';
import type { Question } from '@/lib/questionnaire-data';
import { designRadius, designType } from '@/theme/tokens';

/** "Section 3: Your Goals" → "Your Goals" (inventory §1.13). */
export const sectionTitle = (title: string) => title.replace(/^Section\s+\d+\s*:\s*/i, '');

/** A stored answer as one line; null when unanswered. */
export function answerLine(value: unknown): string | null {
  if (Array.isArray(value)) return value.length ? value.join(', ') : null;
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : null;
  if (typeof value === 'string') return value.trim() ? value.trim() : null;
  return null;
}

/** −/+ around a typed number, within the question's range; null when nothing has been entered yet (no invented defaults). Stored as text, as v1 types it. */
export function stepAnswer(question: Question, value: unknown, direction: 1 | -1): number | null {
  const current = typeof value === 'number' ? value : typeof value === 'string' && value.trim() ? Number(value) : NaN;
  if (!Number.isFinite(current)) return null;
  const step = Number(question.step) > 0 ? Number(question.step) : 1;
  const next = Math.round((current + direction * step) * 100) / 100;
  return Math.min(question.max ?? Infinity, Math.max(question.min ?? -Infinity, next));
}

export function AssessmentLoading({ onBack }: { onBack: () => void }) {
  return (
    <View testID="assessment-loading" accessible accessibilityRole="progressbar" accessibilityLabel="Loading your assessment" accessibilityState={{ busy: true }}>
      <SubpageHeading kicker="A FULLER PICTURE OF YOU" title="Coaching assessment" onBack={onBack} />
      <View style={{ gap: 12 }}><Skeleton height={120} /><Skeleton height={320} radius="list" /></View>
    </View>
  );
}

export function AssessmentLoadError({ onRetry, onBack }: { onRetry: () => void; onBack: () => void }) {
  return (
    <View>
      <SubpageHeading kicker="A FULLER PICTURE OF YOU" title="Coaching assessment" onBack={onBack} />
      <StateCard icon="clipboard" title="Couldn't load your assessment" message="Check your connection and try again." actionLabel="Try again" onAction={onRetry} />
    </View>
  );
}

/** Inventory §1.13 overview (Phase 5c Ruling 5). */
export function AssessmentOverview({ done, sections, onOpen, onSummary, onBack }: {
  done: number; sections: { id: string; title: string; complete: boolean }[]; onOpen: (index: number) => void; onSummary: () => void; onBack: () => void;
}) {
  const { colors, shadow } = useDesignTheme();
  return (
    <View>
      <SubpageHeading kicker="A FULLER PICTURE OF YOU" title="Coaching assessment" onBack={onBack} />
      <Surface variant="raised" style={{ padding: 19, gap: 8, marginBottom: 14 }}>
        <Text variant="kicker" tone="muted">Your progress</Text>
        <Text variant="bodyStrong" style={{ fontSize: 14 }}>{`${done} of ${sections.length}`}</Text>
        <ProgressTrack value={sections.length ? done / sections.length : 0} accessibilityLabel={`${done} of ${sections.length} sections completed`} />
        <Text tone="muted">You can complete this a section at a time.</Text>
      </Surface>
      <Surface variant="raised" radius="list" style={{ overflow: 'hidden', marginBottom: 14 }}>
        {sections.map((section, index) => (
          <Pressable key={section.id} onPress={() => onOpen(index)} accessibilityRole="button"
            accessibilityLabel={`Section ${index + 1}, ${section.title}, ${section.complete ? 'completed' : 'not completed'}`}
            style={({ pressed }) => ({ minHeight: 68, flexDirection: 'row', alignItems: 'center', gap: 11, paddingVertical: 10, paddingHorizontal: 13, borderTopWidth: index ? 1 : 0, borderTopColor: colors.line, opacity: pressed ? 0.7 : 1 })}>
            <View style={{ width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: section.complete ? colors.ink : colors.sunken, boxShadow: section.complete ? undefined : shadow.inset }}>
              {section.complete ? <Icon name="check" size={16} color={colors.canvas} /> : <Text variant="bodyStrong">{index + 1}</Text>}
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text variant="bodyStrong">{section.title}</Text>
              <Text tone="muted">{section.complete ? 'Completed' : 'Not completed'}</Text>
            </View>
            <Icon name="arrow" size={18} />
          </Pressable>
        ))}
      </Surface>
      <PillButton label="View answer summary" variant="secondary" onPress={onSummary} testID="assessment-summary" />
    </View>
  );
}

function Chip({ label, selected, onPress, role }: { label: string; selected: boolean; onPress: () => void; role: 'radio' | 'checkbox' }) {
  const { colors, shadow } = useDesignTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole={role} accessibilityLabel={label} accessibilityState={role === 'radio' ? { selected } : { checked: selected }}
      style={{ minHeight: 48, paddingHorizontal: 15, borderRadius: designRadius.pill, flexDirection: 'row', alignItems: 'center', gap: 6,
        backgroundColor: selected ? colors.ink : colors.raised, boxShadow: selected ? undefined : shadow.raised }}>
      {selected ? <Icon name="check" size={14} color={colors.canvas} /> : null}
      <Text style={{ color: selected ? colors.canvas : colors.ink }}>{label}</Text>
    </Pressable>
  );
}

/** One real question in the design's controls (Phase 5c Ruling 6). */
export function AssessmentField({ question, value, error, onChange }: { question: Question; value: unknown; error?: string; onChange: (value: unknown) => void }) {
  const { colors, shadow } = useDesignTheme();
  const label = `${question.text}${question.required ? ' *' : ''}`;
  let control: React.ReactNode;
  if (question.type === 'radio' || question.type === 'select') {
    control = (
      <View accessibilityRole="radiogroup" accessibilityLabel={question.text} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {(question.options ?? []).map((option) => <Chip key={option} role="radio" label={option} selected={value === option} onPress={() => onChange(option)} />)}
      </View>
    );
  } else if (question.type === 'multiselect') {
    const chosen = Array.isArray(value) ? (value as string[]) : [];
    control = (
      <View accessibilityLabel={question.text} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {(question.options ?? []).map((option) => (
          <Chip key={option} role="checkbox" label={option} selected={chosen.includes(option)}
            onPress={() => onChange(chosen.includes(option) ? chosen.filter((item) => item !== option) : [...chosen, option])} />
        ))}
      </View>
    );
  } else if (question.type === 'rating') {
    const min = question.min ?? 1;
    const max = question.max ?? 10;
    control = (
      <View accessibilityRole="radiogroup" accessibilityLabel={question.text} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 7 }}>
        {Array.from({ length: max - min + 1 }, (_, index) => min + index).map((option) => {
          const selected = value === option || value === String(option);
          return (
            <Pressable key={option} onPress={() => onChange(option)} accessibilityRole="radio" accessibilityLabel={String(option)} accessibilityState={{ selected }}
              style={{ flexBasis: '17%', flexGrow: 1, height: 48, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: selected ? colors.ink : colors.sunken, boxShadow: selected ? undefined : shadow.inset }}>
              <Text variant="bodyStrong" style={{ color: selected ? colors.canvas : colors.ink }}>{option}</Text>
            </Pressable>
          );
        })}
      </View>
    );
  } else if (question.type === 'number') {
    const round = (icon: 'minus' | 'plus', direction: 1 | -1) => {
      const next = stepAnswer(question, value, direction);
      return (
        <Pressable onPress={() => next !== null && onChange(String(next))} disabled={next === null} accessibilityRole="button" accessibilityState={{ disabled: next === null }}
          accessibilityLabel={`${direction > 0 ? 'Increase' : 'Decrease'} ${question.text}`}
          style={{ width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.raised, boxShadow: shadow.raised, opacity: next === null ? 0.4 : 1 }}>
          <Icon name={icon} size={18} />
        </Pressable>
      );
    };
    control = (
      <View style={{ height: 78, borderRadius: 22, flexDirection: 'row', alignItems: 'center', padding: 8, backgroundColor: colors.sunken, boxShadow: shadow.inset }}>
        {round('minus', -1)}
        <TextInput value={value === undefined || value === null ? '' : String(value)} onChangeText={onChange} keyboardType="decimal-pad" accessibilityLabel={question.text}
          placeholder={question.placeholder ?? 'Enter a number'} placeholderTextColor={colors.muted}
          style={{ flex: 1, textAlign: 'center', ...designType.value, fontSize: 21, color: colors.ink, minHeight: 48 }} />
        {round('plus', 1)}
      </View>
    );
  } else {
    const multiline = question.type === 'textarea';
    control = (
      <TextInput value={typeof value === 'string' || typeof value === 'number' ? String(value) : ''} onChangeText={onChange} accessibilityLabel={question.text}
        placeholder={question.placeholder ?? (multiline ? 'Write your answer…' : '')} placeholderTextColor={colors.muted} multiline={multiline}
        textAlignVertical={multiline ? 'top' : 'center'}
        style={{ ...designType.input, fontSize: 11, color: colors.ink, minHeight: multiline ? 120 : 56, borderRadius: multiline ? designRadius.tile : designRadius.input,
          backgroundColor: colors.sunken, boxShadow: shadow.inset, padding: 16, borderWidth: error ? 1 : 0, borderColor: colors.danger }} />
    );
  }
  return (
    <View>
      <Text variant="bodyStrong" style={{ marginHorizontal: 3, marginBottom: 8 }}>{label}</Text>
      {question.description ? <Text tone="muted" style={{ marginHorizontal: 3, marginTop: -4, marginBottom: 8 }}>{question.description}</Text> : null}
      {control}
      {error ? <Text tone="danger" accessibilityLiveRegion="polite" style={{ marginTop: 6 }}>{error}</Text> : null}
    </View>
  );
}

/** Inventory §1.13 section screen. */
export function AssessmentSection({ index, total, title, coachName, questions, answers, errors, saveError, titleRef, onChange, onBack }: {
  index: number; total: number; title: string; coachName: string | null; questions: Question[]; answers: Record<string, unknown>; errors: Record<string, string>;
  saveError: string | null; titleRef?: RefObject<View | null>; onChange: (id: string, value: unknown) => void; onBack: () => void;
}) {
  const { colors, shadow } = useDesignTheme();
  const percent = Math.round(((index + 1) / total) * 100);
  return (
    <View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Pressable onPress={onBack} accessibilityRole="button" accessibilityLabel="Back to sections"
          style={{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.raised, boxShadow: shadow.raised, transform: [{ scaleX: -1 }] }}>
          <Icon name="arrow" size={20} />
        </Pressable>
        <View style={{ flex: 1, alignItems: 'center' }}>
          <Text tone="muted">{`Section ${index + 1} of ${total}`}</Text>
          <Text variant="bodyStrong" numberOfLines={1}>{title}</Text>
        </View>
        <Text variant="kicker" tone="brandInk" style={{ width: 44, textAlign: 'right' }}>{`${percent}%`}</Text>
      </View>
      <View style={{ marginTop: 16, marginBottom: 27 }}>
        <ProgressTrack value={(index + 1) / total} accessibilityLabel={`Section ${index + 1} of ${total}`} />
      </View>
      <Text variant="kicker" tone="muted">Coaching assessment</Text>
      <View ref={titleRef} accessible focusable accessibilityRole="header" accessibilityLabel={title}>
        <Text variant="headline" style={{ fontSize: 29, lineHeight: 35 }}>{title}</Text>
      </View>
      <Text tone="muted" style={{ marginBottom: 25 }}>{`Your answers help ${coachName ?? 'your coach'} shape a plan around your life.`}</Text>
      <View style={{ gap: 24 }}>
        {questions.map((question) => <AssessmentField key={question.id} question={question} value={answers[question.id]} error={errors[question.id] || undefined} onChange={(value) => onChange(question.id, value)} />)}
      </View>
      {saveError ? <Text tone="danger" accessibilityRole="alert" accessibilityLiveRegion="polite" style={{ marginTop: 16 }}>{saveError}</Text> : null}
    </View>
  );
}

export function AssessmentFooter({ showBack, saving, last, onBack, onSave }: { showBack: boolean; saving: boolean; last: boolean; onBack: () => void; onSave: () => void }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      {showBack ? (
        <Pressable onPress={onBack} disabled={saving} accessibilityRole="button" style={{ width: 76, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}>
          <Text variant="bodyStrong" tone="muted">Back</Text>
        </Pressable>
      ) : null}
      <View style={{ flex: 1 }}>
        <PillButton label={saving ? 'Saving…' : last ? 'Review answers' : 'Save and continue'} disabled={saving} onPress={onSave} testID="assessment-continue" />
      </View>
    </View>
  );
}

export type SummarySection = { title: string; rows: { question: string; answer: string | null }[] };

/** Inventory §1.13 summary (Phase 5c Ruling 8). */
export function AssessmentSummary({ sections, onEdit, onBack }: { sections: SummarySection[]; onEdit: (index: number) => void; onBack: () => void }) {
  const { colors } = useDesignTheme();
  return (
    <View>
      <SubpageHeading kicker="YOUR ANSWERS" title="Assessment summary" onBack={onBack} />
      {sections.map((section, index) => (
        <View key={section.title} style={{ marginBottom: 18 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginHorizontal: 3, marginBottom: 8 }}>
            <Text variant="kicker" tone="brandInk">{String(index + 1).padStart(2, '0')}</Text>
            <Text variant="list" style={{ flex: 1 }}>{section.title}</Text>
            <Pressable onPress={() => onEdit(index)} accessibilityRole="button" accessibilityLabel={`Edit ${section.title}`} style={{ minHeight: 44, minWidth: 44, alignItems: 'flex-end', justifyContent: 'center' }}>
              <Text variant="bodyStrong" tone="brandInk">Edit</Text>
            </Pressable>
          </View>
          <Surface variant="raised" style={{ paddingVertical: 5, paddingHorizontal: 17 }}>
            {section.rows.map((row, rowIndex) => (
              <View key={row.question} style={{ paddingVertical: 12, borderTopWidth: rowIndex ? 1 : 0, borderTopColor: colors.line }}>
                <Text tone="muted">{row.question}</Text>
                <Text tone={row.answer ? 'ink' : 'muted'} selectable>{row.answer ?? 'Not answered'}</Text>
              </View>
            ))}
          </Surface>
        </View>
      ))}
    </View>
  );
}

/** Phase 5c Ruling 7, over v1's exit guard. */
export function AssessmentLeaveSheet({ visible, saving, onKeep, onDiscard, onStay }: { visible: boolean; saving: boolean; onKeep: () => void; onDiscard: () => void; onStay: () => void }) {
  return (
    <DesignSheet visible={visible} onClose={onStay} dismissible={!saving} title="Keep your answers?">
      <Text tone="muted" style={{ marginBottom: 16 }}>Save this section as a draft, or discard your latest changes.</Text>
      <PillButton label={saving ? 'Saving…' : 'Keep answers'} disabled={saving} onPress={onKeep} testID="assessment-keep" />
      <Pressable onPress={onDiscard} disabled={saving} accessibilityRole="button" style={{ minHeight: 44, alignItems: 'center', justifyContent: 'center', marginTop: 4 }}>
        <Text variant="bodyStrong" tone="danger">Discard changes</Text>
      </Pressable>
    </DesignSheet>
  );
}
