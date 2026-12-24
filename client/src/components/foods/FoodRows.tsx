/** The foods as a table from 768px up and as cards below, with each row's actions. */
import { Fragment, memo, useRef, useState, type ReactNode } from "react";
import { MoreHorizontal } from "lucide-react";
import { CELL, HEAD, TABLE_BOX } from "@/components/admin/table";
import { StatusChip, type StatusTone } from "@/components/dash/StatusChip";
import { CARD } from "@/components/overview/OverviewCard";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { actionsFor, baseWords, dietWord, flagWords, foodStatus, sourceWords, unitWords, verifyBlock, type CheckedList, type FoodStatus, type Viewer } from "@/lib/nutrition/food-page";
import { formatAmount, formatKcal } from "@/lib/nutrition/summary";
import type { Food, FoodNumber } from "@/lib/nutrition/types";
import { cn } from "@/lib/utils";

export type FoodAction = "edit" | "verify" | "hide" | "show" | "delete";

export interface FoodRowsProps {
  foods: Food[];
  list: CheckedList;
  viewer: Viewer;
  wide: boolean;
  /** Nothing can be changed: the list isn't up to date, or a change is on its way. */
  held: boolean;
  /** `opener` is where the focus goes back to afterwards. */
  onAction: (action: FoodAction, food: Food, opener: HTMLElement) => void;
}

const CHIPS: Record<FoodStatus, [StatusTone, string]> = {
  hidden: ["neutral", "Hidden"], missing: ["danger", "Numbers missing"], fails: ["warning", "Fails check"],
  verified: ["success", "Verified"], unverified: ["neutral", "Unverified"],
};

function Status({ food }: { food: Food }) {
  const [tone, label] = CHIPS[foodStatus(food)];
  const why = flagWords(food).join(" ");
  return (
    <span title={why || undefined}>
      <StatusChip tone={tone} label={label} />
      {why ? <span className="sr-only">{why}</span> : null}
    </span>
  );
}

/** The units, each kept on one line. */
function Units({ food }: { food: Food }) {
  return <>{unitWords(food).split(" · ").map((unit, i) => <Fragment key={i}>{i ? " · " : null}<span className="whitespace-nowrap">{unit}</span></Fragment>)}</>;
}

/** A number of the row, or "–" where it has none: never a 0 that isn't there. */
const value = (food: Food, key: Exclude<FoodNumber, "serving_size">): string =>
  (food.missing?.includes(key) ? "–" : key === "calories" ? formatKcal(food[key]) : formatAmount(food[key]));

function Name({ food, viewer }: { food: Food; viewer: Viewer }) {
  const source = sourceWords(food, viewer);
  return (
    <>
      <span data-food-name className="block font-semibold">{food.name}</span>
      {food.aliases.length ? <span title={food.aliases.join(", ")} className="line-clamp-1 text-xs text-muted-foreground">{food.aliases.join(", ")}</span> : null}
      {source ? <span className="block text-xs text-muted-foreground">{source}</span> : null}
    </>
  );
}

function Actions({ food, list, viewer, held, onAction }: Omit<FoodRowsProps, "foods" | "wide"> & { food: Food }) {
  const can = actionsFor(food, viewer);
  const trigger = useRef<HTMLButtonElement>(null);
  // Acted on once the menu has closed: a dialog opened while it is still there can leave the page unclickable.
  const chosen = useRef<FoodAction | null>(null);
  const [open, setOpen] = useState(false);
  const block = open && can.verify ? verifyBlock(food, list) : null;
  const item = "min-h-11 cursor-pointer flex-col items-start justify-center gap-0.5 px-3";
  const why = "text-xs font-normal text-muted-foreground";
  const choose = (action: FoodAction) => () => { chosen.current = action; };

  // One over the other in a table below 1280px, so it needs no sideways scroll.
  return (
    <span className="flex items-center justify-end gap-1 md:flex-col md:py-0 xl:flex-row">
      {can.edit ? (
        // aria-disabled rather than disabled: the button keeps the focus while the list is read again.
        <Button type="button" size="sm" variant="secondary" className={cn("min-h-11 md:min-h-9", held && "opacity-50")} aria-disabled={held}
          aria-label={`Edit ${food.name}`} onClick={(event) => { if (!held) onAction("edit", food, event.currentTarget); }}>
          Edit
        </Button>
      ) : null}
      {can.remove || can.verify || can.hide || can.show ? (
        <DropdownMenu open={open && !held} onOpenChange={(next) => setOpen(next && !held)}>
          <DropdownMenuTrigger asChild>
            <Button ref={trigger} type="button" variant="ghost" size="icon" className={cn("h-11 w-11 md:h-9 md:w-9", held && "opacity-50")}
              aria-disabled={held} data-menu-for={food.id} aria-label={`More actions for ${food.name}`}>
              <MoreHorizontal aria-hidden />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="end"
            className="w-72 max-w-[calc(100vw-2rem)]"
            onCloseAutoFocus={(event) => {
              const action = chosen.current;
              chosen.current = null;
              if (!action || !trigger.current) return;
              event.preventDefault();
              onAction(action, food, trigger.current);
            }}
          >
            {can.verify ? (
              // Not `disabled`, which would take it out of the keyboard's reach together with its reason.
              <DropdownMenuItem className={cn(item, block && "cursor-default")} aria-disabled={!!block}
                onSelect={(event) => { if (block) event.preventDefault(); else chosen.current = "verify"; }}>
                <span className={block ? "text-muted-foreground" : undefined}>Verify</span>
                {block ? <span className={why}>{block}</span> : null}
              </DropdownMenuItem>
            ) : null}
            {can.hide ? (
              <DropdownMenuItem className={item} onSelect={choose("hide")}>
                Hide<span className={why}>It won't be offered in the builder. Plans that use it keep it.</span>
              </DropdownMenuItem>
            ) : null}
            {can.show ? <DropdownMenuItem className={item} onSelect={choose("show")}>Show again</DropdownMenuItem> : null}
            {can.remove ? (
              <>
                {can.verify || can.hide || can.show ? <DropdownMenuSeparator /> : null}
                <DropdownMenuItem className={cn(item, "text-danger focus:text-danger")} onSelect={choose("delete")}>Delete</DropdownMenuItem>
              </>
            ) : null}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}
    </span>
  );
}

const COLUMNS = ["Name", "Per", "kcal", "Protein", "Carbs", "Fat", "Diet", "Units", "Status"];
const RIGHT = new Set(["kcal", "Protein", "Carbs", "Fat"]);
const NUMBER = cn(CELL, "text-right");

function FoodTable({ foods, ...rest }: FoodRowsProps) {
  return (
    <div className={TABLE_BOX}>
      <table aria-label="Foods" className="w-full border-collapse">
        <thead>
          <tr className="border-b border-border">
            {COLUMNS.map((column) => <th key={column} scope="col" className={cn(HEAD, RIGHT.has(column) && "text-right", column === "kcal" && "normal-case")}>{column}</th>)}
            <th scope="col" className={HEAD}><span className="sr-only">Actions</span></th>
          </tr>
        </thead>
        <tbody>
          {foods.map((food) => (
            <tr key={food.id} className="h-16 border-b border-border last:border-0">
              <th scope="row" className={cn(CELL, "min-w-[150px] max-w-[280px] text-left font-normal [overflow-wrap:anywhere]")}>
                <Name food={food} viewer={rest.viewer} />
              </th>
              <td className={cn(CELL, "whitespace-nowrap")}>{baseWords(food)}</td>
              <td className={NUMBER}>{value(food, "calories")}</td>
              <td className={NUMBER}>{value(food, "protein")}</td>
              <td className={NUMBER}>{value(food, "carbs")}</td>
              <td className={NUMBER}>{value(food, "fats")}</td>
              <td className={cn(CELL, "whitespace-nowrap")}>{dietWord(food)}</td>
              <td className={cn(CELL, "max-w-[220px]")}><Units food={food} /></td>
              <td className={CELL}><Status food={food} /></td>
              <td className={cn(CELL, "text-right")}><Actions food={food} {...rest} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0 [overflow-wrap:anywhere]">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5">{children}</dd>
    </div>
  );
}

function FoodCards({ foods, ...rest }: FoodRowsProps) {
  return (
    <div className="space-y-3">
      {foods.map((food) => (
        <article key={food.id} aria-label={food.name} className={cn(CARD, "space-y-3")}>
          <div className="flex items-start justify-between gap-3">
            <h2 className="min-w-0 text-sm [overflow-wrap:anywhere]"><Name food={food} viewer={rest.viewer} /></h2>
            <Actions food={food} {...rest} />
          </div>
          <div><Status food={food} /></div>
          <dl className="grid grid-cols-4 gap-3 text-sm tabular-nums">
            <Fact label="kcal">{value(food, "calories")}</Fact>
            <Fact label="Protein">{value(food, "protein")}</Fact>
            <Fact label="Carbs">{value(food, "carbs")}</Fact>
            <Fact label="Fat">{value(food, "fats")}</Fact>
          </dl>
          <dl className="grid grid-cols-4 gap-3 text-sm">
            <Fact label="Per">{baseWords(food).replace(/^per /, "")}</Fact>
            <Fact label="Diet">{dietWord(food)}</Fact>
            <div className="col-span-2 min-w-0"><Fact label="Units"><Units food={food} /></Fact></div>
          </dl>
        </article>
      ))}
    </div>
  );
}

/** Drawn again only when what it shows changes, so typing in the search stays quick. */
export const FoodRows = memo(function FoodRows(props: FoodRowsProps) {
  return props.wide ? <FoodTable {...props} /> : <FoodCards {...props} />;
});
