import { Button } from "@/components/ui/button";

export interface PermissionNoticeProps {
  /** "unknown": it couldn't be read. "no": this coach can't change shared templates. */
  answer: "unknown" | "no";
  /** This coach has changes on this device that aren't saved. */
  kept: boolean;
  onRetry: () => void;
  /** Goes on with the kept changes as a template of the coach's own. */
  onCopy?: () => void;
}

/** Why a shared template can't be changed right now, and what happened to the changes the coach has made to it. */
export function PermissionNotice({ answer, kept, onRetry, onCopy }: PermissionNoticeProps) {
  return (
    <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-warning-soft py-2.5 pl-5 pr-3 text-sm font-medium text-warning">
      <span className="min-w-0 grow basis-60">
        {answer === "unknown"
          ? `We couldn't check whether you can change shared templates.${kept ? " Your changes are still kept on this device." : ""}`
          : "You can't change shared templates. Your changes are still kept on this device: copy them to go on with a template of your own."}
      </span>
      {answer === "unknown" ? <Button size="sm" variant="outline" onClick={onRetry}>Retry</Button> : <Button size="sm" variant="outline" onClick={onCopy}>Copy to your templates</Button>}
    </div>
  );
}
