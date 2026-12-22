import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DIET_LABELS } from "@/lib/nutrition/summary";
import type { ClientDiet } from "@/lib/nutrition/types";

const DIETS = Object.keys(DIET_LABELS) as ClientDiet[];

/** The diet type of the plan on screen, as a chip that opens. */
export function DietSelect({ value, onChange }: { value: ClientDiet; onChange: (diet: ClientDiet) => void }) {
  return (
    <Select value={value} onValueChange={(v) => onChange(v as ClientDiet)}>
      <SelectTrigger aria-label="Diet type" className="h-[26px] w-auto gap-1.5 rounded-full border-0 bg-secondary px-2.5 py-0 text-xs font-medium shadow-none">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>{DIETS.map((d) => <SelectItem key={d} value={d}>{DIET_LABELS[d]}</SelectItem>)}</SelectContent>
    </Select>
  );
}
