import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { useLeaveGuard } from "@/hooks/useLeaveGuard";
import type { PublishFailure } from "./usePublishPlan";

export interface LeavePromptProps {
  /** First name, or null when the client has no name on file. */
  name: string | null;
  /** There are unpublished changes, so leaving asks first. */
  dirty: boolean;
  /** A publish is on its way. */
  publishing: boolean;
  /** And it carries exactly the plan on screen. */
  sending: boolean;
  /** The browser holds the changes. When it can't, leaving without publishing loses them. */
  kept: boolean;
  failure: PublishFailure | null;
  /** True once the plan is out. */
  onPublish: () => Promise<boolean>;
  onDiscard: () => void;
}

/** How long publishing and discarding stay off after the question appears or changes, so a press meant for what was there before can't hit them. */
const SETTLE_MS = 700;

/** "Publish now, keep for later, or discard?" (spec §10.9). Closing it stays on the page, and so does a publish that fails. */
export function LeavePrompt({ name, dirty, publishing, sending, kept, failure, onPublish, onDiscard }: LeavePromptProps) {
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const go = useRef<(() => void) | null>(null);   // where the coach was going; null once they stay or have gone
  const next = useRef<(() => void) | null>(null);  // the same, once they have chosen to go
  const from = useRef<Element | null>(null);       // what they clicked, which takes the focus back when they stay
  const body = useRef<HTMLDivElement>(null);
  const who = name ?? "your client";
  const whose = name ? `${name}'s` : "This";
  const onItsWay = sending || waiting;   // nothing is left to decide but whether to wait for it

  const [settled, setSettled] = useState(false);
  // Before the change is drawn, so there is no moment in which the new buttons can already be pressed.
  useLayoutEffect(() => {
    setSettled(false);
    if (!open || onItsWay) return;
    const timer = setTimeout(() => setSettled(true), SETTLE_MS);
    return () => clearTimeout(timer);
  }, [open, onItsWay, failure?.message]);

  useLeaveGuard(dirty, (where) => {
    go.current = where;
    from.current = document.activeElement;
    setOpen(true);
  });

  const stay = () => { go.current = null; setOpen(false); };
  /** Closes the question, and goes once it is off the screen: while the next page loads, React no longer updates this one. */
  const leave = () => { next.current = go.current; stay(); };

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
    if (await onPublish()) toast({ title: `Published. ${name ?? "Your client"} will see it in the app.` });
    setWaiting(false);
  };

  return (
    <Dialog open={open} onOpenChange={(now) => { if (!now) stay(); }}>
      {/* The focus starts on the dialog, not on a button: a held Enter on the link must not publish or discard anything. */}
      <DialogContent
        ref={body}
        tabIndex={-1}
        className="outline-none"
        onOpenAutoFocus={(e) => { e.preventDefault(); body.current?.focus(); }}
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          const going = next.current;
          next.current = null;
          if (going) going(); else if (from.current?.isConnected) (from.current as HTMLElement).focus();
        }}
      >
        <DialogHeader>
          <DialogTitle>{onItsWay ? "Still publishing" : "Unpublished changes"}</DialogTitle>
          <DialogDescription>
            {onItsWay ? (
              <>
                {whose} plan is being published. Wait for it, or leave now?{" "}
                {kept ? "If it fails, a message tells you, and the changes stay on this device." : "This browser can't keep the changes: if you leave and it fails, they are lost."}
              </>
            ) : (
              <>
                {whose} plan has changes that {who} can't see yet.{" "}
                {kept ? "Publish now, keep for later, or discard?" : "This browser can't keep them, so leaving without publishing loses them."}
              </>
            )}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter className="gap-2 sm:space-x-0">
          {onItsWay ? (
            <>
              <Button key="leave" variant="secondary" onClick={leave}>Leave now</Button>
              <Button key="wait" disabled={waiting} onClick={() => void publish()}>{waiting ? "Publishing…" : "Wait"}</Button>
            </>
          ) : (
            <>
              {/* Off while an older version is on its way to the client: that can't be taken back from here. The keys keep React from
                  turning one button into another while it is being pressed. */}
              <Button key="discard" variant="ghost" className="text-danger" disabled={publishing || !settled} onClick={() => { onDiscard(); leave(); }}>Discard</Button>
              {kept ? <Button key="keep" variant="secondary" onClick={leave}>Keep for later</Button> : null}
              <Button key="publish" disabled={!settled} onClick={() => void publish()}>Publish now</Button>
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
