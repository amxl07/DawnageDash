/**
 * A client's private note, read and edited beside what opened it. It belongs to the page, not to the row, so what is being
 * typed stays when the row leaves the view or the table gives way to cards.
 */
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/lib/supabase";

export interface NoteTarget { id: string; name: string; note: string | null; anchor: HTMLElement }

interface Props {
  target: NoteTarget;
  save: (client: { id: string; name: string }, note: string) => Promise<boolean>;
  onClosed: () => void;
}

export function ClientNotePopover({ target, save, onClosed }: Props) {
  const { id, name, note } = target;
  const [open, setOpen] = useState(true);
  const [reading, setReading] = useState(false);
  const [failed, setFailed] = useState(false);
  /** The note as just read, while it is edited; null before. */
  const [fresh, setFresh] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);
  const editing = fresh !== null;
  const unsaved = editing && (draft !== fresh || saving);

  // Beside the button that opened it; where that was, once it has left.
  const rect = useRef(target.anchor.getBoundingClientRect());
  const anchor = useRef({
    getBoundingClientRect: () => {
      if (target.anchor.isConnected) rect.current = target.anchor.getBoundingClientRect();
      return rect.current;
    },
  });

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
    setDraft(text);
  };

  // Without a note there is nothing to show first: it goes straight to the editor.
  const first = useRef(!note);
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
    if (await save({ id, name }, draft)) close();
    setSaving(false);
  };

  /** A click outside or Escape never drops what was typed: only Cancel does. */
  const keep = (event: Event) => { if (unsaved) event.preventDefault(); };

  return (
    <Popover modal open={open} onOpenChange={(next) => { if (!next) close(); }}>
      <PopoverAnchor virtualRef={anchor} />
      <PopoverContent
        align="end"
        collisionPadding={12}
        aria-label={`Private note about ${name}`}
        className="max-h-[var(--radix-popover-content-available-height)] w-80 max-w-[calc(100vw-24px)] space-y-3 overflow-y-auto"
        onEscapeKeyDown={keep}
        onInteractOutside={keep}
        onCloseAutoFocus={(event) => { event.preventDefault(); onClosed(); }}
      >
        <p className="font-display text-sm font-semibold [overflow-wrap:anywhere]">Private note about {name}</p>
        {editing ? (
          <>
            <Textarea aria-label="Private note" autoFocus rows={5} value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Add a note about this client…" className="text-sm" />
            <div className="flex gap-2">
              <Button type="button" onClick={submit} aria-disabled={saving} className={saving ? "opacity-50" : undefined}>{saving ? "Saving…" : "Save"}</Button>
              <Button type="button" variant="ghost" onClick={close} disabled={saving}>Cancel</Button>
            </div>
          </>
        ) : (
          <>
            {note ? <p className="whitespace-pre-wrap text-sm [overflow-wrap:anywhere]">{note}</p> : null}
            {failed ? <p role="alert" className="text-sm text-danger">Couldn't read the latest note, so it can't be edited yet.</p> : null}
            {reading && !note ? <p className="text-sm text-muted-foreground">Reading the note…</p> : null}
            {/* One button for both, and never disabled: the focus stays on it. */}
            <Button type="button" variant="secondary" onClick={edit} aria-disabled={reading} className={reading ? "opacity-50" : undefined}>{failed ? "Try again" : "Edit"}</Button>
          </>
        )}
      </PopoverContent>
    </Popover>
  );
}
