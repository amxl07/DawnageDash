import { MoreHorizontal } from "lucide-react";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { MealKey } from "@/lib/nutrition/types";
import { useAfterMenu } from "./useAfterMenu";

export interface MealTarget { key: MealKey; label: string; /** A written meal can't take foods. */ disabled: boolean }

export interface ItemMenuProps {
  foodName: string;
  locked: boolean;
  meals: MealTarget[];
  onReplace: () => void;
  onDuplicate: (to: MealKey) => void;
  onToggleLock: () => void;
  onRemove: () => void;
  className: string;
}

/** The ⋯ menu of a food row. */
export function ItemMenu({ foodName, locked, meals, onReplace, onDuplicate, onToggleLock, onRemove, className }: ItemMenuProps) {
  const menu = useAfterMenu();
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <button type="button" tabIndex={-1} data-row-stop aria-label={`More options for ${foodName}`} className={className}>
          <MoreHorizontal className="h-4 w-4" aria-hidden />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56" onCloseAutoFocus={menu.onCloseAutoFocus}>
        <DropdownMenuItem onSelect={() => menu.later(onReplace)}>Replace food…</DropdownMenuItem>
        <DropdownMenuItem onSelect={onToggleLock}>{locked ? "Unlock quantity" : "Lock quantity"}</DropdownMenuItem>
        <DropdownMenuSeparator />
        {/* One flat list: a side menu would open off the edge of a phone screen. */}
        <DropdownMenuGroup aria-label="Duplicate to another meal">
          <DropdownMenuLabel className="text-xs font-medium text-muted-foreground">Duplicate to another meal</DropdownMenuLabel>
          {meals.map((m) => (
            <DropdownMenuItem key={m.key} disabled={m.disabled} onSelect={() => onDuplicate(m.key)}>
              {m.label}{m.disabled ? " (written meal)" : ""}
            </DropdownMenuItem>
          ))}
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={onRemove} className="text-danger focus:text-danger">Remove</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
