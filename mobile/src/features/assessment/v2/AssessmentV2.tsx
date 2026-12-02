import { useLayoutEffect, useState } from 'react';

import { DesignScreen } from '@/design';
import { useCoach } from '@/hooks/useCoach';
import { questionnaireSections, validCompletedSections, visibleQuestions } from '@/lib/questionnaire-data';
import { focusHeader } from '@/lib/focusHeader';
import { useAssessment, type AssessmentExitGuard } from '../useAssessment';
import {
  answerLine, AssessmentFooter, AssessmentLeaveSheet, AssessmentLoadError, AssessmentLoading, AssessmentOverview, AssessmentSection, AssessmentSummary, sectionTitle,
} from './AssessmentViews';

/** The coaching assessment in the new design over `useAssessment` (Phase 5c Rulings 5–8). */
export function AssessmentV2({ onBack, onGuardChange }: { onBack: () => void; onGuardChange?: (guard: AssessmentExitGuard | null) => void }) {
  const a = useAssessment({ onGuardChange });
  const { data: coach } = useCoach();
  const coachName = coach?.kind === 'assigned' ? coach.coach.full_name?.trim().split(/\s+/)[0] || null : null;
  const [inSection, setInSection] = useState(false);
  // v1 moves focus when the index changes; here a section also opens from the overview at the same index.
  useLayoutEffect(() => { if (inSection) focusHeader(a.sectionTitleRef.current); }, [inSection, a.sectionTitleRef]);
  const openSection = (index: number) => { a.setShowSummary(false); a.showSection(index); setInSection(true); };
  const leaveSheet = (
    <AssessmentLeaveSheet visible={Boolean(a.pendingExit) && a.dirty} saving={a.saving}
      onKeep={() => void a.save(false)} onDiscard={a.discard} onStay={() => a.setPendingExit(null)} />
  );

  if (a.loading) return <DesignScreen><AssessmentLoading onBack={onBack} /></DesignScreen>;
  if (a.loadError) return <DesignScreen><AssessmentLoadError onRetry={() => void a.load()} onBack={onBack} /></DesignScreen>;
  if (a.showSummary) {
    return (
      <DesignScreen>
        <AssessmentSummary onBack={() => { a.setShowSummary(false); setInSection(false); }} onEdit={openSection}
          sections={questionnaireSections.map((section) => ({
            title: sectionTitle(section.title),
            rows: visibleQuestions(section, a.saved).map((question) => ({ question: question.text, answer: answerLine(a.saved[question.id]) })),
          }))} />
      </DesignScreen>
    );
  }
  if (!inSection) {
    const complete = validCompletedSections(a.answers, a.completed, questionnaireSections);
    return (
      <DesignScreen>
        <AssessmentOverview done={complete.length} onOpen={openSection} onSummary={() => a.setShowSummary(true)} onBack={onBack}
          sections={questionnaireSections.map((section) => ({ id: section.id, title: sectionTitle(section.title), complete: complete.includes(section.id) }))} />
      </DesignScreen>
    );
  }
  return (
    <DesignScreen scrollRef={a.scrollRef} footer={(
      <AssessmentFooter showBack={a.index > 0} saving={a.saving} last={a.index === a.total - 1}
        onBack={() => a.requestExit(() => a.showSection(a.index - 1))} onSave={() => void a.save(true)} />
    )}>
      <AssessmentSection index={a.index} total={a.total} title={sectionTitle(a.section.title)} coachName={coachName}
        questions={visibleQuestions(a.section, a.answers)} answers={a.answers} errors={a.errors} saveError={a.saveError} titleRef={a.sectionTitleRef}
        onChange={a.setAnswer} onBack={() => a.requestExit(() => setInSection(false))} />
      {leaveSheet}
    </DesignScreen>
  );
}
