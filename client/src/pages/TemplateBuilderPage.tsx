import { userRole } from "@/lib/utils";
import { useState, useMemo, useRef } from "react";
import { SegmentedTabs } from "@/components/dash/SegmentedTabs";
import { PageHeader } from "@/components/dash/PageHeader";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";
import { Plus, Dumbbell, UtensilsCrossed, Trash2 } from "lucide-react";
import {
  type Level,
  WORKOUT_HIERARCHY,
  WORKOUT_TYPE_LABELS, SUB_CATEGORY_LABELS,
  formatTypeLabel,
} from "@/lib/workout-constants";
import {
  useWorkoutTemplateList,
  useDeleteWorkoutTemplate,
  useTemplatePermissions, useDistinctWorkoutTypes, useDistinctSubCategories,
  type WorkoutHierarchyKey, type WorkoutTemplateGroup,
} from "@/hooks/useTemplates";
import { WorkoutTemplateTable } from "@/components/WorkoutTemplateTable";
import { MealTemplatesTab } from "@/components/meal-templates/MealTemplatesTab";
import { PermissionNotice } from "@/components/meal-templates/PermissionNotice";
import { leavePage } from "@/hooks/useLeaveGuard";
import { daysAWeek, deleteNote, groupTemplates, templateTitle } from "@/lib/workout-templates";

type Scope = 'global' | 'mine';
const SCOPES = [{ id: 'mine', label: 'Yours' }, { id: 'global', label: 'Shared' }];

const makeKey = (t: WorkoutTemplateGroup): WorkoutHierarchyKey => ({
  level: t.level as Level,
  workoutType: t.workoutType,
  subCategory: t.subCategory || null,
  daysPerWeek: t.daysPerWeek,
  coachId: t.coachId,
  templateName: t.templateName || '',
});
const idOf = (k: WorkoutHierarchyKey) => JSON.stringify([k.level, k.workoutType, k.subCategory, k.daysPerWeek, k.coachId, k.templateName]);
const phone = () => !window.matchMedia('(min-width: 1024px)').matches;   // the list is above the template

export default function TemplateBuilderPage() {
  const { user, viewedCoachId } = useAuth();
  const { toast } = useToast();
  const role = userRole(user);
  const permissions = useTemplatePermissions();

  const effectiveCoachId = viewedCoachId || user?.id || null;

  const [activeTab, setActiveTab] = useState<'workout' | 'meal'>('workout');
  const [scope, setScope] = useState<Scope>(role === 'admin' ? 'global' : 'mine');
  const [selected, setSelected] = useState<{ key: WorkoutHierarchyKey; isNew: boolean } | null>(null);
  const [focusRequest, setFocusRequest] = useState(0);
  const [showNew, setShowNew] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [deleting, setDeleting] = useState<WorkoutHierarchyKey | null>(null);

  const { data: templates, isError, isFetching, fetchStatus, refetch } = useWorkoutTemplateList(scope, scope === 'mine' ? effectiveCoachId! : undefined);
  const deleteWorkout = useDeleteWorkoutTemplate();

  const canEdit = scope === 'global' ? permissions.canEditGlobal : true;
  const levels = useMemo(() => groupTemplates(templates ?? [], searchQuery), [templates, searchQuery]);

  const list = useRef<HTMLElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const newButton = useRef<HTMLButtonElement>(null);
  const deleteButton = useRef<HTMLButtonElement | null>(null);
  const confirmed = useRef(false);

  const clear = () => { setSelected(null); setFocusRequest(0); setSearchQuery(''); };
  const changeScope = (next: Scope) => { if (next !== scope) { setScope(next); clear(); } };
  const open = (key: WorkoutHierarchyKey, isNew: boolean, focus: boolean) => {
    setSelected({ key, isNew });
    setFocusRequest((n) => (focus ? n + 1 : 0));
  };
  const backToList = () => (list.current?.querySelector<HTMLElement>('[aria-current="true"]') ?? search.current)?.focus();

  const handleDelete = async (key: WorkoutHierarchyKey) => {
    try {
      await deleteWorkout.mutateAsync(key);
      setSelected((now) => (now && idOf(now.key) === idOf(key) ? null : now));
      toast({ title: "Template deleted" });
    } catch (err) {
      toast({ title: "Couldn't delete the template", description: (err as { message?: string }).message, variant: "destructive" });
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Templates" subtitle={activeTab === 'meal' ? 'Meal plans to start from and assign to clients' : 'Workout plans to start from and assign to clients'} />

      <Tabs value={activeTab} onValueChange={(v) => leavePage(() => { setActiveTab(v as 'workout' | 'meal'); clear(); })}>
        <TabsList>
          <TabsTrigger value="workout" className="gap-2">
            <Dumbbell className="w-4 h-4" aria-hidden /> Workout
          </TabsTrigger>
          <TabsTrigger value="meal" className="gap-2">
            <UtensilsCrossed className="w-4 h-4" aria-hidden /> Meal plan
          </TabsTrigger>
        </TabsList>

        <TabsContent value="workout" className="mt-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <SegmentedTabs ariaLabel="Whose templates" items={SCOPES} value={scope} onChange={(id) => changeScope(id as Scope)} />
            {canEdit ? <Button ref={newButton} onClick={() => setShowNew(true)}><Plus aria-hidden />New template</Button> : null}
          </div>
          {scope === 'global' && permissions.isUnknown ? <PermissionNotice answer="unknown" kept={false} onRetry={() => void permissions.refetch()} /> : null}

          <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[320px_minmax(0,1fr)]">
            <section ref={list} aria-label={scope === 'global' ? 'Shared templates' : 'Your templates'} className="flex min-w-0 flex-col gap-3 rounded-lg bg-card p-4 text-sm shadow-raised">
              <Input ref={search} aria-label="Search templates" placeholder="Search by name or type" value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} autoComplete="off" />
              {isError && templates ? (
                <div role="alert" className="flex flex-wrap items-center gap-3 text-danger">
                  Couldn't read the list again.
                  <Button size="sm" variant="outline" className="max-sm:min-h-11" disabled={isFetching} onClick={() => void refetch()}>Retry</Button>
                </div>
              ) : null}
              {!templates ? (
                isError && !isFetching ? (
                  <div role="alert" className="flex flex-wrap items-center gap-3 py-2 text-danger">
                    Couldn't load the templates.
                    <Button size="sm" variant="outline" className="max-sm:min-h-11" onClick={() => void refetch()}>Retry</Button>
                  </div>
                ) : (
                  <div role="status" aria-label="Loading templates" className="space-y-2">
                    {fetchStatus === 'paused' ? <p className="text-muted-foreground">Waiting for a connection.</p> : null}
                    {[0, 1, 2].map((i) => <Skeleton key={i} className="h-14 rounded-lg" />)}
                  </div>
                )
              ) : levels.length === 0 ? (
                <div className="flex flex-col items-start gap-3 py-2">
                  <p className="text-muted-foreground">
                    {templates.length > 0 ? 'No templates match this search.' : scope === 'mine' ? 'No templates of your own yet. Make a new one, or open a shared one and copy it.' : 'There are no shared templates.'}
                  </p>
                  {templates.length > 0 ? <Button size="sm" variant="secondary" onClick={() => setSearchQuery('')}>Clear the search</Button>
                    : scope === 'mine' ? <Button size="sm" variant="secondary" onClick={() => changeScope('global')}>See shared templates</Button> : null}
                </div>
              ) : (
                <div className="-mx-1 max-h-[420px] space-y-4 overflow-y-auto px-1 py-1 lg:max-h-[680px]">
                  {levels.map(({ level, groups }) => (
                    <div key={level} className="space-y-2">
                      <h3 className="font-display text-lg font-medium leading-6 text-foreground">{level}</h3>
                      {groups.map((group) => (
                        <div key={group.key}>
                          <h4 className="mb-1 text-xs font-semibold text-muted-foreground">{group.label}</h4>
                          <ul className="space-y-1">
                            {group.templates.map((t) => {
                              const key = makeKey(t);
                              const current = selected !== null && idOf(selected.key) === idOf(key);
                              const name = templateTitle(t);
                              return (
                                <li key={idOf(key)} className="flex items-center gap-1">
                                  <button
                                    type="button"
                                    aria-current={current ? 'true' : undefined}
                                    onClick={() => open(key, false, phone())}
                                    className={`min-h-11 min-w-0 flex-1 rounded-md px-3 py-2 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring ${current ? 'bg-brand-soft' : 'bg-sunken shadow-sunken'}`}
                                  >
                                    <span className="block font-semibold text-foreground [overflow-wrap:anywhere]">{name}</span>
                                    <span className="block text-xs text-muted-foreground">{daysAWeek(t.daysPerWeek)}</span>
                                  </button>
                                  {canEdit ? (
                                    <Button
                                      variant="ghost"
                                      size="icon"
                                      className="shrink-0 text-muted-foreground hover:text-danger"
                                      aria-label={`Delete ${name}`}
                                      disabled={deleteWorkout.isPending}
                                      onClick={(e) => { deleteButton.current = e.currentTarget; confirmed.current = false; setDeleting(key); }}
                                    >
                                      <Trash2 aria-hidden />
                                    </Button>
                                  ) : null}
                                </li>
                              );
                            })}
                          </ul>
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
              )}
            </section>

            {selected ? (
              <WorkoutTemplateTable
                key={idOf(selected.key)}
                templateKey={selected.key}
                isNew={selected.isNew}
                canEdit={canEdit}
                scope={scope}
                coachId={effectiveCoachId}
                canEditGlobal={permissions.canEditGlobal}
                onCloned={(key) => { setScope('mine'); setSearchQuery(''); open(key, false, true); }}
                onBack={backToList}
                focusRequest={focusRequest}
              />
            ) : (
              <p className="rounded-lg bg-card p-6 text-sm text-muted-foreground shadow-raised max-lg:hidden">Choose a template from the list to see its days.</p>
            )}
          </div>
        </TabsContent>

        <TabsContent value="meal" className="mt-4">
          <MealTemplatesTab scope={scope} onScope={(next) => { setScope(next); clear(); }} coachId={effectiveCoachId} />
        </TabsContent>
      </Tabs>

      <NewWorkoutTemplateDialog
        open={showNew}
        onOpenChange={setShowNew}
        scope={scope}
        coachId={effectiveCoachId}
        onCreated={(key) => { setShowNew(false); open(key, true, true); }}
        returnFocus={() => newButton.current?.focus()}
      />

      <AlertDialog open={deleting !== null} onOpenChange={(o) => { if (!o) setDeleting(null); }}>
        <AlertDialogContent onCloseAutoFocus={(e) => { e.preventDefault(); (confirmed.current ? search.current : deleteButton.current)?.focus(); }}>
          {deleting ? (
            <AlertDialogHeader>
              <AlertDialogTitle className="[overflow-wrap:anywhere]">Delete {templateTitle(deleting)}?</AlertDialogTitle>
              <AlertDialogDescription>{deleteNote(deleting, deleting.coachId === null)}</AlertDialogDescription>
            </AlertDialogHeader>
          ) : null}
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction className="bg-danger shadow-none" onClick={() => { confirmed.current = true; if (deleting) void handleDelete(deleting); }}>Delete template</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

// ============================================================================
// New Workout Template Dialog - Dynamic Categories + Free Days
// ============================================================================

function NewWorkoutTemplateDialog({
  open, onOpenChange, scope, coachId, onCreated, returnFocus,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  scope: Scope;
  coachId: string | null;
  onCreated: (key: WorkoutHierarchyKey) => void;
  /** Where the focus goes when nothing was made. */
  returnFocus: () => void;
}) {
  const made = useRef(false);
  const [templateName, setTemplateName] = useState('');
  const [level, setLevel] = useState<Level>('Beginner');
  const [workoutType, setWorkoutType] = useState('');
  const [subCategory, setSubCategory] = useState('');
  const [daysPerWeek, setDaysPerWeek] = useState<number | ''>('');

  // "Add New" mode toggles
  const [addingNewType, setAddingNewType] = useState(false);
  const [newTypeValue, setNewTypeValue] = useState('');
  const [addingNewSub, setAddingNewSub] = useState(false);
  const [newSubValue, setNewSubValue] = useState('');

  // Fetch distinct values from DB
  const { data: dbTypes = [] } = useDistinctWorkoutTypes(level, scope, scope === 'mine' ? coachId || undefined : undefined);
  const effectiveType = addingNewType ? '' : workoutType;
  const { data: dbSubs = [] } = useDistinctSubCategories(level, effectiveType, scope, scope === 'mine' ? coachId || undefined : undefined);

  // Merge DB values with seed hierarchy
  const allTypes = useMemo(() => {
    const seedTypes = Object.keys(WORKOUT_HIERARCHY[level] || {});
    const merged = new Set([...seedTypes, ...dbTypes]);
    return Array.from(merged).sort();
  }, [level, dbTypes]);

  const allSubCategories = useMemo(() => {
    const seedConfig = workoutType ? (WORKOUT_HIERARCHY[level] as any)?.[workoutType] : null;
    const seedSubs: string[] = (seedConfig?.subCategories || []).filter(Boolean);
    const merged = new Set([...seedSubs, ...dbSubs]);
    return Array.from(merged).sort();
  }, [level, workoutType, dbSubs]);

  const hasSubCategories = allSubCategories.length > 0 || addingNewSub;

  const isValid = templateName.trim() && (addingNewType ? newTypeValue.trim() : workoutType) && daysPerWeek && Number(daysPerWeek) >= 1;

  const handleCreate = () => {
    if (!isValid) return;
    const finalType = addingNewType ? newTypeValue.trim().toUpperCase().replace(/\s+/g, '_') : workoutType;
    const finalSub = addingNewSub ? newSubValue.trim().toUpperCase().replace(/\s+/g, '_') : (subCategory || null);

    const key: WorkoutHierarchyKey = {
      level,
      workoutType: finalType,
      subCategory: finalSub || null,
      daysPerWeek: Number(daysPerWeek),
      coachId: scope === 'global' ? null : coachId,
      templateName: templateName.trim(),
    };
    made.current = true;
    onCreated(key);
    // Reset
    setTemplateName('');
    setWorkoutType('');
    setSubCategory('');
    setDaysPerWeek('');
    setAddingNewType(false);
    setNewTypeValue('');
    setAddingNewSub(false);
    setNewSubValue('');
  };

  const resetOnLevelChange = (newLevel: Level) => {
    setLevel(newLevel);
    setWorkoutType('');
    setSubCategory('');
    setDaysPerWeek('');
    setAddingNewType(false);
    setNewTypeValue('');
    setAddingNewSub(false);
    setNewSubValue('');
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-h-[90vh] overflow-y-auto"
        onCloseAutoFocus={(e) => { e.preventDefault(); if (!made.current) returnFocus(); made.current = false; }}
      >
        <DialogHeader>
          <DialogTitle>New workout template</DialogTitle>
          <DialogDescription>{scope === 'global' ? 'It will be shared with all coaches.' : 'It will be one of your templates.'} Nothing is stored until you save it.</DialogDescription>
        </DialogHeader>
        <div className="min-w-0 space-y-4">
          <div className="space-y-2">
            <Label htmlFor="new-template-name">Template name <span aria-hidden className="text-danger">*</span></Label>
            <Input
              id="new-template-name"
              aria-required
              placeholder="For example: push, pull, legs"
              value={templateName}
              onChange={(e) => setTemplateName(e.target.value)}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="new-template-level">Level</Label>
            <Select value={level} onValueChange={(v) => resetOnLevelChange(v as Level)}>
              <SelectTrigger id="new-template-level"><SelectValue /></SelectTrigger>
              <SelectContent>
                {(['Beginner', 'Intermediate', 'Advanced'] as Level[]).map(l => (
                  <SelectItem key={l} value={l}>{l}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label htmlFor="new-template-type">Workout type <span aria-hidden className="text-danger">*</span></Label>
            {addingNewType ? (
              <div className="flex items-center gap-2">
                <Input
                  id="new-template-type"
                  aria-required
                  placeholder="For example: yoga"
                  value={newTypeValue}
                  onChange={(e) => setNewTypeValue(e.target.value)}
                  autoFocus
                />
                <Button variant="ghost" size="sm" onClick={() => { setAddingNewType(false); setNewTypeValue(''); }}>
                  Cancel
                </Button>
              </div>
            ) : (
              <Select value={workoutType} onValueChange={(v) => {
                if (v === '__add_new__') {
                  setAddingNewType(true);
                  setWorkoutType('');
                  setSubCategory('');
                } else {
                  setWorkoutType(v);
                  setSubCategory('');
                  setDaysPerWeek('');
                }
              }}>
                <SelectTrigger id="new-template-type" aria-required><SelectValue placeholder="Choose a type" /></SelectTrigger>
                <SelectContent>
                  {allTypes.map(wt => (
                    <SelectItem key={wt} value={wt}>{WORKOUT_TYPE_LABELS[wt] || formatTypeLabel(wt)}</SelectItem>
                  ))}
                  <SelectItem value="__add_new__" className="font-medium">
                    Add a new type…
                  </SelectItem>
                </SelectContent>
              </Select>
            )}
          </div>

          {/* The sub-category is optional, and offered once a type is chosen. */}
          {(workoutType && !addingNewType) && (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-3">
                {addingNewSub || allSubCategories.length > 0
                  ? <Label htmlFor="new-template-sub">Sub-category (optional)</Label>
                  : <span className="text-sm font-medium">Sub-category (optional)</span>}
                {!addingNewSub && allSubCategories.length === 0 && (
                  <Button type="button" variant="ghost" size="sm" className="max-sm:min-h-11" onClick={() => setAddingNewSub(true)}>
                    Add a sub-category
                  </Button>
                )}
              </div>
              {addingNewSub ? (
                <div className="flex items-center gap-2">
                  <Input
                    id="new-template-sub"
                    placeholder="For example: phase 3"
                    value={newSubValue}
                    onChange={(e) => setNewSubValue(e.target.value)}
                    autoFocus
                  />
                  <Button variant="ghost" size="sm" onClick={() => { setAddingNewSub(false); setNewSubValue(''); setSubCategory(''); }}>
                    Cancel
                  </Button>
                </div>
              ) : allSubCategories.length > 0 ? (
                <Select value={subCategory || ''} onValueChange={(v) => {
                  if (v === '__add_new__') {
                    setAddingNewSub(true);
                    setSubCategory('');
                  } else {
                    setSubCategory(v);
                  }
                }}>
                  <SelectTrigger id="new-template-sub"><SelectValue placeholder="Choose a sub-category" /></SelectTrigger>
                  <SelectContent>
                    {allSubCategories.map(sc => (
                      <SelectItem key={sc} value={sc}>{SUB_CATEGORY_LABELS[sc] || formatTypeLabel(sc)}</SelectItem>
                    ))}
                    <SelectItem value="__add_new__" className="font-medium">
                      Add a new one…
                    </SelectItem>
                  </SelectContent>
                </Select>
              ) : null}
            </div>
          )}

          <div className="space-y-2">
            <Label htmlFor="new-template-days">Days a week <span aria-hidden className="text-danger">*</span></Label>
            <Input
              id="new-template-days"
              aria-required
              type="number"
              min={1}
              max={14}
              placeholder="For example: 5"
              value={daysPerWeek}
              onChange={(e) => setDaysPerWeek(e.target.value ? Number(e.target.value) : '')}
              className="w-40"
            />
          </div>
        </div>
        <DialogFooter className="gap-2 sm:space-x-0">
          <Button variant="secondary" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={handleCreate} disabled={!isValid}>Create</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
