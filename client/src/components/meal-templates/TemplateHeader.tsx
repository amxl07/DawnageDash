import { useRef, type RefObject } from "react";
import { MoreHorizontal } from "lucide-react";
import { StatusChip, type StatusTone } from "@/components/dash/StatusChip";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { DietSelect } from "@/components/meal-builder/DietSelect";
import { FailureBar, type Failure } from "@/components/meal-builder/FailureBar";
import { MainAction } from "@/components/meal-builder/MainAction";
import { useAfterMenu } from "@/components/meal-builder/useAfterMenu";
import type { ClientDiet } from "@/lib/nutrition/types";
import { TemplateName } from "./TemplateName";

export interface TemplateMenuItem { label: string; onSelect: () => void; disabled?: boolean; /** It opens a dialog, so the menu has to be gone first. */ opens?: boolean }

export interface TemplateHeaderProps {
  name: string;
  /** Used when the name is left empty. */
  defaultName: string;
  onName: (name: string) => void;
  shared: boolean;
  status: { tone: StatusTone; label: string };
  diet: ClientDiet;
  onDiet: (diet: ClientDiet) => void;
  /** Who sees it in the app, for a shared one. */
  note: string | null;
  /** Something that will stop it from being saved like this. */
  warning: string | null;
  saving: boolean;
  canSave: boolean;
  onSave: () => void;
  failure: Failure | null;
  onRetry: () => void;
  onAssign: () => void;
  menu: TemplateMenuItem[];
  menuRef: RefObject<HTMLButtonElement>;
  nameRef: RefObject<HTMLTextAreaElement>;
  assignRef: RefObject<HTMLButtonElement>;
}

/** A template's name, status and actions. The counterpart of the client plan's BuilderHeader. */
export function TemplateHeader({ name, defaultName, onName, shared, status, diet, onDiet, note, warning, saving, canSave, onSave, failure, onRetry, onAssign, menu, menuRef, nameRef, assignRef }: TemplateHeaderProps) {
  const saveButton = useRef<HTMLButtonElement>(null);   // takes the focus from Retry, which goes away
  const afterMenu = useAfterMenu();
  return (
    <section aria-label="Meal template" className="flex flex-wrap items-center gap-3.5 rounded-lg bg-card px-5 py-[18px] text-sm shadow-raised">
      <div className="flex min-w-0 grow basis-[320px] flex-col items-start gap-1.5">
        <TemplateName ref={nameRef} value={name} placeholder={defaultName} onChange={onName} />
        <div className="flex flex-wrap items-center gap-2">
          <span role="status"><StatusChip tone={status.tone} label={status.label} className="h-auto min-h-[26px] whitespace-normal py-0.5" /></span>
          <StatusChip tone={shared ? "neutral" : "brand"} label={shared ? "Shared" : "Yours"} dot={false} className="h-[26px]" />
          <DietSelect value={diet} onChange={onDiet} />
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2.5">
        <Button ref={assignRef} variant="secondary" onClick={onAssign}>Assign to clients</Button>
        <div className="flex items-center gap-2.5">
          <MainAction ref={saveButton} label="Save template" busyLabel="Saving…" busy={saving} disabled={!canSave} onClick={onSave} />
          <DropdownMenu modal={false}>
            <DropdownMenuTrigger asChild>
              <Button ref={menuRef} variant="secondary" size="icon" aria-label="More template options"><MoreHorizontal aria-hidden /></Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" onCloseAutoFocus={afterMenu.onCloseAutoFocus}>
              {menu.map((m) => (
                <DropdownMenuItem key={m.label} disabled={m.disabled} onSelect={() => (m.opens ? afterMenu.later(m.onSelect) : m.onSelect())}>{m.label}</DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
      {warning ? <p role="status" className="basis-full rounded-md bg-warning-soft px-4 py-2 font-medium text-warning">{warning}</p>
        : note ? <p className="basis-full text-xs text-muted-foreground">{note}</p> : null}
      {failure ? <FailureBar failure={failure} busy={saving} onRetry={() => { saveButton.current?.focus(); onRetry(); }} /> : null}
    </section>
  );
}
