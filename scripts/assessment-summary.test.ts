import assert from 'node:assert/strict';
import test from 'node:test';
import { assessmentSections, sectionsDone } from '../client/src/lib/assessment-summary';
import { questionnaireSections } from '../client/src/lib/questionnaire-data';

const about = (answers: Record<string, unknown>) => assessmentSections(answers)[0];

test('each section counts its answered questions among those shown to this client', () => {
  const section = about({ q2: '29', q3: '162', q4: '  ' });
  assert.deepEqual([section.title, section.answered, section.total], ['About you', 2, 7]);
  assert.equal(assessmentSections({}).length, questionnaireSections.length);
});

test('a question without an answer stays in its place with no answer; a follow-up is counted only when it shows', () => {
  assert.deepEqual(about({ q2: '29' }).rows.slice(0, 2).map((r) => [r.question.id, r.answer]), [['q1', null], ['q2', '29']]);
  const routine = (answers: Record<string, unknown>) => assessmentSections(answers)[3].rows.map((r) => r.question.id);
  assert.ok(!routine({ q28: 'No' }).includes('q29'));
  assert.ok(routine({ q28: 'Yes' }).includes('q29'));
});

test('a rating keeps its range, zero is an answer, and a hidden answer stays apart', () => {
  const eating = assessmentSections({ q51: 0 })[5];
  assert.equal(eating.rows.find((r) => r.question.id === 'q51')!.answer, '0 (0–10)');
  const routine = assessmentSections({ q28: 'No', q29: 'Weekly' })[3];
  assert.deepEqual(routine.earlier.map((r) => [r.question.id, r.answer]), [['q29', 'Weekly']]);
  assert.ok(!routine.rows.some((r) => r.question.id === 'q29'));
});

test('a section is done when it was completed and nothing required is missing', () => {
  const all = questionnaireSections.map((s) => s.id);
  assert.deepEqual(sectionsDone({}, []), { done: 0, total: 10 });
  assert.equal(sectionsDone({}, all).done, 8);   // only About you and Goals have required questions
});
