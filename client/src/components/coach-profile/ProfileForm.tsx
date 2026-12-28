import { useEffect, useMemo, useRef, useState, type DragEvent, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { coachView, LIMITS, REPLY_HOURS, type CoachCertificate } from "@shared/coach-profile";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Certificates } from "@/components/coach-profile/Certificates";
import { ListField } from "@/components/coach-profile/ListField";
import { PhotoField, usePhoto } from "@/components/coach-profile/PhotoField";
import { LARGE_CLOSE, ProfilePreview } from "@/components/coach-profile/ProfilePreview";
import { OverviewCard } from "@/components/overview/OverviewCard";
import { Field, SELECT } from "@/components/running/RunFields";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";
import { PROFILE_KEY, PROFILE_LIVE, useSaveProfile, type StoredProfile } from "@/hooks/useCoachProfile";
import { useLeaveGuard } from "@/hooks/useLeaveGuard";
import { useToday } from "@/hooks/useToday";
import { PictureError } from "@/lib/coach-media";
import { contentOf, nearLimit, problemsOf, sameText, textOf, type ProfileText } from "@/lib/coach-profile-draft";
import { leavingNow, onBack } from "@/lib/leave-guard";
import { tryAgain } from "@/lib/refusal";
import { cn } from "@/lib/utils";

const newId = () => crypto.randomUUID();
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const REPLY_WORDS: Record<(typeof REPLY_HOURS)[number], string> = { 1: "1 hour", 4: "4 hours", 12: "12 hours", 24: "1 day", 48: "2 days" };
/** Dawnage's first year that the database takes. */
const FIRST_YEAR = 2000;

export interface ProfileFormProps {
  coachId: string;
  /** The coach's name; null when the account has none. */
  name: string | null;
  /** The coach fills in their own. */
  mine: boolean;
  accountPhone: string | null;
  /** The profile as it is stored now, null when there is none. The form keeps the one it began with until it is saved. */
  profile: StoredProfile | null;
  certificates: CoachCertificate[];
  /** Stands above the form, beside the preview. */
  header: ReactNode;
}

/** The form, and beside it what clients will see, as wide as their phone. */
export const COLUMNS = "mx-auto max-w-3xl xl:grid xl:max-w-[1240px] xl:grid-cols-[minmax(0,1fr)_406px] xl:items-start xl:gap-8";

/** Everything of a coach's profile but the certificates, which are saved one by one. Nothing is stored before "Save". */
export function ProfileForm({ coachId, name, mine, accountPhone, profile, certificates, header }: ProfileFormProps) {
  const { user } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const saveProfile = useSaveProfile(coachId);
  const today = useToday();
  const thisYear = today.getFullYear();
  const [base, setBase] = useState(profile);
  const [first, setFirst] = useState(() => textOf(profile, newId));
  const [text, setText] = useState(first);
  const photo = usePhoto(base);
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [conflict, setConflict] = useState(false);
  const [said, setSaid] = useState("");
  const root = useRef<HTMLDivElement>(null);
  const saveButton = useRef<HTMLButtonElement>(null);

  const dirty = useMemo(() => !sameText(first, text), [first, text]) || photo.changed;
  const problems = useMemo(() => problemsOf(text, thisYear), [text, thisYear]);
  const wrong = useMemo(() => new Map(problems.filter((problem) => checked || problem.live).map((problem) => [problem.field, problem.message])), [problems, checked]);
  const set = (change: Partial<ProfileText>) => { setSaid(""); setText((was) => ({ ...was, ...change })); };

  /** The form shows this profile, and the next save changes it. */
  const begin = (from: StoredProfile | null) => {
    const typed = textOf(from, newId);
    setBase(from);
    setFirst(typed);
    setText(typed);
    setChecked(false);
    setConflict(false);
    setFailure(null);
  };
  // Saved somewhere else before anything was typed here: there is nothing to lose by showing it.
  useEffect(() => {
    if (dirty || busy || !profile || profile.revision === base?.revision) return;
    begin(profile);
    photo.reset(profile);
  }, [dirty, busy, profile, base]);

  // ---------------------------------------------------------------- leaving
  const pressed = useRef<Element | null>(null);
  const asking = useRef<(() => void) | null>(null);
  const chosen = useRef<(() => void) | null>(null);
  const [leaving, setLeaving] = useState(false);
  useLeaveGuard(dirty, (go) => { pressed.current = document.activeElement; asking.current = go; setLeaving(true); });
  // Back goes at once. While the page it goes to is loading, React no longer updates this one, so the question has to be gone before.
  useEffect(() => onBack(() => flushSync(() => setLeaving(false))), []);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  const leave = () => { chosen.current = asking.current; setLeaving(false); };
  const backToPressed = () => (pressed.current?.isConnected ? (pressed.current as HTMLElement) : saveButton.current)?.focus();
  const questionClosed = (event: Event) => {
    event.preventDefault();
    const go = chosen.current;
    asking.current = chosen.current = null;
    if (!go) return backToPressed();
    const gone = leavingNow();
    go();
    gone();
  };

  // ---------------------------------------------------------------- saving
  const save = async () => {
    if (busy || photo.opening) return;
    setFailure(null);
    setConflict(false);
    setSaid("");
    if (!dirty) return setSaid("Nothing has changed.");
    if (problems.length) {
      setChecked(true);
      setTimeout(() => root.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
      return;
    }
    setBusy(true);
    try {
      if (await saveProfile({ from: base, ...contentOf(text) }, await photo.forSave()) === "conflict") return setConflict(true);
      begin(queryClient.getQueryData<StoredProfile>(PROFILE_KEY(coachId)) ?? null);
      photo.saved();
      toast({ title: "Profile saved", description: PROFILE_LIVE ? (mine ? "Your clients see it now." : "Their clients see it now.") : undefined });
      if (asking.current) leave();   // asked about leaving meanwhile: it is saved, so go there
    } catch (error) {
      setFailure(`Couldn't save ${mine ? "your" : "the"} profile. Everything you typed is still here. ${error instanceof PictureError ? "Choose the photo again." : tryAgain(error)}`);
    } finally {
      setBusy(false);
    }
  };
  const [loading, setLoading] = useState(false);
  const loadNewer = () => { begin(profile); photo.reset(profile); pressed.current = saveButton.current; };
  const by = profile?.updated_by;
  const who = by === user?.id ? "You" : by === coachId ? name ?? "The coach" : by ? "An admin" : "Somebody";

  // ---------------------------------------------------------------- what clients see
  const { large, small, x, y } = photo;
  const view = useMemo(
    () => coachView(name, { coach_id: coachId, revision: 0, ...contentOf(text), photo: large, photo_small: small, face_x: x, face_y: y }, certificates, format(today, "yyyy-MM-dd")),
    [name, coachId, text, large, small, x, y, certificates, today],
  );
  const seen = mine ? "What your clients see" : "What their clients see";
  const preview = <ProfilePreview view={view} mine={mine} waiting={photo.waiting} />;
  const [looking, setLooking] = useState(false);
  const lookButton = useRef<HTMLButtonElement>(null);

  // ---------------------------------------------------------------- the fields
  const dropped = (event: DragEvent) => {
    if (!event.dataTransfer.types.includes("Files")) return;
    event.preventDefault();
    if (event.type === "drop" && !busy) void photo.choose(event.dataTransfer.files[0]);
  };
  const input = (field: "title" | "coachingSince" | "clients" | "availability", label: string, most?: number, props: { inputMode?: "numeric"; placeholder?: string; className?: string } = {}) => (
    <Field label={label} error={wrong.get(field)} note={most ? nearLimit(text[field], most) : null}>
      {(own) => <Input {...own} {...props} autoComplete="off" value={text[field]} onChange={(event) => set({ [field]: event.target.value })} className={cn(props.className, wrong.has(field) && "border-danger")} />}
    </Field>
  );
  const select = (field: "replyHours" | "sinceMonth" | "sinceYear", label: string, options: [string, string][]) => (
    <Field label={label} error={wrong.get(field)}>
      {(own) => (
        <select {...own} value={text[field]} onChange={(event) => set({ [field]: event.target.value })} className={cn(SELECT, wrong.has(field) && "border-danger")}>
          <option value="">–</option>
          {options.map(([value, words]) => <option key={value} value={value}>{words}</option>)}
        </select>
      )}
    </Field>
  );
  const list = (field: "specialties" | "approach" | "achievements" | "languages", label: string, one: string, note?: string) => (
    <ListField label={label} hideLabel={!!note} note={note} one={one} lines={text[field]} most={LIMITS[field][0]} longest={LIMITS[field][1]} withYear={field === "achievements"} problems={wrong} onChange={(lines) => set({ [field]: lines })} />
  );
  const years = Array.from({ length: thisYear - FIRST_YEAR + 1 }, (_, i) => String(thisYear - i));
  if (text.sinceYear && !years.includes(text.sinceYear)) years.unshift(text.sinceYear);
  const number = useRef<HTMLInputElement>(null);

  return (
    <div ref={root} className={COLUMNS}>
      <div className="min-w-0 space-y-6">
        {header}
        {/* Nothing can be typed while it is on its way: it wouldn't be in what is saved. */}
        <fieldset disabled={busy} className="min-w-0 space-y-6 [&_:is(input,select,textarea,button)]:scroll-mb-40 [&_:is(input,select,textarea,button)]:scroll-mt-6">
          <div onDragOver={dropped} onDrop={dropped}>
            <OverviewCard title="Photo and title">
              <PhotoField photo={photo} alt={mine ? "Your photo" : `Photo of ${name ?? "the coach"}`} disabled={busy} />
              {input("title", "Title", LIMITS.title, { placeholder: "Strength coach" })}
            </OverviewCard>
          </div>
          <OverviewCard title="About">
            <Field label="About" hideLabel error={wrong.get("about")} note={nearLimit(text.about, LIMITS.about)}>
              {(own) => <Textarea {...own} rows={7} value={text.about} placeholder="Who you help, and how it is to train with you" onChange={(event) => set({ about: event.target.value })} className={cn(wrong.has("about") && "border-danger")} />}
            </Field>
          </OverviewCard>
          <OverviewCard title="Quick facts">
            <div className="grid gap-4 sm:grid-cols-3">
              {input("coachingSince", "Coaching since", undefined, { inputMode: "numeric", placeholder: "Year", className: "tabular-nums" })}
              {input("clients", "Clients coached", undefined, { inputMode: "numeric", className: "tabular-nums" })}
              {select("replyHours", "Replies within", REPLY_HOURS.map((hours) => [String(hours), REPLY_WORDS[hours]]))}
            </div>
            <Group label="With Dawnage since">
              <div className="grid max-w-md grid-cols-2 gap-4">
                {select("sinceMonth", "Month", MONTHS.map((month, i) => [String(i + 1), month]))}
                {select("sinceYear", "Year", years.map((year) => [year, year]))}
              </div>
            </Group>
          </OverviewCard>
          <OverviewCard title="Specialties and how I coach">
            {list("specialties", "Specialties", "specialty")}
            {list("approach", "How I coach", "point")}
          </OverviewCard>
          <Certificates coachId={coachId} admin={!mine} certificates={certificates} />
          <OverviewCard title="Achievements">{list("achievements", "Achievements", "achievement", "The year only if it is known.")}</OverviewCard>
          <OverviewCard title="Languages, availability and WhatsApp">
            <div className="grid gap-6 md:grid-cols-2">
              {list("languages", "Languages", "language")}
              <div className="space-y-4">
                {input("availability", "Availability", LIMITS.availability, { placeholder: "Mon–Sat, 7 am – 8 pm" })}
                <div className="space-y-2">
                  <Field label="WhatsApp number" error={wrong.get("whatsapp")} note="Clients get it only if you give it here.">
                    {(own) => <Input {...own} ref={number} type="tel" autoComplete="off" value={text.whatsapp} onChange={(event) => set({ whatsapp: event.target.value })} className={cn("tabular-nums", wrong.has("whatsapp") && "border-danger")} />}
                  </Field>
                  {accountPhone && text.whatsapp.trim() !== accountPhone ? (
                    <Button type="button" variant="ghost" className="-ml-3 h-auto whitespace-normal px-3 text-left text-brand-ink" onClick={() => { set({ whatsapp: accountPhone }); number.current?.focus(); }}>
                      {mine ? "Use the number of my account" : `Use the number of ${name ?? "the coach"}’s account`}
                    </Button>
                  ) : null}
                </div>
              </div>
            </div>
          </OverviewCard>
        </fieldset>

        <div className="sticky bottom-0 z-10 space-y-3 rounded-lg bg-card p-4 shadow-float">
          {conflict ? (
            <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-md bg-warning-soft px-4 py-3">
              <p className="text-sm text-foreground"><span className="font-semibold">{who} changed this profile meanwhile.</span> Nothing was overwritten.</p>
              <Button type="button" variant="outline" onClick={(event) => { pressed.current = event.currentTarget; setLoading(true); }}>Load the newer one</Button>
            </div>
          ) : null}
          {failure ? <p role="alert" className="rounded-md bg-danger-soft px-4 py-3 text-sm text-danger">{failure}</p> : null}
          <div className="flex items-center justify-end gap-3">
            <p role="status" className="mr-auto text-sm text-muted-foreground">{said}</p>
            <Button ref={lookButton} type="button" variant="outline" className="xl:hidden" onClick={() => setLooking(true)}>{seen}</Button>
            {/* Not `disabled`, which would take the focus away from who pressed it. */}
            <Button ref={saveButton} type="button" aria-disabled={busy || photo.opening} className="aria-disabled:opacity-50" onClick={() => void save()}>{busy ? "Saving…" : "Save"}</Button>
          </div>
        </div>

      </div>

      <section aria-label={seen} className="sticky top-0 hidden max-h-[calc(100dvh-7rem)] flex-col gap-3 xl:flex">
        <h2 className="font-display text-lg font-medium leading-6 text-foreground">{seen}</h2>
        {preview}
      </section>
      <Dialog open={looking} onOpenChange={setLooking}>
        <DialogContent aria-describedby={undefined} onCloseAutoFocus={(event) => { event.preventDefault(); lookButton.current?.focus(); }} className={cn("flex max-h-[94dvh] w-full max-w-[454px] flex-col gap-3 max-sm:h-dvh max-sm:max-h-none max-sm:gap-2 max-sm:p-0", LARGE_CLOSE)}>
          <DialogTitle className="flex min-h-11 items-center pr-12 max-sm:px-4 max-sm:pt-2">{seen}</DialogTitle>
          {preview}
        </DialogContent>
      </Dialog>

      <AlertDialog open={loading} onOpenChange={setLoading}>
        <AlertDialogContent onCloseAutoFocus={(event) => { event.preventDefault(); backToPressed(); }}>
          <AlertDialogHeader>
            <AlertDialogTitle>Load the newer one?</AlertDialogTitle>
            <AlertDialogDescription>What you typed here is lost.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep what I typed</AlertDialogCancel>
            <AlertDialogAction onClick={loadNewer}>Load the newer one</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog open={leaving} onOpenChange={(open) => { if (!open) setLeaving(false); }}>
        {/* On a phone it is asked from the open menu too, which lies at z-[110]. */}
        <AlertDialogContent className="max-md:z-[120]" overlayClassName="max-md:z-[120]" onCloseAutoFocus={questionClosed}>
          <AlertDialogHeader>
            <AlertDialogTitle>{busy ? "Still saving" : "Leave without saving?"}</AlertDialogTitle>
            <AlertDialogDescription>{busy ? "You go on once it is saved. If you leave now and it fails, what you typed is lost." : "What you changed in this profile is lost."}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{busy ? "Stay" : "Keep editing"}</AlertDialogCancel>
            <Button type="button" variant="ghost" className="text-danger" onClick={leave}>{busy ? "Leave now" : "Leave without saving"}</Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function Group({ label, children }: { label: string; children: ReactNode }) {
  return <div role="group" aria-label={label} className="space-y-1.5 pt-1.5"><p className="font-display text-sm font-medium text-foreground" aria-hidden>{label}</p>{children}</div>;
}
