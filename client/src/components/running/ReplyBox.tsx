import { useEffect, useId, useRef, useState } from "react";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button, buttonVariants } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/contexts/AuthContext";
import { dropNoteDraft, keepNoteDraft, noteDraft } from "@/lib/note-drafts";

export interface ReplyBoxProps {
  logId: string;
  name: string | null;
  reply: { body: string; coach_id: string | null } | undefined;
  mayReply: boolean;
  /** Each throws when it wasn't done. */
  save: (logId: string, body: string) => Promise<void>;
  remove: (logId: string) => Promise<void>;
  most?: number;
  /** For a box that was opened by a button: it takes the focus, and "Cancel" closes it. */
  onClose?: () => void;
}

/** The coach's reply under a logged run or meal. Words not sent yet stay when the week is closed or another tab is opened. An admin only reads it. */
export function ReplyBox({ logId, name, reply, mayReply, save, remove, most = 2000, onClose }: ReplyBoxProps) {
  const { user } = useAuth();
  const said = reply?.body ?? "";
  const client = name ?? "your client";
  const [kept] = useState(() => noteDraft(user?.id, logId));
  const [editing, setEditing] = useState(!!kept && !!reply);
  const [text, setText] = useState(kept?.draft ?? "");
  const [busy, setBusy] = useState<"saving" | "deleting" | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const fieldId = useId();
  const box = useRef<HTMLTextAreaElement>(null);
  const editButton = useRef<HTMLButtonElement>(null);
  const deleteButton = useRef<HTMLButtonElement>(null);
  /** Where the focus goes after the next draw: the control that had it is gone. */
  const next = useRef<"box" | "edit" | null>(null);

  useEffect(() => {
    const target = next.current === "box" ? box.current : next.current === "edit" ? editButton.current : null;
    if (!target) return;
    next.current = null;
    // Not when the coach has gone on to something else meanwhile.
    const at = document.activeElement;
    if (!at || at === document.body || at.closest("[role=alertdialog]")) target.focus();
  });

  // A reply that comes in from another device doesn't take away what is being written here.
  const writing = mayReply && (editing || !reply || !!text.trim());
  const unsent = writing && text.trim() !== said.trim();
  useEffect(() => {
    if (!mayReply) return;
    if (unsent) keepNoteDraft(user?.id, logId, { draft: text, base: said });
    else dropNoteDraft(user?.id, logId);
  }, [mayReply, unsent, user?.id, logId, text, said]);
  useEffect(() => {
    if (!unsent) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [unsent]);

  if (!mayReply && !reply) return null;

  const send = async () => {
    setBusy("saving");
    setProblem(null);
    try {
      await save(logId, text.trim());
      next.current = "edit";
      setEditing(false);
      setText("");
    } catch {
      next.current = "box";
      setProblem(`Couldn't ${reply ? "save" : "send"} your reply. Your words are still here. Check your connection and try again.`);
    } finally {
      setBusy(null);
    }
  };
  const erase = async () => {
    setBusy("deleting");
    setProblem(null);
    try {
      await remove(logId);
      next.current = "box";
    } catch {
      next.current = "edit";
      setProblem("Couldn't delete your reply. Check your connection and try again.");
    } finally {
      setBusy(null);
    }
  };

  const cancel = () => {
    next.current = "edit";
    setText("");
    setProblem(null);
    setEditing(false);
    if (reply || !onClose) return;
    dropNoteDraft(user?.id, logId);
    onClose();
  };

  const failure = problem ? <p role="alert" className="text-sm text-danger">{problem}</p> : null;

  if (!writing) {
    return (
      <div className="space-y-2 rounded-md bg-sunken px-4 py-3">
        <p className="text-xs text-muted-foreground">{!mayReply ? "Reply from the coach" : reply!.coach_id === user?.id ? "Your reply" : "Reply from another coach"}</p>
        <p className="whitespace-pre-wrap text-sm text-foreground [overflow-wrap:anywhere]">{said}</p>
        {mayReply ? (
          <div className="flex flex-wrap gap-2">
            <Button ref={editButton} type="button" size="sm" variant="secondary" className="min-h-11 sm:min-h-9" disabled={!!busy} onClick={() => { next.current = "box"; setText(said); setProblem(null); setEditing(true); }}>Edit</Button>
            <Button ref={deleteButton} type="button" size="sm" variant="ghost" className="min-h-11 sm:min-h-9" disabled={!!busy} onClick={() => setAsking(true)}>{busy === "deleting" ? "Deleting…" : "Delete"}</Button>
          </div>
        ) : null}
        {failure}
        <AlertDialog open={asking} onOpenChange={setAsking}>
          <AlertDialogContent onCloseAutoFocus={(event) => { event.preventDefault(); deleteButton.current?.focus(); }}>
            <AlertDialogHeader>
              <AlertDialogTitle>Delete your reply?</AlertDialogTitle>
              <AlertDialogDescription>{name ?? "Your client"} won't see it any more.</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction className={buttonVariants({ variant: "destructive" })} onClick={() => void erase()}>Delete</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    );
  }

  return (
    <form className="space-y-2" onSubmit={(event) => { event.preventDefault(); void send(); }}>
      <label htmlFor={fieldId} className="block text-xs text-muted-foreground">{reply ? `Your reply to ${client}` : `Reply to ${client}`}</label>
      <Textarea id={fieldId} ref={box} value={text} maxLength={most} autoFocus={!!onClose && !kept} rows={2} readOnly={!!busy} className="min-h-[64px]" onChange={(event) => setText(event.target.value)} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm" className="min-h-11 sm:min-h-9" disabled={!!busy || !text.trim()}>{busy ? (reply ? "Saving…" : "Sending…") : reply ? "Save reply" : "Send reply"}</Button>
        {reply || onClose ? <Button type="button" size="sm" variant="ghost" className="min-h-11 sm:min-h-9" disabled={!!busy} onClick={cancel}>Cancel</Button> : null}
      </div>
      {failure}
    </form>
  );
}
