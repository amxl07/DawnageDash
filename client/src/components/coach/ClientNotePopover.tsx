/**
 * A client's private note, read and edited beside what opened it. It belongs to the page, not to the row, so what is being
 * typed stays when the row leaves the view or the table gives way to cards. Leaving the page asks first; Back doesn't, so
 * what was typed is kept in memory and comes back with the note.
 */
import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Button } from "@/components/ui/button";
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/contexts/AuthContext";
import { useLeaveGuard } from "@/hooks/useLeaveGuard";
import { leavingNow, onBack } from "@/lib/leave-guard";
import { dropNoteDraft, keepNoteDraft, noteDraft } from "@/lib/note-drafts";
import { supabase } from "@/lib/supabase";
import { UnsavedNoteQuestion } from "./UnsavedNoteQuestion";

/** How close to the window's edge the note may come. */
const EDGE = 12;

export interface NoteTarget { id: string; name: string; note: string | null; anchor: HTMLElement }

interface Props {
  target: NoteTarget;
  save: (client: { id: string; name: string }, note: string) => Promise<boolean>;
  onClosed: () => void;
}

export function ClientNotePopover({ target, save, onClosed }: Props) {
  const { id, name, note } = target;
  const userId = useAuth().user?.id;
  /** What was typed here before and left unsaved. */
  const [kept] = useState(() => noteDraft(userId, id));
  const [open, setOpen] = useState(true);
  const [reading, setReading] = useState(false);
  const [failed, setFailed] = useState(false);
  /** The note as just read, while it is edited; null before. */
  const [fresh, setFresh] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);
  const editing = fresh !== null;
  const unsaved = editing && (draft !== fresh || saving);

  // Beside the button that opened it, or the client's menu button once that has gone (table and cards are different
  // elements), else where it was. Kept within the window's height; the sides are Radix's to keep. While the note is edited it
  // holds its place, also when a live change moves the row: only a gone button or a changed window moves it.
  const rect = useRef(target.anchor.getBoundingClientRect());
  const placed = useRef<{ at: Element | null; window: string }>({ at: target.anchor, window: "" });
  const held = useRef(editing);
  held.current = editing;
  const anchor = useRef({
    getBoundingClientRect: () => {
      const at = target.anchor.isConnected ? target.anchor : document.querySelector(`[data-menu-for="${id}"]`);
      const size = `${window.innerWidth}x${window.innerHeight}`;
      if (at && !(held.current && placed.current.at === at && placed.current.window === size)) {
        rect.current = at.getBoundingClientRect();
        placed.current = { at, window: size };
      }
      const { x, y, width, height } = rect.current;
      return new DOMRect(x, Math.max(EDGE, Math.min(y, window.innerHeight - height - EDGE)), width, height);
    },
  });

  const field = useRef<HTMLTextAreaElement>(null);
  /** Where the coach was going when asked, and then where they chose to go. */
  const going = useRef<(() => void) | null>(null);
  const chosen = useRef<(() => void) | null>(null);
  const [asking, setAsking] = useState(false);
  const askingNow = useRef(false);
  askingNow.current = asking;
  useLeaveGuard(unsaved, (go) => { going.current = go; setAsking(true); });
  // Back leaves at once. While the page it goes to loads, this one is no longer updated, so it has to be gone before that.
  useEffect(() => onBack(() => flushSync(() => { setAsking(false); onClosed(); })), []);

  const close = () => setOpen(false);

  // Read again before editing, so a save never overwrites a newer note written elsewhere. If that fails, there is no editing.
  const edit = async () => {
    if (reading) return;
    setReading(true);
    setFailed(false);
    const { data, error } = await supabase.from("coach_notes").select("client_id, note").eq("client_id", id).maybeSingle();
    setReading(false);
    if (error) return setFailed(true);
    const text = (data?.note as string | null) ?? "";
    setFresh(text);
    setDraft(kept?.draft ?? text);
  };

  useEffect(() => {
    if (fresh === null) return;
    if (draft === fresh) dropNoteDraft(userId, id);
    else keepNoteDraft(userId, id, { draft, base: kept?.base ?? fresh });
  }, [draft, fresh]);

  const cancel = () => { dropNoteDraft(userId, id); close(); };
  /** Leaving while the note is on its way keeps what was typed: should the save fail, it is here to come back to. */
  const leave = () => {
    if (!saving) dropNoteDraft(userId, id);
    chosen.current = going.current;
    setAsking(false);
  };
  const questionClosed = () => {
    const go = chosen.current;
    chosen.current = null;
    if (!go) return field.current?.focus();
    const gone = leavingNow();
    go();
    gone();
    close();
  };

  // Without a note there is nothing to show first, and an unsaved one belongs in the editor: both go straight there.
  const first = useRef(!note || !!kept);
  useEffect(() => {
    if (first.current) { first.current = false; void edit(); }
  }, []);

  useEffect(() => {
    if (!unsaved) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [unsaved]);

  const submit = async () => {
    if (saving) return;
    setSaving(true);
    const saved = await save({ id, name }, draft);
    setSaving(false);
    if (!saved) return;
    dropNoteDraft(userId, id);
    setFresh(draft);
    // Asked about leaving meanwhile: it is saved, so go there.
    if (!askingNow.current) return close();
    chosen.current = going.current;
    setAsking(false);
  };

  /** A click outside or Escape never drops what was typed: only Cancel does. */
  const keep = (event: Event) => { if (unsaved) event.preventDefault(); };

  return (
    <Popover modal open={open} onOpenChange={(next) => { if (!next) close(); }}>
      <PopoverAnchor virtualRef={anchor} />
      <PopoverContent
        align="end"
        collisionPadding={EDGE}
        sticky="always"
        updatePositionStrategy="always"
        aria-label={`Private note about ${name}`}
        className="max-h-[var(--radix-popover-content-available-height)] w-80 max-w-[calc(100vw-24px)] space-y-3 overflow-y-auto"
        onEscapeKeyDown={keep}
        onInteractOutside={keep}
        onCloseAutoFocus={(event) => { event.preventDefault(); onClosed(); }}
      >
        <p className="font-display text-sm font-semibold [overflow-wrap:anywhere]">Private note about {name}</p>
        {kept && (editing ? draft !== fresh : kept.draft !== (note ?? "")) ? <p className="text-sm font-semibold text-warning">You haven't saved this yet.</p> : null}
        {editing && kept && fresh !== kept.base && fresh !== draft ? (
          <div className="text-sm">
            <p className="font-semibold">The saved note has changed since:</p>
            <p className="whitespace-pre-wrap text-muted-foreground [overflow-wrap:anywhere]">{fresh || "It is empty now."}</p>
          </div>
        ) : null}
        {editing ? (
          <>
            <Textarea ref={field} aria-label="Private note" autoFocus rows={5} value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Add a note about this client…" className="text-sm" />
            <div className="flex gap-2">
              <Button type="button" onClick={submit} aria-disabled={saving} className={saving ? "opacity-50" : undefined}>{saving ? "Saving…" : "Save"}</Button>
              <Button type="button" variant="ghost" onClick={cancel} disabled={saving}>Cancel</Button>
            </div>
          </>
        ) : (
          <>
            {kept || note ? <p className="whitespace-pre-wrap text-sm [overflow-wrap:anywhere]">{kept?.draft ?? note}</p> : null}
            {failed ? <p role="alert" className="text-sm text-danger">Couldn't read the latest note, so it can't be edited yet.</p> : null}
            {reading && !note ? <p className="text-sm text-muted-foreground">Reading the note…</p> : null}
            {/* One button for both, and never disabled: the focus stays on it. */}
            <Button type="button" variant="secondary" onClick={edit} aria-disabled={reading} className={reading ? "opacity-50" : undefined}>{failed ? "Try again" : "Edit"}</Button>
          </>
        )}
      </PopoverContent>
      <UnsavedNoteQuestion open={asking} saving={saving} name={name} onStay={() => setAsking(false)} onLeave={leave} onClosed={questionClosed} />
    </Popover>
  );
}
