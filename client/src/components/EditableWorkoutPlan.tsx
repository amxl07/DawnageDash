import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Edit2, Save, X, Plus, Trash2, Loader2, GripVertical } from "lucide-react";
import { ExerciseRow } from "@/components/training/ExerciseRow";
import { DayHeading, PlanDayCard } from "@/components/training/PlanDayCard";
import { setsReps } from "@/lib/workout-facts";
import { supabase } from "@/lib/supabase";
import { whileGoing } from "@/lib/work-going";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  DragEndEvent,
} from '@dnd-kit/core';
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';

interface Exercise {
  id: string;
  name: string;
  sets: number;
  reps: string;
  videoLink?: string;
  notes?: string;
}

interface DayWorkout {
  id: string;
  dayNumber: number;
  focus: string;
  exercises: Exercise[];
  isTemplate?: boolean;
}

type WorkoutType = string;
type SubCategory = string | null;

interface EditableWorkoutPlanProps {
  initialPlan: DayWorkout[];
  level: string;
  workoutType: WorkoutType;
  subCategory: SubCategory;
  daysPerWeek: number;
  onSave?: (plan: DayWorkout[]) => void;
  isReadOnly?: boolean;
  /** The plan is being read again. An edit begun now would start from the old days, and the new ones would be ignored. */
  isReading?: boolean;
}

const renderWithLinks = (text: string) => {
  if (!text) return null;
  const urlRegex = /(https?:\/\/[^\s]+)/g;
  const parts = text.split(urlRegex);
  return parts.map((part, index) => {
    if (part.match(urlRegex)) {
      return (
        <a
          key={index}
          href={part}
          target="_blank"
          rel="noopener noreferrer"
          className="break-all text-brand-ink hover:underline"
          onClick={(e) => e.stopPropagation()}
        >
          {part}
        </a>
      );
    }
    return part;
  });
};

interface SortableExerciseItemProps {
  exercise: Exercise;
  exIndex: number;
  dayId: string;
  isEditing: boolean;
  onUpdate: (dayId: string, exerciseId: string, field: keyof Exercise, value: any) => void;
  onRemove: (dayId: string, exerciseId: string) => void;
}

function SortableExerciseItem({ exercise, exIndex, dayId, isEditing, onUpdate, onRemove }: SortableExerciseItemProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: exercise.id, disabled: !isEditing });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  };

  const name = exercise.name || `exercise ${exIndex + 1}`;
  const field = (key: string) => `${exercise.id}-${key}`;

  return (
    <div ref={setNodeRef} style={style} className={isDragging ? 'rounded-lg shadow-float' : ''}>
      <ExerciseRow
        number={exIndex + 1}
        name={exercise.name}
        target={setsReps(exercise.sets, exercise.reps)}
        videoLink={exercise.videoLink}
        notes={exercise.notes ? renderWithLinks(exercise.notes) : undefined}
        handle={isEditing ? (
          <button
            type="button"
            className="flex h-11 w-11 shrink-0 cursor-grab touch-none items-center justify-center rounded-md text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:cursor-grabbing"
            {...attributes}
            {...listeners}
            aria-label={`Move ${name}`}
          >
            <GripVertical className="h-5 w-5" aria-hidden />
          </button>
        ) : undefined}
        actions={isEditing ? (
          <Button
            variant="ghost"
            size="icon"
            onClick={() => onRemove(dayId, exercise.id)}
            className="shrink-0 text-muted-foreground hover:text-danger"
            data-testid={`button-remove-exercise-${exercise.id}`}
            aria-label={`Remove ${name}`}
          >
            <Trash2 aria-hidden />
          </Button>
        ) : undefined}
      >
        {isEditing ? (
          <div className="space-y-2">
            <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
              <div className="col-span-2 space-y-1">
                <Label htmlFor={field('name')} className="text-xs text-muted-foreground">Exercise name</Label>
                <Input
                  id={field('name')}
                  value={exercise.name}
                  onChange={(e) => onUpdate(dayId, exercise.id, 'name', e.target.value)}
                  className="bg-card"
                  data-testid={`input-exercise-name-${exercise.id}`}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor={field('sets')} className="text-xs text-muted-foreground">Sets</Label>
                <Input
                  id={field('sets')}
                  type="number"
                  value={exercise.sets}
                  onChange={(e) => onUpdate(dayId, exercise.id, 'sets', parseInt(e.target.value))}
                  className="bg-card"
                  data-testid={`input-exercise-sets-${exercise.id}`}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor={field('reps')} className="text-xs text-muted-foreground">Reps</Label>
                <Input
                  id={field('reps')}
                  value={exercise.reps}
                  onChange={(e) => onUpdate(dayId, exercise.id, 'reps', e.target.value)}
                  className="bg-card"
                  data-testid={`input-exercise-reps-${exercise.id}`}
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label htmlFor={field('video')} className="text-xs text-muted-foreground">Video link</Label>
              <Input
                id={field('video')}
                value={exercise.videoLink || ''}
                onChange={(e) => onUpdate(dayId, exercise.id, 'videoLink', e.target.value)}
                className="bg-card"
                placeholder="YouTube address"
                data-testid={`input-exercise-video-${exercise.id}`}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor={field('notes')} className="text-xs text-muted-foreground">Notes and instructions (optional)</Label>
              <Textarea
                id={field('notes')}
                value={exercise.notes || ''}
                onChange={(e) => onUpdate(dayId, exercise.id, 'notes', e.target.value)}
                className="min-h-[60px] resize-y bg-card"
                placeholder="Alternatives, cues or links"
                data-testid={`textarea-exercise-notes-${exercise.id}`}
              />
            </div>
          </div>
        ) : null}
      </ExerciseRow>
    </div>
  );
}

export function EditableWorkoutPlan({
  initialPlan,
  level,
  workoutType,
  subCategory,
  daysPerWeek,
  onSave,
  isReadOnly = false,
  isReading = false,
}: EditableWorkoutPlanProps) {
  const { user, viewedUserId, isCoachView } = useAuth();
  const targetUserId = viewedUserId || user?.id;

  const { toast } = useToast();
  const [isEditing, setIsEditing] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [workoutPlan, setWorkoutPlan] = useState<DayWorkout[]>([]);
  const [editingDay, setEditingDay] = useState<string | null>(null);


  useEffect(() => {
    // What is being typed is never replaced by a read; "Cancel" shows the latest. `isEditing` is left out of the dependencies on
    // purpose: with it, ending an edit would put the plan from before the save back until the new read arrives.
    if (isEditing) return;
    const sorted = [...initialPlan]
      .map(day => ({
        ...day,
        exercises: Array.isArray(day.exercises)
          ? day.exercises
          : typeof day.exercises === 'string'
            ? JSON.parse(day.exercises)
            : [],
      }))
      .sort((a, b) => a.dayNumber - b.dayNumber);
    setWorkoutPlan(sorted);
  }, [initialPlan]);

  const handleSave = () => whileGoing(async () => {
    if (!targetUserId) return;
    setIsLoading(true);

    try {
      // Delete existing plans for this hierarchy path
      let deleteQuery = supabase
        .from('workout_plans')
        .delete()
        .eq('user_id', targetUserId)
        .eq('level', level)
        .eq('workout_type', workoutType)
        .eq('days_per_week', daysPerWeek);

      if (subCategory) {
        deleteQuery = deleteQuery.eq('sub_category', subCategory);
      } else {
        deleteQuery = deleteQuery.is('sub_category', null);
      }

      const { error: deleteError } = await deleteQuery;
      if (deleteError) throw deleteError;

      const rows = workoutPlan.map(day => ({
        user_id: targetUserId,
        level: level,
        workout_type: workoutType,
        sub_category: subCategory,
        days_per_week: daysPerWeek,
        day_number: day.dayNumber,
        focus: day.focus,
        exercises: JSON.stringify(day.exercises),
      }));

      const { error: insertError } = await supabase
        .from('workout_plans')
        .insert(rows);

      if (insertError) throw insertError;

      toast({
        title: "Success",
        description: "Workout plan saved.",
      });

      onSave?.(workoutPlan);
      setIsEditing(false);
      setEditingDay(null);
    } catch (error: any) {
      toast({
        title: "Error",
        description: error.message || "Failed to save workout plan",
        variant: "destructive",
      });
    } finally {
      setIsLoading(false);
    }
  });

  const handleCancel = () => {
    const sorted = [...initialPlan].sort((a, b) => a.dayNumber - b.dayNumber);
    setWorkoutPlan(sorted);
    setIsEditing(false);
    setEditingDay(null);
  };

  const handleDragEnd = (event: DragEndEvent, dayId: string) => {
    const { active, over } = event;

    if (!over || active.id === over.id) return;

    setWorkoutPlan((prevPlan) => {
      return prevPlan.map(day => {
        if (day.id !== dayId) return day;

        const oldIndex = day.exercises.findIndex(ex => ex.id === active.id);
        const newIndex = day.exercises.findIndex(ex => ex.id === over.id);

        return {
          ...day,
          exercises: arrayMove(day.exercises, oldIndex, newIndex)
        };
      });
    });
  };

  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  const updateExercise = (dayId: string, exerciseId: string, field: keyof Exercise, value: string | number) => {
    setWorkoutPlan(plan =>
      plan.map(day =>
        day.id === dayId
          ? {
            ...day,
            exercises: day.exercises.map(ex =>
              ex.id === exerciseId ? { ...ex, [field]: value } : ex
            ),
          }
          : day
      )
    );
  };

  const addExercise = (dayId: string) => {
    setWorkoutPlan(plan =>
      plan.map(day =>
        day.id === dayId
          ? {
            ...day,
            exercises: [
              ...day.exercises,
              { id: `ex-${Date.now()}`, name: 'New Exercise', sets: 3, reps: '10-12', videoLink: '', notes: '' },
            ],
          }
          : day
      )
    );
  };

  const removeExercise = (dayId: string, exerciseId: string) => {
    setWorkoutPlan(plan =>
      plan.map(day =>
        day.id === dayId
          ? {
            ...day,
            exercises: day.exercises.filter(ex => ex.id !== exerciseId),
          }
          : day
      )
    );
  };

  const updateDayFocus = (dayId: string, value: string) => {
    setWorkoutPlan(plan =>
      plan.map(day => (day.id === dayId ? { ...day, focus: value } : day))
    );
  };

  return (
    <div className="space-y-3" data-testid="card-workout-plan">
      <div className="flex min-h-11 flex-wrap items-center justify-between gap-3">
        <h3 className="font-display text-lg font-medium leading-6 text-foreground">{daysPerWeek}-day schedule</h3>
        {!isReadOnly && (
          <div className="flex flex-wrap items-center gap-2">
            {isEditing ? (
              <>
                <Button variant="outline" onClick={handleCancel} data-testid="button-cancel-edit">
                  <X aria-hidden /> Cancel
                </Button>
                <Button onClick={handleSave} data-testid="button-save-plan" disabled={isLoading}>
                  {isLoading ? <Loader2 className="animate-spin" aria-hidden /> : <Save aria-hidden />}
                  Save plan
                </Button>
              </>
            ) : (
              <Button variant="outline" onClick={() => setIsEditing(true)} disabled={isReading} data-testid="button-edit-plan">
                <Edit2 aria-hidden /> Edit plan
              </Button>
            )}
          </div>
        )}
      </div>

      {isEditing && (
        <p className="text-sm text-muted-foreground">Open a day to edit its exercises. Drag an exercise by its handle, or use the handle with the keyboard, to reorder.</p>
      )}

      <Accordion type="single" collapsible className="space-y-3">
        {workoutPlan.map((day) => (
          <AccordionItem
            key={day.id}
            value={day.id}
            className="border-0"
            data-testid={`accordion-day-${day.dayNumber}`}
          >
            <PlanDayCard
              heading={
                <AccordionTrigger className="min-h-11 py-1 hover:no-underline">
                  <DayHeading
                    dayNumber={day.dayNumber}
                    focus={day.focus || (day.exercises.length ? undefined : isEditing ? 'No exercises yet' : 'Rest day')}
                    count={day.exercises.length}
                  />
                </AccordionTrigger>
              }
              action={isEditing ? (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setEditingDay(editingDay === day.id ? null : day.id)}
                  className="max-sm:min-h-11"
                  aria-label={`Edit day ${day.dayNumber}`}
                  aria-expanded={editingDay === day.id}
                >
                  <Edit2 aria-hidden /> Edit
                </Button>
              ) : undefined}
            >
              {isEditing && editingDay === day.id ? (
                <div className="space-y-1 pt-2">
                  <Label htmlFor={`focus-${day.id}`} className="text-xs text-muted-foreground">Focus of day {day.dayNumber}</Label>
                  <Input
                    id={`focus-${day.id}`}
                    value={day.focus}
                    onChange={(e) => updateDayFocus(day.id, e.target.value)}
                    placeholder="For example: legs"
                    data-testid={`input-day-focus-${day.id}`}
                  />
                </div>
              ) : null}
              <AccordionContent className="space-y-2 pb-1 pt-3">
                {day.exercises.length === 0 ? (
                  <p className="py-4 text-center text-sm text-muted-foreground">{isEditing ? 'No exercises yet' : 'Rest day'}</p>
                ) : (
                  <DndContext
                    sensors={sensors}
                    collisionDetection={closestCenter}
                    onDragEnd={(event) => handleDragEnd(event, day.id)}
                  >
                    <SortableContext
                      items={day.exercises.map(ex => ex.id)}
                      strategy={verticalListSortingStrategy}
                    >
                      {day.exercises.map((exercise, exIndex) => (
                        <SortableExerciseItem
                          key={exercise.id}
                          exercise={exercise}
                          exIndex={exIndex}
                          dayId={day.id}
                          isEditing={isEditing}
                          onUpdate={updateExercise}
                          onRemove={removeExercise}
                        />
                      ))}
                    </SortableContext>
                  </DndContext>
                )}

                {isEditing && (
                  <Button
                    variant="secondary"
                    onClick={() => addExercise(day.id)}
                    className="w-full"
                    data-testid={`button-add-exercise-${day.id}`}
                  >
                    <Plus aria-hidden /> Add exercise
                  </Button>
                )}
              </AccordionContent>
            </PlanDayCard>
          </AccordionItem>
        ))}
      </Accordion>
    </div>
  );
}
