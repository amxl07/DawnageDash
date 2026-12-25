import { useEffect, useId, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, GripVertical, Plus, Trash2 } from "lucide-react";
import {
  DndContext, closestCenter, KeyboardSensor, PointerSensor,
  useSensor, useSensors, type DragEndEvent,
} from "@dnd-kit/core";
import {
  arrayMove, SortableContext, sortableKeyboardCoordinates,
  useSortable, verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { AssignTemplateToClientsDialog } from "@/components/AssignTemplateToClientsDialog";
import { PushToGlobalDialog } from "@/components/PushToGlobalDialog";
import { StatusChip } from "@/components/dash/StatusChip";
import { ExerciseRow } from "@/components/training/ExerciseRow";
import { DayHeading, PlanDayCard } from "@/components/training/PlanDayCard";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import {
  useAssignWorkoutToClients, useCloneWorkoutToMine, usePushWorkoutToGlobal, useSaveWorkoutTemplate, useWorkoutTemplateDetail,
  type DayPlan, type Exercise, type WorkoutHierarchyKey,
} from "@/hooks/useTemplates";
import { setsReps } from "@/lib/workout-facts";
import { templateTitle, typeLine } from "@/lib/workout-templates";

export interface WorkoutTemplateTableProps {
  templateKey: WorkoutHierarchyKey;
  /** It was made with "New template" just now, so a read that finds nothing is what's expected. */
  isNew: boolean;
  canEdit: boolean;
  scope: "global" | "mine";
  coachId: string | null;
  canEditGlobal: boolean;
  onCloned: (key: WorkoutHierarchyKey) => void;
  /** On a phone, where the list is above the template. */
  onBack: () => void;
  /** Goes up each time the title should take the focus and be brought into view. */
  focusRequest: number;
}

const newId = () => `new-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

/** One workout template: its name, what can be done with it, and its days. Nothing can be done with it until it has been read. */
export function WorkoutTemplateTable({ templateKey, isNew, canEdit, scope, coachId, canEditGlobal, onCloned, onBack, focusRequest }: WorkoutTemplateTableProps) {
  const { toast } = useToast();
  const { data, isError, isStale, isFetching, fetchStatus, refetch } = useWorkoutTemplateDetail(templateKey);
  const saveTemplate = useSaveWorkoutTemplate();
  const pushToGlobal = usePushWorkoutToGlobal();
  const assignToClients = useAssignWorkoutToClients();
  const cloneToMine = useCloneWorkoutToMine();

  /** null until the template has been read. */
  const [days, setDays] = useState<DayPlan[] | null>(null);
  const [openDays, setOpenDays] = useState<string[] | null>(null);
  const [hasChanges, setHasChanges] = useState(false);
  const [saved, setSaved] = useState(false);
  const [dialog, setDialog] = useState<"share" | "assign" | "copy" | null>(null);
  const [cloneName, setCloneName] = useState("");

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  // Only a read that is up to date fills the editor: a copy kept from before a save, waiting to be read again, could be saved over the newer one.
  const applied = useRef<DayPlan[]>();
  // What is on screen and not saved is never replaced by a read.
  const unsaved = useRef(hasChanges);
  unsaved.current = hasChanges;
  const latest = useRef(days);
  latest.current = days;
  useEffect(() => {
    if (!data || isStale) return;
    // A read is used once. The exception: "New template" with the name and choice of the one open, which has gone, starts it empty.
    if (applied.current === data && !(isNew && data.length === 0)) return;
    applied.current = data;
    if (unsaved.current) return;
    if (data.length > 0) {
      setDays(data.map((d) => ({ ...d, exercises: d.exercises.map((ex, i) => ({ ...ex, id: ex.id || `ex-${d.dayNumber}-${i}-${Date.now()}` })) })));
      setOpenDays((open) => open ?? [String(data[0].dayNumber)]);
      setHasChanges(false);
    } else if (isNew) {
      setDays(Array.from({ length: templateKey.daysPerWeek }, (_, i) => ({ id: newId(), dayNumber: i + 1, focus: "", exercises: [] })));
      setOpenDays(["1"]);
      setHasChanges(true);   // it has never been saved
    }
  }, [data, isStale, isNew, templateKey.daysPerWeek]);

  const gone = !isNew && !saved && !isStale && data?.length === 0;
  const ready = days !== null && !gone;
  const queryClient = useQueryClient();
  // Someone else deleted it: the list still has it.
  useEffect(() => {
    if (gone) void queryClient.invalidateQueries({ queryKey: ["workoutTemplateList"] });
  }, [gone, queryClient]);
  const stored = saved || (data?.length ?? 0) > 0;

  const title = templateTitle(templateKey);
  const titleId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (!focusRequest) return;
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView({ block: "start" });
  }, [focusRequest]);

  const assignButton = useRef<HTMLButtonElement>(null);
  const copyButton = useRef<HTMLButtonElement>(null);
  const shareButton = useRef<HTMLButtonElement>(null);
  const addDayButton = useRef<HTMLButtonElement>(null);

  const edit = (change: (days: DayPlan[]) => DayPlan[]) => {
    setDays((prev) => (prev ? change(prev) : prev));
    setHasChanges(true);
  };
  const editDay = (dayNumber: number, change: (day: DayPlan) => DayPlan) => edit((all) => all.map((d) => (d.dayNumber === dayNumber ? change(d) : d)));

  const addDay = () => {
    const next = Math.max(0, ...(days ?? []).map((d) => d.dayNumber)) + 1;
    edit((all) => [...all, { id: newId(), dayNumber: next, focus: "", exercises: [] }]);
    setOpenDays((open) => [...(open ?? []), String(next)]);
  };
  const removeDay = (dayNumber: number) => {
    if (!days || days.length <= 1) return;
    edit((all) => all.filter((d) => d.dayNumber !== dayNumber).map((d, i) => ({ ...d, dayNumber: i + 1 })));
    setOpenDays(["1"]);
    addDayButton.current?.focus();
  };

  const failed = (title: string) => (err: unknown) => toast({ title, description: err instanceof Error ? err.message : (err as { message?: string })?.message, variant: "destructive" });

  const handleSave = async () => {
    if (!days) return;
    const sent = days;
    try {
      await saveTemplate.mutateAsync({ key: templateKey, days: sent });
      setSaved(true);
      if (latest.current === sent) setHasChanges(false);   // what was typed meanwhile is still to be saved
      toast({ title: "Template saved" });
    } catch (err) {
      failed("Couldn't save the template")(err);
    }
  };

  const handleShare = async () => {
    try {
      await pushToGlobal.mutateAsync(templateKey);
      toast({ title: "Shared with all coaches", description: `“${title}” is now a shared template.` });
    } catch (err) {
      failed("Couldn't share the template")(err);
    }
  };

  const handleAssign = async (clientIds: string[]) => {
    if (!days) return;
    try {
      await assignToClients.mutateAsync({ key: templateKey, days, clientIds });
      toast({ title: `Assigned to ${clientIds.length} ${clientIds.length === 1 ? "client" : "clients"}`, description: `“${title}” is now their workout plan.` });
    } catch (err) {
      failed("Couldn't assign the template")(err);
    }
  };

  const handleCopy = async () => {
    if (!cloneName.trim() || !coachId) return;
    try {
      const newKey = await cloneToMine.mutateAsync({ sourceKey: templateKey, newName: cloneName.trim(), targetCoachId: coachId });
      toast({ title: "Copied to your templates" });
      setDialog(null);
      onCloned(newKey);
    } catch (err) {
      failed("Couldn't copy the template")(err);
    }
  };

  const count = days?.length ?? templateKey.daysPerWeek;
  const label = `${title} (${count}-day)`;

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <Button variant="ghost" size="sm" className="-mb-2 -ml-2 self-start max-sm:min-h-11 lg:hidden" onClick={onBack}>
        <ArrowLeft aria-hidden />Back to the list
      </Button>
      <section aria-labelledby={titleId} className="flex flex-wrap items-center gap-3.5 rounded-lg bg-card px-5 py-[18px] text-sm shadow-raised">
        <div className="flex min-w-0 grow basis-[260px] flex-col items-start gap-1.5">
          <h2 ref={heading} id={titleId} tabIndex={-1} className="scroll-mt-24 font-display text-[21px] font-medium leading-7 text-foreground outline-none [overflow-wrap:anywhere] focus-visible:ring-2 focus-visible:ring-ring">{title}</h2>
          <div className="flex flex-wrap items-center gap-2">
            <StatusChip tone={scope === "global" ? "neutral" : "brand"} label={scope === "global" ? "Shared" : "Yours"} dot={false} />
            <span role="status" className="empty:-ml-2">{ready && canEdit && hasChanges ? <StatusChip tone="warning" label={stored ? "Unsaved changes" : "Not saved yet"} /> : null}</span>
            <span className="text-muted-foreground">
              {templateKey.level} · {typeLine(templateKey)} · {count} {count === 1 ? "day" : "days"}
            </span>
          </div>
        </div>
        {ready ? (
          <div className="flex flex-wrap items-center gap-2.5">
            <Button ref={assignButton} variant="secondary" onClick={() => setDialog("assign")}>Assign to clients</Button>
            {scope === "global" && coachId ? (
              <Button ref={copyButton} variant="secondary" onClick={() => { setCloneName(templateKey.templateName ? `${templateKey.templateName} (Copy)` : ""); setDialog("copy"); }}>
                Copy to your templates
              </Button>
            ) : null}
            {scope === "mine" && canEditGlobal ? (
              <Button ref={shareButton} variant="secondary" className="h-auto whitespace-normal aria-disabled:opacity-50" aria-disabled={pushToGlobal.isPending} onClick={() => { if (!pushToGlobal.isPending) setDialog("share"); }}>
                {pushToGlobal.isPending ? "Sharing…" : "Share a copy with all coaches"}
              </Button>
            ) : null}
            {canEdit ? (
              <Button onClick={() => void handleSave()} disabled={!hasChanges || saveTemplate.isPending}>
                {saveTemplate.isPending ? "Saving…" : "Save template"}
              </Button>
            ) : null}
          </div>
        ) : null}
        {ready && !canEdit ? <p className="basis-full text-xs text-muted-foreground">Only some coaches can change shared templates. Copy it to make your own version.</p> : null}
      </section>

      {gone ? (
        <p role="status" className="rounded-lg bg-card p-5 text-sm text-muted-foreground shadow-raised">This template isn't there any more. Someone may have deleted it.</p>
      ) : !days ? (
        isError && !isFetching ? (
          <section role="alert" className="flex flex-wrap items-center gap-3 rounded-lg bg-card p-5 text-sm text-danger shadow-raised">
            Couldn't load this template.
            <Button size="sm" variant="outline" className="max-sm:min-h-11" onClick={() => void refetch()}>Retry</Button>
          </section>
        ) : (
          <div role="status" aria-label="Loading the template" className="flex flex-col gap-3">
            {fetchStatus === "paused" ? <p className="text-sm text-muted-foreground">Waiting for a connection.</p> : null}
            {[0, 1, 2].map((i) => <Skeleton key={i} className="h-[72px] rounded-lg bg-card" />)}
          </div>
        )
      ) : (
        <>
          <Accordion type="multiple" value={openDays ?? []} onValueChange={setOpenDays} className="space-y-3">
            {days.map((day) => (
              <AccordionItem key={day.id} value={String(day.dayNumber)} className="border-0" data-testid={`template-day-${day.dayNumber}`}>
                <PlanDayCard
                  heading={
                    <AccordionTrigger className="min-h-11 py-1 hover:no-underline">
                      <DayHeading dayNumber={day.dayNumber} focus={day.focus || (day.exercises.length ? undefined : canEdit ? "No exercises yet" : "Rest day")} count={day.exercises.length} />
                    </AccordionTrigger>
                  }
                  action={canEdit && days.length > 1 ? (
                    <Button variant="ghost" size="icon" className="shrink-0 text-muted-foreground hover:text-danger" aria-label={`Remove day ${day.dayNumber}`} onClick={() => removeDay(day.dayNumber)}>
                      <Trash2 aria-hidden />
                    </Button>
                  ) : undefined}
                >
                  <AccordionContent className="space-y-2 pb-1 pt-3">
                    <Day day={day} canEdit={canEdit} sensors={sensors} onChange={(change) => editDay(day.dayNumber, change)} />
                  </AccordionContent>
                </PlanDayCard>
              </AccordionItem>
            ))}
          </Accordion>
          {canEdit ? (
            <Button ref={addDayButton} variant="secondary" className="self-start" onClick={addDay}><Plus aria-hidden />Add day</Button>
          ) : null}
        </>
      )}

      <PushToGlobalDialog
        open={dialog === "share"}
        onOpenChange={(open) => setDialog(open ? "share" : null)}
        onConfirm={() => void handleShare()}
        isPending={pushToGlobal.isPending}
        templateLabel={label}
        unsaved={hasChanges}
        returnFocus={() => shareButton.current?.focus()}
      />
      <AssignTemplateToClientsDialog
        open={dialog === "assign"}
        onOpenChange={(open) => setDialog(open ? "assign" : null)}
        onConfirm={handleAssign}
        templateLabel={label}
        unsaved={hasChanges && canEdit}
        returnFocus={() => assignButton.current?.focus()}
      />
      <Dialog open={dialog === "copy"} onOpenChange={(open) => setDialog(open ? "copy" : null)}>
        <DialogContent className="sm:max-w-md" onCloseAutoFocus={(e) => { e.preventDefault(); copyButton.current?.focus(); }}>
          <form className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); void handleCopy(); }}>
            <DialogHeader>
              <DialogTitle className="pr-6 leading-6">Copy to your templates</DialogTitle>
              <DialogDescription>
                Make your own copy of this shared template, which you can change.{hasChanges && canEdit ? " Unsaved changes aren't copied." : ""}
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-2">
              <Label htmlFor="copy-template-name">Template name</Label>
              <Input id="copy-template-name" required value={cloneName} onChange={(e) => setCloneName(e.target.value)} autoFocus />
            </div>
            <DialogFooter className="gap-2 sm:space-x-0">
              <Button type="button" variant="secondary" onClick={() => setDialog(null)}>Cancel</Button>
              <Button type="submit" disabled={!cloneName.trim() || cloneToMine.isPending}>{cloneToMine.isPending ? "Copying…" : "Copy"}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

interface DayProps {
  day: DayPlan;
  canEdit: boolean;
  sensors: ReturnType<typeof useSensors>;
  onChange: (change: (day: DayPlan) => DayPlan) => void;
}

/** What is inside an open day: its focus and its exercises, as fields when they can be changed. */
function Day({ day, canEdit, sensors, onChange }: DayProps) {
  const add = useRef<HTMLButtonElement>(null);
  if (!canEdit) {
    if (!day.exercises.length) return <p className="py-4 text-center text-sm text-muted-foreground">Rest day</p>;
    return (
      <>
        {day.exercises.map((ex, i) => (
          <ExerciseRow key={ex.id} number={i + 1} name={ex.name || "Exercise without a name"} target={setsReps(ex.sets, ex.reps)} notes={ex.notes || undefined} videoLink={ex.videoLink || undefined} />
        ))}
      </>
    );
  }

  const handleDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    onChange((d) => ({ ...d, exercises: arrayMove(d.exercises, d.exercises.findIndex((ex) => ex.id === active.id), d.exercises.findIndex((ex) => ex.id === over.id)) }));
  };

  return (
    <>
      <div className="space-y-1">
        <Label htmlFor={`focus-${day.id}`} className="text-xs text-muted-foreground">Focus of day {day.dayNumber}</Label>
        <Input id={`focus-${day.id}`} value={day.focus} onChange={(e) => onChange((d) => ({ ...d, focus: e.target.value }))} placeholder="For example: legs" />
      </div>
      {day.exercises.length === 0 ? (
        <p className="py-4 text-center text-sm text-muted-foreground">No exercises yet</p>
      ) : (
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
          <SortableContext items={day.exercises.map((ex) => ex.id)} strategy={verticalListSortingStrategy}>
            {day.exercises.map((ex, i) => (
              <SortableExercise
                key={ex.id}
                id={`${day.id}-${ex.id}`}
                exercise={ex}
                number={i + 1}
                onUpdate={(field, value) => onChange((d) => ({ ...d, exercises: d.exercises.map((other) => (other.id === ex.id ? { ...other, [field]: value } : other)) }))}
                onRemove={() => { onChange((d) => ({ ...d, exercises: d.exercises.filter((other) => other.id !== ex.id) })); add.current?.focus(); }}
              />
            ))}
          </SortableContext>
        </DndContext>
      )}
      <Button
        ref={add}
        variant="secondary"
        className="w-full"
        onClick={() => onChange((d) => ({ ...d, exercises: [...d.exercises, { id: newId(), name: "", sets: "3", reps: "10" }] }))}
      >
        <Plus aria-hidden />Add exercise
      </Button>
    </>
  );
}

interface SortableExerciseProps {
  /** For the fields' labels. */
  id: string;
  exercise: Exercise;
  number: number;
  onUpdate: (field: keyof Exercise, value: string) => void;
  onRemove: () => void;
}

function SortableExercise({ id, exercise, number, onUpdate, onRemove }: SortableExerciseProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: exercise.id });
  const name = exercise.name || `exercise ${number}`;
  const field = (key: keyof Exercise, label: string, props: { placeholder?: string; className?: string } = {}) => (
    <div className={props.className ?? "space-y-1"}>
      <Label htmlFor={`${id}-${key}`} className="text-xs text-muted-foreground">{label}</Label>
      <Input id={`${id}-${key}`} value={exercise[key] ?? ""} onChange={(e) => onUpdate(key, e.target.value)} placeholder={props.placeholder} className="bg-card" />
    </div>
  );
  return (
    <div ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.5 : 1 }} className={isDragging ? "rounded-lg shadow-float" : ""}>
      <ExerciseRow
        number={number}
        name={exercise.name}
        handle={
          <button
            type="button"
            className="flex h-11 w-11 shrink-0 cursor-grab touch-none items-center justify-center rounded-md text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:cursor-grabbing"
            {...attributes}
            {...listeners}
            aria-label={`Move ${name}`}
          >
            <GripVertical className="h-5 w-5" aria-hidden />
          </button>
        }
        actions={
          <Button variant="ghost" size="icon" className="shrink-0 text-muted-foreground hover:text-danger" onClick={onRemove} aria-label={`Remove ${name}`}>
            <Trash2 aria-hidden />
          </Button>
        }
      >
        <div className="space-y-2">
          <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
            {field("name", "Exercise name", { className: "col-span-2 space-y-1" })}
            {field("sets", "Sets", { placeholder: "3" })}
            {field("reps", "Reps", { placeholder: "10-12" })}
          </div>
          {field("videoLink", "Video link", { placeholder: "YouTube address" })}
          <div className="space-y-1">
            <Label htmlFor={`${id}-notes`} className="text-xs text-muted-foreground">Notes and instructions (optional)</Label>
            <Textarea id={`${id}-notes`} value={exercise.notes ?? ""} onChange={(e) => onUpdate("notes", e.target.value)} className="min-h-[60px] resize-y bg-card" placeholder="Alternatives, cues or links" />
          </div>
        </div>
      </ExerciseRow>
    </div>
  );
}
