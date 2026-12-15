import type { ReactNode, RefObject } from 'react';
import { Pressable, TextInput, View } from 'react-native';

import { DesignSheet, Icon, PillButton, ProgressTrack, SectionTitle, StateCard, SubpageHeading, Surface, Text, useDesignTheme } from '@/design';
import type { WeeklyField } from '@/components/weekly/steps';
import { designRadius, designType } from '@/theme/tokens';
import { fieldFont } from '@/design/fieldFont';

function Round({ icon, label, onPress }: { icon: 'close' | 'arrow'; label: string; onPress: () => void }) {
  const { colors, shadow } = useDesignTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label}
      style={{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.raised, boxShadow: shadow.raised }}>
      <Icon name={icon} size={20} />
    </Pressable>
  );
}

function Link({ label, onPress, tone = 'brandInk' }: { label: string; onPress: () => void; tone?: 'brandInk' | 'muted' }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={{ minHeight: 44, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 8 }}>
      <Text variant="bodyStrong" tone={tone}>{label}</Text>
    </Pressable>
  );
}

function Check() {
  const { colors } = useDesignTheme();
  return (
    <View style={{ width: 55, height: 55, borderRadius: 28, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.ink, marginBottom: 23 }}>
      <Icon name="check" size={28} color={colors.canvas} />
    </View>
  );
}

export type WeeklyWeek = { id: string; label: string; detail: string };

/** Inventory §1.10 landing (Phase 5a Rulings 4): start this week, past weeks open their answers. */
export function WeeklyLanding({ coachName, reportLabel, weeks, history, onStart, onOpenWeek, onRetryHistory, onBack }: {
  coachName: string | null;
  reportLabel: string;
  weeks: WeeklyWeek[];
  history: 'ready' | 'error';
  onStart: () => void;
  onOpenWeek: (id: string) => void;
  onRetryHistory: () => void;
  onBack: () => void;
}) {
  const { colors } = useDesignTheme();
  return (
    <View>
      <SubpageHeading kicker="COACHING" title="Weekly feedback" onBack={onBack} />
      <Text tone="muted" style={{ marginTop: -8, marginHorizontal: 2, marginBottom: 6 }}>{`A private weekly reflection shared with ${coachName ?? 'your coach'}.`}</Text>
      <Text tone="muted" style={{ marginHorizontal: 2, marginBottom: 14 }}>{reportLabel}</Text>
      <PillButton label="Start this week’s feedback" onPress={onStart} testID="weekly-start" />
      <SectionTitle title="Past weeks" />
      {history === 'error' ? (
        <StateCard icon="clipboard" title={weeks.length ? 'Past check-ins couldn’t refresh' : 'Past check-ins didn’t load'}
          message={weeks.length ? 'Your saved history is still shown below. Retry when you’re connected.' : 'You can still start this week’s check-in, or retry your history.'}
          actionLabel="Try again" onAction={onRetryHistory} />
      ) : null}
      {weeks.length ? (
        <Surface variant="raised" radius="list" style={{ overflow: 'hidden' }}>
          {weeks.map((week, index) => (
            <Pressable key={week.id} onPress={() => onOpenWeek(week.id)} accessibilityRole="button" accessibilityLabel={`${week.label}, ${week.detail}, sent. Open answers`}
              style={({ pressed }) => ({ minHeight: 74, flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12, paddingHorizontal: 14, borderTopWidth: index ? 1 : 0, borderTopColor: colors.line, opacity: pressed ? 0.7 : 1 })}>
              <View style={{ width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.ink }}>
                <Icon name="check" size={16} color={colors.canvas} />
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text variant="bodyStrong">{week.label}</Text>
                <Text tone="muted">{week.detail}</Text>
              </View>
              <Text tone="muted" variant="bodyStrong">Sent</Text>
              <Icon name="arrow" size={18} />
            </Pressable>
          ))}
        </Surface>
      ) : history === 'ready' ? (
        <StateCard kind="local" icon="clipboard" title="No submitted check-ins yet" message="Your submitted weekly check-ins will appear here for easy review." />
      ) : null}
    </View>
  );
}

function Field({ field, value, error, hint, onChange }: { field: WeeklyField; value: string; error?: string; hint?: string; onChange: (value: string) => void }) {
  const { colors, shadow } = useDesignTheme();
  const label = <Text variant="bodyStrong" style={{ marginHorizontal: 3, marginBottom: 9 }}>{field.label}</Text>;
  const choice = (option: string, width: `${number}%`, height: number, radius: number) => {
    const selected = value === option;
    return (
      <Pressable key={option} onPress={() => onChange(option)} accessibilityRole="radio" accessibilityState={{ selected }} accessibilityLabel={option}
        style={{ flexBasis: width, flexGrow: 1, minHeight: height, borderRadius: radius, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 10,
          backgroundColor: selected ? colors.ink : colors.sunken, boxShadow: selected ? shadow.raised : shadow.inset }}>
        {selected && field.type === 'radio' ? <Icon name="check" size={15} color={colors.canvas} /> : null}
        <Text style={{ color: selected ? colors.canvas : colors.ink }}>{option}</Text>
      </Pressable>
    );
  };
  return (
    <View>
      {label}
      {hint ? <Text tone="muted" style={{ marginHorizontal: 3, marginTop: -5, marginBottom: 9 }}>{hint}</Text> : null}
      {field.type === 'radio' ? (
        <View accessibilityRole="radiogroup" accessibilityLabel={field.label} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 9 }}>
          {(field.options ?? []).map((option) => choice(option, '45%', 54, designRadius.pill))}
        </View>
      ) : field.type === 'scale' ? (
        <View accessibilityRole="radiogroup" accessibilityLabel={field.label} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 7 }}>
          {Array.from({ length: 10 }, (_, index) => String(index + 1)).map((option) => choice(option, '17%', 48, 16))}
        </View>
      ) : (
        <TextInput value={value} onChangeText={onChange} accessibilityLabel={field.label} placeholder={field.type === 'number' ? '' : 'Write your answer…'} placeholderTextColor={colors.muted}
          multiline={field.type === 'textarea'} keyboardType={field.type === 'number' ? 'decimal-pad' : 'default'} textAlignVertical={field.type === 'textarea' ? 'top' : 'center'}
          style={fieldFont({ ...designType.input, fontSize: 12, color: colors.ink, minHeight: field.type === 'textarea' ? 126 : 56, borderRadius: field.type === 'textarea' ? designRadius.tile : designRadius.input,
            backgroundColor: colors.sunken, boxShadow: shadow.inset, padding: 16, borderWidth: error ? 1 : 0, borderColor: colors.danger })} />
      )}
      {error ? <Text tone="danger" accessibilityLiveRegion="polite" style={{ marginTop: 6 }}>{error}</Text> : null}
    </View>
  );
}

/** Inventory §1.10 flow: top bar, 5 px progress, intro and the step's real questions (Phase 5a Ruling 1). */
export function WeeklyStep({ step, total, title, fields, form, errors, hint, onChange, onClose, notices, backToReview, errorSummaryRef, stepTitleRef }: {
  step: number;
  total: number;
  title: string;
  fields: WeeklyField[];
  form: Record<string, string>;
  errors: Record<string, string | undefined>;
  hint: (field: WeeklyField) => string | undefined;
  onChange: (key: string, value: string) => void;
  onClose: () => void;
  notices?: ReactNode;
  backToReview: (() => void) | null;
  errorSummaryRef?: RefObject<View | null>;
  stepTitleRef?: RefObject<View | null>;
}) {
  const percent = Math.round(((step + 1) / total) * 100);
  const hasErrors = Object.values(errors).some(Boolean);
  return (
    <View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Round icon="close" label="Close weekly feedback" onPress={onClose} />
        <View style={{ flex: 1, alignItems: 'center' }}>
          <Text tone="muted">{`Step ${step + 1} of ${total}`}</Text>
          <Text variant="bodyStrong">{title}</Text>
        </View>
        <Text variant="kicker" tone="brandInk" style={{ width: 44, textAlign: 'right' }}>{`${percent}%`}</Text>
      </View>
      <View style={{ marginTop: 16, marginBottom: 27 }}>
        <ProgressTrack value={(step + 1) / total} accessibilityLabel={`Step ${step + 1} of ${total}`} />
      </View>
      <Text variant="kicker" tone="brandInk">Weekly feedback</Text>
      <View ref={stepTitleRef} testID="weekly-step-title" accessible focusable accessibilityRole="header" accessibilityLabel={title}>
        <Text variant="headline" style={{ fontSize: 29, lineHeight: 35 }}>{title}</Text>
      </View>
      <Text tone="muted" style={{ marginBottom: 25 }}>Take your time. A few honest words are enough.</Text>
      {backToReview ? <View style={{ alignItems: 'flex-start', marginTop: -16, marginBottom: 12 }}><Link label="Back to review" onPress={backToReview} /></View> : null}
      {notices}
      {hasErrors ? (
        <View ref={errorSummaryRef} accessible focusable accessibilityRole="alert" accessibilityLiveRegion="polite" style={{ marginBottom: 16 }}>
          <Text tone="danger">Please correct the highlighted fields before continuing.</Text>
        </View>
      ) : null}
      <View style={{ gap: 23 }}>
        {fields.map((field) => <Field key={field.key} field={field} value={form[field.key] ?? ''} error={errors[field.key]} hint={hint(field)} onChange={(value) => onChange(field.key, value)} />)}
      </View>
    </View>
  );
}

/** The flow footer: Back and Continue (or Review answers), with the draft state. */
export function WeeklyFooter({ status, backLabel, onBack, primaryLabel, onPrimary }: {
  status: string | null; backLabel: string | null; onBack: () => void; primaryLabel: string; onPrimary: () => void;
}) {
  return (
    <View style={{ gap: 6 }}>
      {status ? <Text tone="muted" accessibilityLiveRegion="polite" style={{ textAlign: 'center' }}>{status}</Text> : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        {backLabel ? <View style={{ width: 76 }}><Link label={backLabel} tone="muted" onPress={onBack} /></View> : null}
        <View style={{ flex: 1 }}><PillButton label={primaryLabel} onPress={onPrimary} testID="weekly-continue" /></View>
      </View>
    </View>
  );
}

export type WeeklyReviewSection = { step: number; title: string; rows: { question: string; answer: string | null }[] };

/** Inventory §1.10 review (Phase 5a Ruling 2). */
export function WeeklyReview({ sections, sending, error, notices, onEdit, onSend, onBack }: {
  sections: WeeklyReviewSection[]; sending: boolean; error: string | null; notices?: ReactNode; onEdit: (step: number) => void; onSend: () => void; onBack: () => void;
}) {
  const { colors } = useDesignTheme();
  return (
    <View>
      <SubpageHeading kicker="ONE LAST LOOK" title="Review feedback" onBack={onBack} />
      {notices}
      {sections.map((section) => (
        <View key={section.step} style={{ marginBottom: 18 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 8, marginHorizontal: 3 }}>
            <View style={{ flex: 1 }}>
              <Text tone="muted">{`STEP ${section.step + 1}`}</Text>
              <Text variant="list">{section.title}</Text>
            </View>
            <Pressable onPress={() => onEdit(section.step)} accessibilityRole="button" accessibilityLabel={`Edit ${section.title}`} style={{ minHeight: 44, minWidth: 44, justifyContent: 'center', alignItems: 'flex-end' }}>
              <Text variant="bodyStrong" tone="brandInk">Edit</Text>
            </Pressable>
          </View>
          <Surface variant="raised" style={{ paddingVertical: 5, paddingHorizontal: 17 }}>
            {section.rows.map((row, index) => (
              <View key={row.question} style={{ paddingVertical: 13, borderTopWidth: index ? 1 : 0, borderTopColor: colors.line }}>
                <Text tone="muted">{row.question}</Text>
                <Text tone={row.answer ? 'ink' : 'muted'} selectable>{row.answer ?? 'No answer yet'}</Text>
              </View>
            ))}
          </Surface>
        </View>
      ))}
      {error ? <Text tone="danger" accessibilityRole="alert" accessibilityLiveRegion="polite" style={{ marginBottom: 10 }}>{error}</Text> : null}
      <PillButton label={sending ? 'Sending…' : 'Send to coach'} disabled={sending} onPress={onSend} testID="weekly-send" />
    </View>
  );
}

/** Inventory §1.10 "Sent" (Phase 5a Ruling 5). */
export function WeeklySent({ coachName, weekLabel, onDone, onMeasurements, onPhotos }: {
  coachName: string | null; weekLabel: string; onDone: () => void; onMeasurements: () => void; onPhotos: () => void;
}) {
  return (
    <View style={{ paddingTop: 110, alignItems: 'center' }}>
      <Check />
      <Text variant="kicker" tone="brandInk">Weekly feedback</Text>
      <Text variant="headline" accessibilityRole="header" style={{ fontSize: 30, textAlign: 'center' }}>{coachName ? `Sent to ${coachName}` : 'Sent to your coach'}</Text>
      <Text tone="muted" style={{ textAlign: 'center', maxWidth: 285, marginTop: 6 }}>Your reflections are with your coach. You can return to them any time.</Text>
      <Surface variant="raised" style={{ alignSelf: 'stretch', padding: 20, marginTop: 26, marginBottom: 17 }}>
        <Text variant="kicker" tone="brandInk">{weekLabel}</Text>
        <Text variant="bodyStrong" style={{ fontSize: 14, lineHeight: 20 }}>Weekly feedback sent</Text>
        <Text tone="muted">Today · just now</Text>
      </Surface>
      <View style={{ alignSelf: 'stretch' }}>
        <PillButton label="Back to You" onPress={onDone} />
        <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 12, marginTop: 4 }}>
          <Link label="Add measurements" onPress={onMeasurements} />
          <Link label="Add progress photos" onPress={onPhotos} />
        </View>
      </View>
    </View>
  );
}

/** A sent week's answers (v1 shows them in its history too). */
export function WeeklyAnswersSheet({ week, onClose }: { week: { label: string; sections: WeeklyReviewSection[] } | null; onClose: () => void }) {
  const { colors } = useDesignTheme();
  return (
    <DesignSheet visible={week !== null} onClose={onClose} kicker="Weekly feedback" title={week?.label ?? ''}>
      {week?.sections.map((section) => (
        <View key={section.step} style={{ marginBottom: 14 }}>
          <Text variant="kicker" tone="muted" style={{ marginBottom: 4 }}>{section.title}</Text>
          {section.rows.map((row, index) => (
            <View key={row.question} style={{ paddingVertical: 10, borderTopWidth: index ? 1 : 0, borderTopColor: colors.line }}>
              <Text tone="muted">{row.question}</Text>
              <Text selectable>{row.answer ?? ''}</Text>
            </View>
          ))}
        </View>
      ))}
    </DesignSheet>
  );
}
