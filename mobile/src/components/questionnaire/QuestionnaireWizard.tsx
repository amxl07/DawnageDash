import { KeyboardAvoidingView, Platform, View } from 'react-native';

import { Button, Card, ErrorState, OptionRow, Screen, Sheet, SheetScrollView, SkeletonCard, Text } from '@/components/ui';
import { MotionReveal } from '@/components/ui/MotionReveal';
import { useAssessment, type AssessmentExitGuard } from '@/features/assessment/useAssessment';
import { questionnaireSections, visibleQuestions, validCompletedSections } from '@/lib/questionnaire-data';
import { spacing } from '@/theme';
import { QuestionField } from './QuestionField';
import { QuestionnaireSummary } from './QuestionnaireSummary';

export type { AssessmentExitGuard };
type QuestionnaireWizardProps = { screenHeader?: React.ReactNode; onGuardChange?: (guard: AssessmentExitGuard | null) => void };
export function QuestionnaireWizard({ screenHeader, onGuardChange }: QuestionnaireWizardProps) {
  const {
    scrollRef, sectionTitleRef, index, section, total, answers, saved, completed, loading, loadError, saving, saveError, errors,
    showSummary, setShowSummary, overview, setOverview, dirty, pendingExit, setPendingExit,
    load, save, requestExit, showSection, setAnswer, discard,
  } = useAssessment({ onGuardChange });

  if (loading) {
    return (
      <Screen>
        {screenHeader}
        <View style={{ gap: spacing.base }}>
          <SkeletonCard lines={2} />
          <SkeletonCard lines={4} />
        </View>
      </Screen>
    );
  }

  if (loadError) {
    return (
      <Screen>
        {screenHeader}
        <ErrorState
          title="Couldn't load your assessment"
          message="Check your connection and try again."
          onRetry={() => void load()}
        />
      </Screen>
    );
  }

  if (showSummary) {
    return (
      <QuestionnaireSummary
        answers={saved}
        completed={completed}
        screenHeader={screenHeader}
        onEdit={() => {
          setShowSummary(false);
          showSection(0);
        }}
      />
    );
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <Screen ref={scrollRef}>
        {screenHeader}
        <View style={{ gap: spacing.sm }}>
          <Button label={validCompletedSections(answers, completed, questionnaireSections).length + ' of ' + total + ' sections complete · View sections'} variant="ghost" onPress={() => setOverview(true)} disabled={saving} />
          {dirty ? <Text variant="bodySm" tone="muted">Unsaved changes</Text> : null}
        </View>

        <MotionReveal revision={index} style={{ gap: spacing.lg }} testID="assessment-section-content">
          <View style={{ gap: spacing.xs, marginTop: spacing.lg }}>
            <View
              ref={sectionTitleRef}
              testID="assessment-section-title"
              accessible
              focusable
              accessibilityRole="header"
            >
              <Text variant="h1" accessibilityElementsHidden>{section.title}</Text>
            </View>
            {section.description ? <Text variant="bodySm" tone="muted">
              {section.description}
            </Text> : null}
          </View>

          <Card style={{ gap: spacing.lg }}>
            {visibleQuestions(section, answers).map((q) => (
              <QuestionField
                key={q.id}
                question={q}
                value={answers[q.id]}
                error={errors[q.id]}
                onChange={(v) => setAnswer(q.id, v)}
              />
            ))}
          </Card>
        </MotionReveal>

        {saveError ? (
          <Text
            variant="bodySm"
            tone="primary"
            accessibilityLiveRegion="polite"
            style={{ marginTop: spacing.base }}
          >
            {saveError}
          </Text>
        ) : null}

        <View style={{ flexDirection: 'row', gap: spacing.sm, marginTop: spacing.lg }}>
          {index > 0 ? (
            <Button
              label="Back"
              variant="secondary"
              onPress={() => requestExit(() => showSection(index - 1))}
              disabled={saving}
              style={{ width: 110 }}
            />
          ) : null}
          <Button
            label={index === total - 1 ? 'Finish' : 'Save & continue'}
            onPress={() => void save(true)}
            loading={saving}
            style={{ flex: 1 }}
          />
        </View>

        <Button
          label="Save draft"
          variant="ghost"
          onPress={() => void save(false)}
          disabled={saving}
          style={{ marginTop: spacing.sm }}
        />
      </Screen>
      <Sheet role="detail" heightRatio={0.9} visible={overview} onClose={() => setOverview(false)} title="Your coaching assessment">
        <SheetScrollView style={{ flex: 1 }} contentContainerStyle={{ gap: spacing.sm, padding: spacing.base, paddingBottom: spacing['2xl'] }} testID="assessment-section-list">
          <Text variant="bodySm" tone="muted">Explore each section in your own time. A completed section can still be edited.</Text>
          {questionnaireSections.map((entry, target) => <OptionRow key={entry.id} label={entry.title + ' · ' + (validCompletedSections(answers, completed, questionnaireSections).includes(entry.id) ? 'Completed' : 'Not completed')} selected={target === index}
            onPress={() => { setOverview(false); requestExit(() => showSection(target)); }} />)}
        </SheetScrollView>
      </Sheet>
      <Sheet role="choice" visible={Boolean(pendingExit) && dirty} onClose={() => { if (!saving) setPendingExit(null); }} title="Keep your answers?" dismissible={!saving}>
        <View style={{ gap: spacing.base, padding: spacing.base }}>
          <Text tone="muted">Save this section as a draft to return to it later. If saving fails, your answers will stay here.</Text>
          {saveError ? <Text tone="destructive" accessibilityLiveRegion="polite">{saveError}</Text> : null}
          <Button label="Save draft & leave" loading={saving} onPress={() => { void save(false); }} />
          <Button label="Discard changes" variant="destructive" disabled={saving} onPress={discard} />
          <Button label="Keep editing" variant="ghost" disabled={saving} onPress={() => setPendingExit(null)} />
        </View>
      </Sheet>
    </KeyboardAvoidingView>
  );
}
