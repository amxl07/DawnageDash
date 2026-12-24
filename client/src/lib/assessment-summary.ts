/** The read-only assessment: each section's questions with their answers, and what is counted. */
import {
  hasAnswer, historicalGuidance, questionnaireSections, questionsById, readbackSections, validCompletedSections, visibleQuestions,
  type Answers, type Question,
} from './questionnaire-data';

export interface AnswerRow {
  /** In the wording the question had when it was first asked. */
  question: Question;
  guidance?: string;
  /** null: shown to this client and not answered. */
  answer: string | null;
}

export interface AssessmentSection {
  id: string;
  title: string;
  description: string;
  /** The questions this client is asked now, answered or not. */
  rows: AnswerRow[];
  /** Answers to questions that are no longer asked, or are hidden by another answer. */
  earlier: AnswerRow[];
  answered: number;
  total: number;
}

function row(id: string, value: unknown): AnswerRow {
  const question = questionsById[id];
  const words = Array.isArray(value) ? value.join(', ') : String(value);
  const range = question.type === 'rating' ? ` (${question.min ?? 1}–${question.max ?? 5})` : '';
  return { question, guidance: historicalGuidance(question), answer: hasAnswer(value) ? words + range : null };
}

export function assessmentSections(answers: Answers): AssessmentSection[] {
  return readbackSections(answers).map((section) => {
    const rows = visibleQuestions(section, answers).map((q) => row(q.id, answers[q.id]));
    return {
      id: section.id,
      title: section.title,
      description: section.description,
      rows,
      earlier: section.earlier.map((q) => row(q.id, answers[q.id])),
      answered: rows.filter((r) => r.answer !== null).length,
      total: rows.length,
    };
  });
}

export function sectionsDone(answers: Answers, completed: string[]): { done: number; total: number } {
  return { done: validCompletedSections(answers, completed).length, total: questionnaireSections.length };
}
