/** The note icon and the menu of one client. */
import { useRef } from "react";
import { MoreHorizontal, StickyNote } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { whatsappUrl } from "@/lib/client-facts";
import type { RosterEntry } from "@/lib/coach-roster";
import { cn } from "@/lib/utils";

export type ClientAction = "note" | "package" | "unassign";
/** `opener` is where the focus goes back to afterwards. */
export type OnAction = (action: ClientAction, entry: RosterEntry, opener: HTMLElement) => void;

export function ClientActions({ entry, onAction, size, className }: { entry: RosterEntry; onAction: OnAction; size: string; className?: string }) {
  const trigger = useRef<HTMLButtonElement>(null);
  // Acted on once the menu has closed: a dialog opened while it is still there can leave the page unclickable.
  const chosen = useRef<ClientAction | null>(null);
  const message = whatsappUrl(entry.phone);
  const item = "min-h-11 cursor-pointer px-3";

  return (
    <span className={cn("flex items-center justify-end", className)}>
      {entry.note ? (
        <Tooltip>
          <TooltipTrigger asChild>
            <Button type="button" variant="ghost" size="icon" className={cn("text-brand-ink", size)} aria-label={`Note about ${entry.name}`} aria-haspopup="dialog"
              onClick={(event) => onAction("note", entry, event.currentTarget)}>
              <StickyNote aria-hidden />
            </Button>
          </TooltipTrigger>
          <TooltipContent className="max-w-xs">
            <span className="line-clamp-4 whitespace-pre-wrap break-words">{entry.note}</span>
          </TooltipContent>
        </Tooltip>
      ) : null}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button ref={trigger} type="button" variant="ghost" size="icon" className={size} data-menu-for={entry.id} aria-label={`Actions for ${entry.name}`}>
            <MoreHorizontal aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          className="min-w-[14rem]"
          onCloseAutoFocus={(event) => {
            const action = chosen.current;
            chosen.current = null;
            if (!action || !trigger.current) return;
            event.preventDefault();
            onAction(action, entry, trigger.current);
          }}
        >
          <DropdownMenuItem className={item} onSelect={() => { chosen.current = "package"; }}>Edit package</DropdownMenuItem>
          {entry.note ? null : <DropdownMenuItem className={item} onSelect={() => { chosen.current = "note"; }}>Add a private note</DropdownMenuItem>}
          {message ? (
            <DropdownMenuItem asChild className={item}>
              <a href={message} target="_blank" rel="noopener noreferrer">Message on WhatsApp</a>
            </DropdownMenuItem>
          ) : null}
          <DropdownMenuSeparator />
          <DropdownMenuItem className={cn(item, "text-danger focus:text-danger")} onSelect={() => { chosen.current = "unassign"; }}>Unassign</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </span>
  );
}
