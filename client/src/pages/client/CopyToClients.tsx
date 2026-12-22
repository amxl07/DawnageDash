import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Copy } from "lucide-react";
import { CopyPlanToClientDialog } from "@/components/CopyPlanToClientDialog";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { supabase } from "@/lib/supabase";
import { whileGoing } from "@/lib/work-going";

const KINDS = {
  supplements: { column: "supplements_data", empty: null, label: "Copy supplements to another client", done: "Supplements copied" },
  nutrition_notes: { column: "nutrition_note", empty: "", label: "Copy notes to another client", done: "Nutrition notes copied" },
} as const;

/** Copies this client's saved supplements or nutrition notes to other clients. Moved here from Plans.tsx with the same reads and writes. */
export function CopyToClients({ clientId, what }: { clientId: string; what: keyof typeof KINDS }) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const { column, empty, label, done } = KINDS[what];

  const copy = (targets: string[]) => whileGoing(async () => {
    try {
      const { data, error } = await supabase.from("users").select(column).eq("id", clientId).single();
      if (error) throw error;
      const value = (data as Record<string, unknown> | null)?.[column] || empty;
      for (const id of targets) {
        const { error: failed } = await supabase.from("users").update({ [column]: value }).eq("id", id);
        if (failed) throw failed;
      }
      // The other clients' pages would otherwise keep showing what they had.
      await queryClient.invalidateQueries({ queryKey: [what === "supplements" ? "supplements" : "trainingNote"] });
      toast({ title: done, description: `Copied to ${targets.length} client${targets.length === 1 ? "" : "s"}.` });
    } catch (error) {
      toast({ title: "Couldn't copy", description: error instanceof Error ? error.message : "Try again.", variant: "destructive" });
      throw error;   // the dialog stays open
    }
  });

  return (
    <div className="flex justify-end">
      <Button variant="outline" size="sm" onClick={() => setOpen(true)}><Copy aria-hidden />{label}</Button>
      <CopyPlanToClientDialog open={open} onOpenChange={setOpen} onConfirm={copy} planType={what} excludeClientId={clientId} />
    </div>
  );
}
