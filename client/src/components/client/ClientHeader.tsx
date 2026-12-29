import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { format, parseISO } from "date-fns";
import { Link } from "wouter";
import { MessageCircle, Pencil, Save, Loader2 } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/contexts/AuthContext";
import { userRole } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { STATUS } from "@/components/coach/status";
import { StatusChip } from "@/components/dash/StatusChip";
import { PackageSelectDialog, type PackageType } from "@/components/PackageSelectDialog";
import { mapLegacyPackage } from "@/lib/coach-utils";
import { standingOf } from "@/lib/coach-roster";
import { trainingSince } from "@/lib/recent-training";
import { takenOn } from "@/lib/roster-reads";
import { useClientChanges } from "@/hooks/useClientChanges";
import { DIET_LABELS } from "@/lib/nutrition/summary";
import { weightText } from "@/lib/roster-view";
import { answerText, parseAnswers } from "@/lib/questionnaire-data";
import { initialsOf, oldWeightDay, packageStartWords, packageWeek, weightSummary, whatsappUrl } from "@/lib/client-facts";
import { useClientWeights } from "@/hooks/useClientWeights";
import { useToday } from "@/hooks/useToday";

function Fact({ label, children, title, wrap }: { label: string; children: React.ReactNode; title?: string; wrap?: boolean }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
      <dd className={`mt-0.5 text-sm font-semibold text-foreground ${wrap ? "" : "truncate"}`} title={title}>{children}</dd>
    </div>
  );
}

/** The client's user row. null means no such client (or no access); shared with ClientWorkspace through the query cache. */
export function useClientRow(clientId: string) {
  const query = useQuery({
    queryKey: ["client-header", clientId],
    enabled: !!clientId,   // a page that only sometimes names a client passes ''
    staleTime: 0,
    refetchOnMount: "always",
    queryFn: async () => {
      const { data, error } = await supabase.from("users").select("*").eq("id", clientId).maybeSingle();
      if (error) throw error;
      return (data as any) ?? null;
    },
  });
  // Read again without an answer: what was read before still stands, and so does the page with the coach's work on it.
  return { data: query.data, unread: query.isError && query.data === undefined, isFetching: query.isFetching, refetch: query.refetch };
}

/**
 * What the coach's pages judge a client by: 60 days of check-ins, weekly check-ins, measurements, photos, the last workouts and
 * runs, the last meal, and when each coach took them on. Shared with the meal plan builder and the Overview's Adherence card through the query cache.
 * All of it is read or none: a part would give a status that isn't true.
 */
export function useClientActivity(clientId: string) {
  return useQuery({
    queryKey: ["client-header-activity", clientId],
    staleTime: 0,
    refetchOnMount: "always",
    queryFn: async () => {
      const since = new Date();
      since.setDate(since.getDate() - 60);
      const [checkIns, weekly, measurements, photos, workouts, runs, meals, assigned] = await Promise.all([
        supabase.from("daily_check_ins").select("id, user_id, date, nutrition_score, morning_weight, workout_status").eq("user_id", clientId).gte("date", format(since, "yyyy-MM-dd")),
        supabase.from("weekly_check_ins").select("id, user_id, created_at, joint_pain, missed_sessions, recovery_issues, training_progress").eq("user_id", clientId).order("created_at", { ascending: false }),
        supabase.from("body_measurements").select("id, user_id, date").eq("user_id", clientId).order("date", { ascending: false }),
        supabase.from("weekly_progress_photos").select("id, user_id, date").eq("user_id", clientId).order("date", { ascending: false }),
        supabase.from("workout_logs").select("id, user_id, date").eq("user_id", clientId).gte("date", trainingSince()),
        supabase.from("run_logs").select("id, user_id, date").eq("user_id", clientId).gte("date", trainingSince()),
        supabase.from("meal_logs").select("id, user_id, date").eq("user_id", clientId).gte("date", trainingSince()).order("date", { ascending: false }).limit(1),
        supabase.from("coach_client_history").select("client_id, coach_id, created_at").eq("client_id", clientId).eq("event_type", "assigned"),
      ]);
      if (checkIns.error) throw checkIns.error;
      if (weekly.error) throw weekly.error;
      if (measurements.error) throw measurements.error;
      if (photos.error) throw photos.error;
      if (workouts.error) throw workouts.error;
      if (runs.error) throw runs.error;
      if (meals.error) throw meals.error;
      if (assigned.error) throw assigned.error;
      return {
        checkIns: checkIns.data ?? [], weekly: weekly.data ?? [], measurements: measurements.data ?? [], photos: photos.data ?? [],
        workouts: [...(workouts.data ?? []), ...(runs.data ?? []), ...(meals.data ?? [])], assigned: assigned.data ?? [],
      };
    },
  });
}

/** The client page header card (spec §9): who the client is, how they are doing, and the quick actions. */
export function ClientHeader({ clientId }: { clientId: string }) {
  const { toast } = useToast();
  const { savePackage, saveNote: writeNote } = useClientChanges();
  const { user } = useAuth();
  const isAdmin = userRole(user) === "admin";
  const now = useToday();
  const today = format(now, "yyyy-MM-dd");
  const { data: weights, isError: weightsUnread } = useClientWeights(clientId, now);

  const { data: client, unread, isFetching, refetch } = useClientRow(clientId);

  const { data: activity } = useClientActivity(clientId);

  const { data: answers } = useQuery({
    queryKey: ["client-header-assessment", clientId],
    staleTime: 0,
    refetchOnMount: "always",
    queryFn: async () => {
      const { data, error } = await supabase.from("onboarding_questionnaire").select("answers").eq("user_id", clientId).order("created_at", { ascending: false }).limit(1);
      if (error) throw error;
      try {
        return parseAnswers(data?.[0]?.answers);
      } catch {
        return {};
      }
    },
  });

  const { data: note, isError: noteUnread, refetch: refetchNote } = useQuery({
    queryKey: ["client-header-note", clientId],
    networkMode: "always",   // without a connection it fails at once, instead of leaving the Edit button waiting
    staleTime: 0,
    refetchOnMount: "always",
    queryFn: async () => {
      const { data, error } = await supabase.from("coach_notes").select("client_id, note").eq("client_id", clientId).maybeSingle();
      if (error) throw error;
      return (data?.note as string | null) ?? "";
    },
  });

  const [editingNote, setEditingNote] = useState(false);
  const [noteText, setNoteText] = useState("");
  const [savingNote, setSavingNote] = useState(false);
  const [openingEdit, setOpeningEdit] = useState(false);
  const [packageOpen, setPackageOpen] = useState(false);
  const [updatingPackage, setUpdatingPackage] = useState(false);

  // The note stays open while the coach goes through the tabs. Closing the tab asks first, and the app doesn't reload itself (lib/page-code).
  const noteUnsaved = editingNote && noteText !== (note ?? "");
  useEffect(() => {
    if (!noteUnsaved) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [noteUnsaved]);

  if (unread) {
    return (
      <section className="rounded-lg bg-card p-5 shadow-raised" role="alert">
        <p className="font-display text-lg font-semibold text-foreground">Couldn't load this client</p>
        <p className="mt-1 text-sm text-muted-foreground">Check your connection and try again.</p>
        <Button className="mt-3" size="sm" variant="outline" onClick={() => refetch()} disabled={isFetching}>Retry</Button>
      </section>
    );
  }
  if (client === null) {
    return (
      <section className="rounded-lg bg-card p-5 shadow-raised">
        <p className="font-display text-lg font-semibold text-foreground">Client not found</p>
        <p className="mt-1 text-sm text-muted-foreground">This client may have been removed, or you may not have access.</p>
        <Button asChild className="mt-3" size="sm" variant="outline"><Link href={isAdmin ? "/admin/clients" : "/coach/clients"}>Back to Clients</Link></Button>
      </section>
    );
  }
  if (!client) {
    return <div className="h-40 animate-pulse rounded-lg bg-sunken" aria-hidden />;
  }

  const name: string = client.full_name || "Client";
  const pkg = mapLegacyPackage(client.package_type);
  const pkgLabel = pkg.charAt(0).toUpperCase() + pkg.slice(1);
  const week = packageWeek(client.package_start_date, client.package_duration, today);
  const startsLater = packageStartWords(client.package_start_date, today);
  // The same rule and words as on Today and Clients. The day counts on which their coach took them on, whoever looks.
  const taken_on = takenOn((activity?.assigned ?? []).filter((row) => row.coach_id === client.coach_id)).get(clientId) ?? null;
  const standing = activity ? standingOf({ ...activity, today: now, client: { ...client, taken_on } }) : null;
  const chip = standing ? STATUS[standing.status] : null;
  const reasons = standing && standing.status !== "on_track" ? standing.reasons : [];
  const profile = (client.profile_data ?? {}) as Record<string, unknown>;
  const a = answers ?? {};
  const goal = answerText(a, "q14", profile.goal as string | undefined);
  const age = answerText(a, "q2");
  const height = answerText(a, "q3");
  const allergies = answerText(a, "q64", profile.allergies as string | undefined).trim();
  const activityLevel = answerText(a, "q69").trim();
  const { latest, latestDate, change } = weightSummary(weights ?? [], today);
  const oldWeight = oldWeightDay(latestDate, today);
  let dietType = "Not set";
  try {
    const plan = client.active_meal_plan ? JSON.parse(client.active_meal_plan) : null;
    if (plan?.dietType) dietType = DIET_LABELS[plan.dietType as keyof typeof DIET_LABELS] ?? plan.dietType;
  } catch {
    /* an unreadable plan reads as not set */
  }
  const whatsapp = whatsappUrl(client.phone_number);

  // Read the note again before editing, so a save never overwrites a newer note written elsewhere. If that fails, there is no editing.
  const openNoteEditor = async () => {
    setOpeningEdit(true);
    try {
      const fresh = await refetchNote();
      if (!fresh.isSuccess) return;   // the note says so
      setNoteText(fresh.data);
      setEditingNote(true);
    } finally {
      setOpeningEdit(false);
    }
  };

  const openPackageEditor = async () => {
    setOpeningEdit(true);
    try {
      // The page stays when this fails, but a package isn't changed from what it was some time ago.
      if ((await refetch()).isSuccess) setPackageOpen(true);
      else toast({ title: "Couldn't read the package", description: "Check your connection and try again.", variant: "destructive" });
    } finally {
      setOpeningEdit(false);
    }
  };

  const saveNote = async () => {
    setSavingNote(true);
    if (await writeNote({ id: clientId, name }, noteText)) setEditingNote(false);
    setSavingNote(false);
  };

  const confirmPackage = async (packageType: PackageType, duration: number, startDate?: string) => {
    setUpdatingPackage(true);
    if (await savePackage({ id: clientId, name }, { package: packageType, duration, startDate })) setPackageOpen(false);
    setUpdatingPackage(false);
  };

  return (
    <section className="rounded-lg bg-card p-5 shadow-raised md:p-6" aria-label={`${name} summary`} data-testid="client-header">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 items-center gap-4">
          <Avatar className="h-14 w-14 shrink-0">
            {client.avatar_url ? <AvatarImage src={client.avatar_url} alt="" /> : null}
            <AvatarFallback className="bg-primary font-display text-lg font-semibold text-capsule-active">{initialsOf(name)}</AvatarFallback>
          </Avatar>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <h1 className="font-display text-[28px] font-semibold leading-[34px] text-foreground">{name}</h1>
              {chip ? (
                reasons.length > 0 ? (
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <button type="button" className="rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-label={`${chip.label}: ${reasons.join(", ")}`}>
                        <StatusChip tone={chip.tone} label={chip.label} />
                      </button>
                    </TooltipTrigger>
                    <TooltipContent>
                      <ul className="list-disc pl-4">{reasons.map((r) => <li key={r}>{r}</li>)}</ul>
                    </TooltipContent>
                  </Tooltip>
                ) : (
                  <StatusChip tone={chip.tone} label={chip.label} />
                )
              ) : null}
            </div>
            <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
              <StatusChip tone="brand" label={pkgLabel} dot={false} />
              {startsLater ? <span>{startsLater}</span> : week ? <span>Week {week.week} of {week.total}</span> : null}
              {goal ? <span><span aria-hidden className="hidden sm:inline">· </span>Goal: {goal}</span> : null}
            </p>
            {reasons.length > 0 ? (
              <p className="mt-1 text-xs text-muted-foreground" data-testid="attention-reasons">{reasons.slice(0, 2).join(" · ")}</p>
            ) : null}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {whatsapp ? (
            <Button asChild variant="outline" size="sm">
              <a href={whatsapp} target="_blank" rel="noopener noreferrer">
                <MessageCircle className="mr-1.5 h-4 w-4" aria-hidden />
                Message on WhatsApp
              </a>
            </Button>
          ) : null}
          <Button variant="outline" size="sm" disabled={openingEdit} onClick={openPackageEditor}>
            <Pencil className="mr-1.5 h-4 w-4" aria-hidden />
            Edit package
          </Button>
        </div>
      </div>

      <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-3 border-t border-border pt-4 sm:grid-cols-3 lg:grid-cols-6">
        <Fact label="Age">{age || "—"}</Fact>
        <Fact label="Height">{height ? (/^\d+(\.\d+)?$/.test(height) ? `${height} cm` : height) : "—"}</Fact>
        <Fact label="Weight" wrap>
          {weights === undefined ? (
            weightsUnread ? "Couldn't read" : <Skeleton data-testid="header-weight-loading" className="h-5 w-16 bg-sunken" />
          ) : latest === null ? "—" : (
            <>
              {latest} kg{" "}
              <span className="block text-xs font-medium text-muted-foreground">
                {change === null ? weightText(change) : `${weightText(change)} in 30 days`}
                {oldWeight ? <span className="block">Last weighed {format(parseISO(oldWeight), "d MMM")}</span> : null}
              </span>
            </>
          )}
        </Fact>
        <Fact label="Diet type">{dietType}</Fact>
        <Fact label="Allergies" wrap>{allergies || "None listed"}</Fact>
        <Fact label="Activity" wrap>{activityLevel || "—"}</Fact>
      </dl>

      <div className="mt-4 rounded-xl bg-sunken p-3">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-semibold uppercase tracking-[0.4px] text-muted-foreground">Private note</p>
          {!editingNote ? (
            <Button variant="ghost" size="sm" disabled={openingEdit} onClick={() => void (note === undefined && noteUnread ? refetchNote() : openNoteEditor())}>
              {noteUnread ? "Try again" : "Edit"}
            </Button>
          ) : null}
        </div>
        {editingNote ? (
          <div className="mt-2 space-y-2">
            <Textarea aria-label="Private note" value={noteText} onChange={(e) => setNoteText(e.target.value)} rows={3} placeholder="Add a note about this client…" className="text-sm" />
            <div className="flex gap-2">
              <Button size="sm" onClick={saveNote} disabled={savingNote}>
                {savingNote ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" aria-hidden /> : <Save className="mr-1.5 h-3.5 w-3.5" aria-hidden />}
                Save
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setEditingNote(false)} disabled={savingNote}>Cancel</Button>
            </div>
          </div>
        ) : (
          <>
            {note === undefined && noteUnread ? null : (
              <p className="mt-1 whitespace-pre-wrap text-sm text-foreground">{note || <span className="text-muted-foreground">{note === undefined ? "Reading the note…" : "No note yet."}</span>}</p>
            )}
            {noteUnread ? <p role="alert" className="mt-1 text-sm text-danger">{note === undefined ? "Couldn't read the note." : "Couldn't read the latest note, so it can't be edited yet."}</p> : null}
          </>
        )}
      </div>

      <PackageSelectDialog
        open={packageOpen}
        onOpenChange={setPackageOpen}
        onConfirm={confirmPackage}
        isLoading={updatingPackage}
        clientName={name}
        mode="edit"
        initialPackage={pkg as PackageType}
        initialDuration={client.package_duration || 3}
        initialStartDate={client.package_start_date || null}
      />
    </section>
  );
}
