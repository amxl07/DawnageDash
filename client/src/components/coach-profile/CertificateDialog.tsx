import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { BadgeCheck, ImagePlus } from "lucide-react";
import { dayText, LIMITS, tidyText, type CoachCertificate } from "@shared/coach-profile";
import { detailOf, NOT_CHECKED } from "@/components/coach-profile/Certificates";
import { useObjectUrl } from "@/components/coach-profile/PhotoField";
import { LARGE_CLOSE } from "@/components/coach-profile/ProfilePreview";
import { Field } from "@/components/running/RunFields";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { CERTIFICATES_KEY, useCertificates } from "@/hooks/useCoachProfile";
import { useToday } from "@/hooks/useToday";
import { PictureError, readPicture, useCoachMedia } from "@/lib/coach-media";
import { certificateContentOf, certificateProblemsOf, certificateTextOf, nearLimit, type CertificateText } from "@/lib/coach-profile-draft";
import { tryAgain } from "@/lib/refusal";
import { cn } from "@/lib/utils";

export interface CertificateDialogProps {
  coachId: string;
  /** Looks at a certificate first, and can mark it as checked. A coach goes straight to the form. */
  admin: boolean;
  /** null: a new one. */
  certificate: CoachCertificate | null;
  /** The dialog is gone. The id is that of the certificate it showed last; null when there is none. */
  onClosed: (id: string | null) => void;
}

/** One certificate: to fill in, or for an admin to look at and to mark. */
export function CertificateDialog({ coachId, admin, certificate, onClosed }: CertificateDialogProps) {
  const queryClient = useQueryClient();
  const { save, remove, check } = useCertificates(coachId);
  const thisYear = useToday().getFullYear();
  const [open, setOpen] = useState(true);
  /** The version that is shown. A newer one takes its place only when it is said, so that nobody marks what they haven't seen. */
  const [base, setBase] = useState(certificate);
  const [editing, setEditing] = useState(!admin || !certificate);
  const [first, setFirst] = useState(() => certificateTextOf(certificate));
  const [text, setText] = useState(first);
  const [picture, setPicture] = useState<Blob | "same" | "none">("same");
  const [opening, setOpening] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [alert, setAlert] = useState<string | null>(null);
  const [newer, setNewer] = useState(false);
  const [gone, setGone] = useState(false);
  const [question, setQuestion] = useState<"close" | "remove" | null>(null);
  /** An admin pressed "Mark as checked" though the picture didn't load. */
  const [anyway, setAnyway] = useState(false);
  const content = useRef<HTMLDivElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const markButton = useRef<HTMLButtonElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const chooseButton = useRef<HTMLButtonElement>(null);

  const latest = () => (queryClient.getQueryData<CoachCertificate[]>(CERTIFICATES_KEY(coachId)) ?? []);
  const show = (one: CoachCertificate | null) => {
    const typed = certificateTextOf(one);
    setBase(one);
    setFirst(typed);
    setText(typed);
    setPicture("same");
    setProblem(null);
    setTried(false);
    setNewer(false);
    setAnyway(false);
  };

  // ---------------------------------------------------------------- the picture
  const path = picture === "same" ? base?.picture ?? null : null;
  const address = useCoachMedia(path ? [path] : []).get(path ?? "");
  const [loaded, setLoaded] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const chosenUrl = useObjectUrl(typeof picture === "object" ? picture : null);
  const broken = !!path && (address === "" || failed === path);
  const url = path ? (broken ? null : address || null) : chosenUrl;
  const choose = async (chosen: File | undefined) => {
    if (!chosen) return;
    setOpening(true);
    setProblem(null);
    try { setPicture(await readPicture(chosen)); } catch (error) { setProblem(error instanceof PictureError ? error.message : new PictureError().message); } finally { setOpening(false); }
  };
  const image = (className: string) => (url
    ? <img src={url} alt={`${tidyText(text.name) ?? "New"}, certificate`} onLoad={() => setLoaded(path)} onError={() => setFailed(path)} className={cn("w-full rounded-md bg-sunken object-contain", className)} />
    : path && !broken ? <Skeleton className="h-48 w-full rounded-md bg-secondary" />
    : broken ? <p className="text-sm text-muted-foreground">The picture couldn't be loaded. Check your connection.</p> : null);

  // ---------------------------------------------------------------- the words
  const dirty = editing && (picture !== "same" || (Object.keys(text) as (keyof CertificateText)[]).some((field) => tidyText(text[field]) !== tidyText(first[field])));
  const problems = useMemo(() => certificateProblemsOf(text, thisYear), [text, thisYear]);
  const input = (field: keyof CertificateText, label: string, most?: number, numeric = false) => {
    const wrong = problems.find((one) => one.field === field && (tried || one.live))?.message;
    return (
      <Field label={label} error={wrong} note={most ? nearLimit(text[field], most) : null}>
        {(own) => <Input {...own} autoComplete="off" inputMode={numeric ? "numeric" : undefined} value={text[field]} onChange={(event) => setText({ ...text, [field]: event.target.value })} className={cn(numeric && "tabular-nums", wrong && "border-danger")} />}
      </Field>
    );
  };
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  // ---------------------------------------------------------------- what is done with it
  /** One thing at a time. Returns what the work returns, or null when it failed, and says so then. */
  const run = async <T,>(work: () => Promise<T>, failure: (error: unknown) => string): Promise<T | null> => {
    setBusy(true);
    setAlert(null);
    try { return await work(); } catch (error) { setAlert(failure(error)); return null; } finally { setBusy(false); }
  };
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy || opening) return;
    if (base && !dirty) return admin ? look() : setOpen(false);
    if (problems.length) {
      setTried(true);
      setTimeout(() => form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
      return;
    }
    setNewer(false);
    const done = await run(() => save({ from: base, ...certificateContentOf(text) }, picture),
      (error) => (!base && latest().length >= LIMITS.certificates ? `${LIMITS.certificates} is the most. Remove one first.` : `Couldn't save the certificate. What you typed is still here. ${tryAgain(error)}`));
    if (done === "conflict") {
      if (latest().some((one) => one.id === base?.id)) return setNewer(true);
      setBase(null);
      if (picture === "same") setPicture("none");
      return setAlert("This certificate was removed meanwhile. Save adds it again.");
    }
    if (!done) return;
    const list = latest();
    show(list.find((one) => one.id === base?.id) ?? list[list.length - 1]);   // a new one is the last
    if (admin) look(); else setOpen(false);
  };
  /** An admin sees what is stored, and can mark it. */
  const look = () => { setEditing(false); setTimeout(() => markButton.current?.focus()); };
  const mark = async () => {
    if (!base || busy) return;
    const checked = !base.checked_at;
    if (checked && broken && !anyway) return setAnyway(true);
    if (checked && path && !broken && loaded !== path) return;   // not before they have seen it
    const done = await run(() => check(base, checked), (error) => `${checked ? "Couldn't mark it." : "Couldn't take the check away."} ${tryAgain(error)}`);
    if (!done) return;
    const now = latest().find((one) => one.id === base.id);
    if (!now) { setGone(true); setTimeout(() => content.current?.focus()); return; }
    show(now);
    if (done === "conflict") setAlert("This certificate changed. Look at it again.");
  };
  const removeIt = async () => {
    if (!base || busy) return;
    if (await run(async () => { await remove(base); return true; }, (error) => `Couldn't remove the certificate. ${tryAgain(error)}`)) { setBase(null); setPicture("none"); setFirst(text); setOpen(false); }
  };
  const close = () => {
    if (busy) return;
    if (dirty) setQuestion("close"); else setOpen(false);
  };

  const says = alert ? <p role="alert" className="rounded-md bg-danger-soft px-4 py-3 text-sm text-danger">{alert}</p> : null;
  const removeButton = base ? <Button type="button" variant="ghost" className="-ml-3 mr-auto px-3 text-danger max-sm:mx-0" aria-disabled={busy} onClick={() => { if (!busy) setQuestion("remove"); }}>Remove certificate</Button> : null;
  const seal = base ? (
    <p role="status" className={cn("flex items-center gap-1.5 text-sm", base.checked_at ? "font-medium text-success" : "text-muted-foreground")}>
      {base.checked_at ? <><BadgeCheck className="h-5 w-5 shrink-0" aria-hidden />Checked on {dayText(base.checked_at)}</> : NOT_CHECKED}
    </p>
  ) : null;
  const waiting = !!path && !broken && loaded !== path;

  return (
    <Dialog open={open} onOpenChange={(to) => { if (!to) close(); }}>
      <DialogContent
        ref={content} aria-describedby={undefined}
        onOpenAutoFocus={(event) => { if (certificate) { event.preventDefault(); content.current?.focus(); } }}   // it is there to be read first, and on a phone the keyboard would lie over it
        onCloseAutoFocus={(event) => { event.preventDefault(); onClosed(base?.id ?? null); }}
        className={cn("max-h-[92dvh] w-[calc(100%-1.5rem)] max-w-lg grid-cols-[minmax(0,1fr)] overflow-y-auto rounded-xl p-5 [overflow-wrap:anywhere] focus:outline-none sm:p-6", LARGE_CLOSE)}
      >
        <DialogTitle className="min-h-6 pr-10 leading-snug">{base ? base.name : "Add a certificate"}</DialogTitle>
        {gone ? (
          <>
            <p role="alert" className="text-sm text-foreground">This certificate was removed meanwhile.</p>
            <Button type="button" variant="outline" className="justify-self-end" onClick={() => { setBase(null); setOpen(false); }}>Close</Button>
          </>
        ) : base && !editing ? (
          <>
            {detailOf(base) ? <p className="-mt-3 text-sm text-muted-foreground">{detailOf(base)}</p> : null}
            {image("max-h-[52dvh]")}
            {base.credential_id ? <div><p className="text-sm text-muted-foreground">Credential ID</p><p className="select-all font-display text-xl font-semibold text-foreground">{base.credential_id}</p></div> : null}
            {seal}
            {says}
            {anyway && broken ? <p role="alert" className="text-sm font-medium text-foreground">The picture didn't load. Mark it anyway?</p> : null}
            <div className="flex flex-wrap items-center justify-end gap-2 max-sm:flex-col-reverse max-sm:items-stretch">
              {removeButton}
              <Button type="button" variant="outline" aria-disabled={busy} onClick={() => { if (!busy) { setAlert(null); setEditing(true); setTimeout(() => form.current?.querySelector("input")?.focus()); } }}>Change</Button>
              <Button ref={markButton} type="button" variant={base.checked_at ? "outline" : "default"} aria-disabled={busy || (!base.checked_at && waiting)} className="aria-disabled:opacity-50" onClick={() => void mark()}>
                {base.checked_at ? "Take the check away" : anyway && broken ? "Mark it anyway" : "Mark as checked"}
              </Button>
            </div>
          </>
        ) : (
          <form ref={form} noValidate onSubmit={(event) => void submit(event)} className="space-y-4">
            {seal}
            {base?.checked_at ? <p className="rounded-md bg-warning-soft px-4 py-3 text-sm text-foreground">Changing it takes the seal away until an admin has looked again.</p> : null}
            <fieldset disabled={busy} className="min-w-0 space-y-4">
              {input("name", "Name", LIMITS.certificate)}
              <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_7rem]">
                {input("issuer", "Issuer", LIMITS.issuer)}
                {input("year", "Year", undefined, true)}
              </div>
              {input("credentialId", "Credential ID", LIMITS.credentialId)}
            </fieldset>
            <div className="space-y-3">
              {image("max-h-64")}
              {problem ? <p role="alert" className="text-sm font-medium text-danger">{problem}</p> : null}
              <div className="flex flex-wrap items-center gap-2">
                <input ref={file} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" tabIndex={-1} aria-hidden onChange={(event) => { void choose(event.target.files?.[0]); event.target.value = ""; }} />
                <Button ref={chooseButton} type="button" variant="outline" aria-disabled={busy || opening} className="aria-disabled:opacity-50" onClick={() => { if (!busy && !opening) file.current?.click(); }}>
                  <ImagePlus aria-hidden />{opening ? "Opening the picture…" : path || typeof picture === "object" ? "Choose another picture" : "Choose a picture"}
                </Button>
                {path || typeof picture === "object" ? <Button type="button" variant="ghost" className="text-danger" aria-disabled={busy} onClick={() => { if (!busy) { setPicture(base?.picture ? "none" : "same"); chooseButton.current?.focus(); } }}>Remove picture</Button> : null}
              </div>
            </div>
            {says}
            {newer ? (
              <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-md bg-warning-soft px-4 py-3">
                <p className="min-w-0 basis-60 text-sm text-foreground"><span className="font-semibold">This certificate changed meanwhile.</span> Nothing was overwritten. The newer one takes the place of what you typed.</p>
                <Button type="button" variant="outline" onClick={() => { show(latest().find((one) => one.id === base?.id) ?? null); content.current?.focus(); }}>Load the newer one</Button>
              </div>
            ) : null}
            <div className="flex flex-wrap items-center justify-end gap-2">
              {removeButton}
              <Button type="submit" aria-disabled={busy || opening} className="aria-disabled:opacity-50">{busy ? "Saving…" : "Save"}</Button>
            </div>
          </form>
        )}
        <Ask open={question === "remove"} title="Remove this certificate?" words="Clients no longer see it, and its picture is deleted." keep="Keep it" go="Remove" onClose={() => setQuestion(null)} onGo={() => void removeIt()} />
        <Ask open={question === "close"} title="Close without saving?" words="What you typed here is lost." keep="Keep editing" go="Close without saving" onClose={() => setQuestion(null)} onGo={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}

/** A question over the dialog. The focus goes back to where it was. */
function Ask({ open, title, words, keep, go, onClose, onGo }: { open: boolean; title: string; words: string; keep: string; go: string; onClose: () => void; onGo: () => void }) {
  const pressed = useRef<Element | null>(null);
  return (
    <AlertDialog open={open} onOpenChange={(to) => { if (!to) onClose(); }}>
      <AlertDialogContent onOpenAutoFocus={() => { pressed.current = document.activeElement; }} onCloseAutoFocus={(event) => { event.preventDefault(); (pressed.current as HTMLElement | null)?.focus(); }}>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{words}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{keep}</AlertDialogCancel>
          <AlertDialogAction onClick={onGo}>{go}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
