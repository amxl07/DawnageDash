import { useEffect, useRef, useState } from "react";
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
  publishing: boolean;
  /** The browser holds the changes. When it can't, leaving without publishing loses them. */
  kept: boolean;
  failure: PublishFailure | null;
  /** True once the plan is out. */
  onPublish: () => Promise<boolean>;
  onDiscard: () => void;
}

/** "Publish now, keep for later, or discard?" (spec §10.9). Closing it stays on the page, and so does a publish that fails. */
export function LeavePrompt({ name, dirty, publishing, kept, failure, onPublish, onDiscard }: LeavePromptProps) {
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const go = useRef<(() => void) | null>(null);   // where the coach was going; null once they stay or have gone
  const from = useRef<Element | null>(null);       // what they clicked, which takes the focus back when they stay
  const body = useRef<HTMLDivElement>(null);
  const who = name ?? "your client";

  useLeaveGuard(dirty, (next) => {
    go.current = next;
    from.current = document.activeElement;
    setOpen(true);
  });

  const stay = () => { go.current = null; setOpen(false); };
  const leave = () => {
    const next = go.current;
    stay();
    next?.();
  };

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
    <Dialog open={open} onOpenChange={(next) => { if (!next) stay(); }}>
      {/* The focus starts on the dialog, not on a button: a held Enter on the link must not publish or discard anything. */}
      <DialogContent
        ref={body}
        tabIndex={-1}
        className="outline-none"
        onOpenAutoFocus={(e) => { e.preventDefault(); body.current?.focus(); }}
        onCloseAutoFocus={(e) => { e.preventDefault(); if (from.current?.isConnected) (from.current as HTMLElement).focus(); }}
      >
        <DialogHeader>
          <DialogTitle>Unpublished changes</DialogTitle>
          <DialogDescription>
            {name ? `${name}'s` : "This"} plan has changes that {who} can't see yet. {kept ? "Publish now, keep for later, or discard?" : "This browser can't keep them, so leaving without publishing loses them."}
          </DialogDescription>
        </DialogHeader>
        {failure && !waiting ? (
          <div role="alert" className="rounded-md bg-danger-soft px-4 py-2.5 text-sm text-danger">
            <span className="font-semibold">{failure.message}</span>
            {failure.detail ? <span className="block text-xs">{failure.detail}</span> : null}
          </div>
        ) : null}
        <DialogFooter className="gap-2 sm:space-x-0">
          {/* A plan on its way to the client can't be taken back from here. */}
          <Button variant="ghost" className="text-danger" disabled={publishing} onClick={() => { onDiscard(); leave(); }}>Discard</Button>
          {kept ? <Button variant="secondary" onClick={leave}>Keep for later</Button> : null}
          <Button disabled={waiting} onClick={() => void publish()}>{waiting ? "Publishing…" : "Publish now"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
