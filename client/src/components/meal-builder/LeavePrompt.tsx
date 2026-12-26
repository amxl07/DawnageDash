import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { useLeaveGuard } from "@/hooks/useLeaveGuard";
import { leavingNow, onBack } from "@/lib/leave-guard";
import type { Doubt } from "@/lib/nutrition/plan-checks";
import type { Failure } from "./FailureBar";
import { DoubtList } from "./ToCheck";
import { useSettled } from "./useSettled";

/** What the question says. `kept`: the browser holds the changes. */
export interface LeaveWords {
  title: string;
  question: (kept: boolean) => string;
  /** While what is on screen is already on its way. */
  busyTitle: string;
  busyQuestion: (kept: boolean) => string;
  publish: string;
  publishing: string;
  /** The message once it has worked. */
  done: string;
}

/** For one client's plan. `name`: first name, or null when the client has none on file. */
export const clientWords = (name: string | null): LeaveWords => ({
  title: "Unpublished changes",
  question: (kept) => `${name ? `${name}'s` : "This"} plan has changes that ${name ?? "your client"} can't see yet. ${
    kept ? "Publish now, keep for later, or discard?" : "This browser can't keep them, so leaving without publishing loses them."}`,
  busyTitle: "Still publishing",
  busyQuestion: (kept) => `${name ? `${name}'s` : "This"} plan is being published. Wait for it, or leave now? ${
    kept ? "If it fails, a message tells you, and the changes stay on this device." : "This browser can't keep the changes: if you leave and it fails, they are lost."}`,
  publish: "Publish now",
  publishing: "Publishing…",
  done: `Published. ${name ?? "Your client"} will see it in the app.`,
});

export interface LeavePromptProps {
  words: LeaveWords;
  /** There are unpublished changes, so leaving asks first. */
  dirty: boolean;
  /** A publish is on its way. */
  publishing: boolean;
  /** And it carries exactly the plan on screen. */
  sending: boolean;
  /** The browser holds the changes. When it can't, leaving without publishing loses them. */
  kept: boolean;
  failure: Failure | null;
  /** What has to be known before publishing: it replaces a plan these changes didn't start from. */
  newer?: string | null;
  /** What in the plan is probably a mistake, read when the question comes up. */
  doubts?: () => Doubt[];
  /** True once the plan is out. `over`: also in the place of that newer plan. */
  onPublish: (over: boolean) => Promise<boolean>;
  onDiscard: () => void;
}

/** "Publish now, keep for later, or discard?" (spec §10.9). Closing it stays on the page, and so does a publish that fails. */
export function LeavePrompt({ words, dirty, publishing, sending, kept, failure, newer = null, doubts, onPublish, onDiscard }: LeavePromptProps) {
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const go = useRef<(() => void) | null>(null);   // where the coach was going; null once they stay or have gone
  const next = useRef<(() => void) | null>(null);  // the same, once they have chosen to go
  const gone = useRef<(() => void) | null>(null);  // ends the moment between that choice and going
  const from = useRef<Element | null>(null);       // what they clicked, which takes the focus back when they stay
  const body = useRef<HTMLDivElement>(null);
  const onItsWay = sending || waiting;   // nothing is left to decide but whether to wait for it
  const toCheck = open && !onItsWay ? doubts?.() ?? [] : [];

  const settled = useSettled(open && !onItsWay, `${failure?.message} ${newer} ${toCheck.length}`);

  useLeaveGuard(dirty, (where) => {
    go.current = where;
    from.current = document.activeElement;
    setOpen(true);
  });

  const stay = () => { go.current = null; setOpen(false); };
  /** Closes the question, and goes once it is off the screen: while the next page loads, React no longer updates this one. */
  const leave = () => {
    if (go.current) {   // not for a second press, which must not undo the first
      next.current = go.current;
      gone.current = leavingNow();
    }
    stay();
  };
  useEffect(() => () => gone.current?.(), []);

  // Back goes at once, and while the page it goes to is loading, React no longer updates this one: the question has to be off the
  // screen before the app hears of it. A new Dialog has no closing animation to wait for.
  const [round, setRound] = useState(0);
  useEffect(() => {
    if (!open) return;
    return onBack(() => flushSync(() => { stay(); setRound((n) => n + 1); }));
  }, [open]);

  // Leaves by itself once nothing is unpublished: after "Publish now", or when a publish that was already on its way is done.
  // An edit made in the meantime is still unpublished, so then the question stays.
  useEffect(() => { if (open && !dirty && !waiting) leave(); }, [open, dirty, waiting]);

  // Without the copy on this device, closing the tab would lose the changes too.
  useEffect(() => {
    if (!dirty || kept) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty, kept]);

  const publish = async () => {
    setWaiting(true);
    // When it fails, the coach stays with their changes and the reason.
    if (await onPublish(newer !== null)) toast({ title: words.done });
    setWaiting(false);
  };

  return (
    <Dialog key={round} open={open} onOpenChange={(now) => { if (!now) stay(); }}>
      {/* The focus starts on the dialog, not on a button: a held Enter on the link must not publish or discard anything. */}
      <DialogContent
        ref={body}
        tabIndex={-1}
        // On a phone it is asked from the open menu too, which lies at z-[110].
        className="outline-none max-md:z-[120]"
        overlayClassName="max-md:z-[120]"
        onOpenAutoFocus={(e) => { e.preventDefault(); body.current?.focus(); }}
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          const going = next.current;
          next.current = null;
          if (going) { going(); gone.current?.(); } else if (from.current?.isConnected) (from.current as HTMLElement).focus();
        }}
      >
        <DialogHeader>
          <DialogTitle>{onItsWay ? words.busyTitle : words.title}</DialogTitle>
          <DialogDescription>
            {onItsWay ? words.busyQuestion(kept) : `${newer ? `${newer} Publishing yours replaces it. ` : ""}${words.question(kept)}`}
          </DialogDescription>
        </DialogHeader>
        {toCheck.length > 0 ? <DoubtList doubts={toCheck} /> : null}
        <DialogFooter className="gap-2 sm:space-x-0">
          {onItsWay ? (
            <>
              <Button key="leave" variant="secondary" onClick={leave}>Leave now</Button>
              <Button key="wait" disabled={waiting} onClick={() => void publish()}>{waiting ? words.publishing : "Wait"}</Button>
            </>
          ) : (
            <>
              {/* Off while an older version is on its way to the client: that can't be taken back from here. The keys keep React from
                  turning one button into another while it is being pressed. */}
              <Button key="discard" variant="ghost" className="text-danger" disabled={publishing || !settled} onClick={() => { onDiscard(); leave(); }}>Discard</Button>
              {kept ? <Button key="keep" variant="secondary" onClick={leave}>Keep for later</Button> : null}
              <Button key="publish" disabled={!settled} onClick={() => void publish()}>{newer ? "Publish mine anyway" : toCheck.length > 0 ? "Publish anyway" : words.publish}</Button>
            </>
          )}
        </DialogFooter>
        {/* Below the dialog and outside its layout: it can appear while the coach is about to press something. */}
        {failure && !onItsWay ? (
          <div role="alert" className="absolute inset-x-0 top-full mx-auto mt-3 w-[calc(100%-2rem)] rounded-md bg-danger-soft px-4 py-2.5 text-sm text-danger shadow-float sm:w-full">
            <span className="font-semibold">{failure.message}</span>
            {failure.detail ? <span className="block text-xs">{failure.detail}</span> : null}
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
