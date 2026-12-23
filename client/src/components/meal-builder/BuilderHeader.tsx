import { useRef, type RefObject } from "react";
import { MoreHorizontal } from "lucide-react";
import { StatusChip } from "@/components/dash/StatusChip";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import type { planStatus } from "@/lib/nutrition/summary";
import type { ClientDiet } from "@/lib/nutrition/types";
import { DietSelect } from "./DietSelect";
import { FailureBar, type Failure } from "./FailureBar";
import { MainAction } from "./MainAction";
import { useAfterMenu } from "./useAfterMenu";
import { useSettled } from "./useSettled";

export interface BuilderHeaderProps {
  /** First name, or null when the client has no name on file. */
  name: string | null;
  goal: string | null;
  mealCount: number;
  diet: ClientDiet;
  onDietChange: (diet: ClientDiet) => void;
  status: ReturnType<typeof planStatus>;
  canPublish: boolean;
  publishing: boolean;
  onPublish: () => void;
  /** Set when the last publish failed: what to tell the coach. */
  failure: Failure | null;
  /** Each of these shows only when its handler is given. */
  onSaveAsTemplate?: () => void;
  onCopyToClients?: () => void;
  /** The ⋯ menu always holds these three, off when they have nothing to do: an open menu must not move under the coach's finger. */
  onDiscard?: () => void;
  /** Opens the ways to start a plan again. */
  onStartOver: () => void;
  onClear?: () => void;
  /** The ⋯ button, which takes the focus back from what its menu opened. */
  menuRef?: RefObject<HTMLButtonElement>;
  /** The title, which takes the focus when a plan has just been started. */
  titleRef?: RefObject<HTMLHeadingElement>;
}

/** The plan's title, status and actions. */
export function BuilderHeader({
  name, goal, mealCount, diet, onDietChange, status, canPublish, publishing, onPublish, failure, onSaveAsTemplate, onCopyToClients, onDiscard,
  onStartOver, onClear, menuRef, titleRef,
}: BuilderHeaderProps) {
  const publishButton = useRef<HTMLButtonElement>(null);   // takes the focus from Retry, which goes away
  const menu = useAfterMenu();
  return (
    <section aria-label="Meal plan" className="flex flex-wrap items-center gap-3.5 rounded-lg bg-card px-5 py-[18px] text-sm shadow-raised">
      <div className="flex min-w-0 grow basis-[320px] flex-col gap-1.5">
        <div className="flex flex-wrap items-baseline gap-x-2.5">
          <h2 ref={titleRef} tabIndex={-1} className="rounded-sm font-display text-[22px] outline-none focus-visible:ring-2 focus-visible:ring-ring font-medium leading-7 text-foreground">Meal plan</h2>
          <span className="line-clamp-2 min-w-0 text-muted-foreground">{goal ? `${goal} · ` : ""}daily · {mealCount} meals</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span role="status"><StatusChip tone={status.tone} label={status.label} className="h-auto min-h-[26px] whitespace-normal py-0.5" /></span>
          <DietSelect value={diet} onChange={onDietChange} />
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2.5">
        {onSaveAsTemplate ? <Button variant="secondary" onClick={onSaveAsTemplate}>Save as template</Button> : null}
        {onCopyToClients ? <Button variant="secondary" onClick={onCopyToClients}>Copy to clients</Button> : null}
        <div className="flex items-center gap-2.5">
          <MainAction ref={publishButton} label={`Publish to ${name ?? "client"}`} busyLabel="Publishing…" busy={publishing} disabled={!canPublish} onClick={onPublish} />
          <DropdownMenu modal={false}>
            <DropdownMenuTrigger asChild>
              <Button ref={menuRef} variant="secondary" size="icon" aria-label="More plan options"><MoreHorizontal aria-hidden /></Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" updatePositionStrategy="always" onCloseAutoFocus={menu.onCloseAutoFocus}>
              <PlanMenuItems moves={`${publishing} ${status.label}`} onDiscard={onDiscard} onStartOver={() => menu.later(onStartOver)} onClear={onClear} />
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
      {failure ? <FailureBar failure={failure} busy={publishing} onRetry={() => { publishButton.current?.focus(); onPublish(); }} /> : null}
    </section>
  );
}

/** `moves`: on a narrow phone the status can take another line when a publish starts or ends, and the open menu moves with it. */
function PlanMenuItems({ moves, onDiscard, onStartOver, onClear }: { moves: string } & Pick<BuilderHeaderProps, "onDiscard" | "onStartOver" | "onClear">) {
  const settled = useSettled(true, moves, true);
  const onceSettled = (run?: () => void) => (event: Event) => { if (settled) run?.(); else event.preventDefault(); };
  return (
    <>
      <DropdownMenuItem disabled={!onDiscard} onSelect={onceSettled(onDiscard)}>Discard unpublished changes</DropdownMenuItem>
      <DropdownMenuItem onSelect={onStartOver}>Start over from a template</DropdownMenuItem>
      <DropdownMenuItem disabled={!onClear} onSelect={onceSettled(onClear)}>Clear plan</DropdownMenuItem>
    </>
  );
}
