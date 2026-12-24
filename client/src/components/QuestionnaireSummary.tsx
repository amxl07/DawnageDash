import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import { Button } from '@/components/ui/button';
import { StatusChip } from '@/components/dash/StatusChip';
import { assessmentSections, sectionsDone, type AnswerRow } from '@/lib/assessment-summary';
import type { Answers } from '@/lib/questionnaire-data';

export interface QuestionnaireSummaryProps {
 answers: Answers;
 completed?: string[];
 /** Without it there is no button: a coach only reads. */
 onEdit?: () => void;
 /** The client's first name, when a coach or admin is reading. Without it the words are for the client. */
 owner?: string;
 /** The sections open at the start. */
 open?: string[];
}

function Rows({ rows }: { rows: AnswerRow[] }) {
 return <dl className="divide-y divide-border">
  {rows.map(({ question, guidance, answer }) => <div key={question.id} className="grid gap-1 py-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] sm:gap-4">
   <dt className="text-[13px] text-muted-foreground">
    {question.text}
    {answer !== null && guidance ? <span className="mt-0.5 block text-xs">{guidance}</span> : null}
    {answer !== null && question.placeholder ? <span className="mt-0.5 block text-xs">{question.placeholder}</span> : null}
   </dt>
   <dd className={`whitespace-pre-wrap text-sm [overflow-wrap:anywhere] ${answer === null ? 'text-muted-foreground' : 'text-foreground'}`}>{answer ?? 'Not answered'}</dd>
  </div>)}
 </dl>;
}

export function QuestionnaireSummary({ answers, completed = [], onEdit, owner, open }: QuestionnaireSummaryProps) {
 const sections = assessmentSections(answers);
 const { done, total } = sectionsDone(answers, completed);
 // Under a client's header the page's own title is already an h2.
 const Heading = owner ? 'h3' : 'h2';
 return <div className="space-y-4">
  <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg bg-card p-5 shadow-raised sm:p-6">
   <div className="min-w-0 space-y-2">
    <Heading className="font-display text-lg font-medium leading-6 text-foreground">{owner ? `${owner}'s answers` : 'Your answers'}</Heading>
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
     <StatusChip tone={done === total ? 'success' : 'warning'} label={done === total ? 'Complete' : 'In progress'} />
     <span className="text-[13px] text-muted-foreground">{done} of {total} sections done</span>
    </div>
    {owner ? null : <p className="text-sm text-muted-foreground">Your answers help build your plan. You can update them any time.</p>}
   </div>
   {onEdit ? <Button type="button" onClick={onEdit} variant="outline">Edit answers</Button> : null}
  </div>
  <Accordion type="multiple" defaultValue={open ?? [sections[0].id]} className="space-y-3">
   {sections.map((section) => <AccordionItem key={section.id} value={section.id} className="rounded-lg border-0 bg-card shadow-raised">
    <AccordionTrigger className="min-h-11 gap-3 rounded-lg px-5 py-4 text-left hover:no-underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:px-6">
     <span className="flex flex-1 flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
      <span className="font-display text-lg font-medium leading-6 text-foreground">{section.title}</span>
      <span className="text-xs font-normal tabular-nums text-muted-foreground">{section.answered} of {section.total} answered</span>
     </span>
    </AccordionTrigger>
    <AccordionContent className="px-5 sm:px-6">
     {section.id === 'body_measurements' ? <p className="text-xs text-muted-foreground">Initial measurements in cm · {section.description}</p> : null}
     <Rows rows={section.rows} />
     {section.earlier.length ? <div className="mt-3 border-t border-border pt-4">
      <h4 className="text-sm font-semibold text-foreground">Earlier or currently hidden answers</h4>
      <Rows rows={section.earlier} />
     </div> : null}
    </AccordionContent>
   </AccordionItem>)}
  </Accordion>
 </div>;
}
