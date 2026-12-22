import { useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/contexts/AuthContext";
import { useSaveMealTemplate } from "@/hooks/useTemplates";
import { useToast } from "@/hooks/use-toast";
import { planForOthers } from "@/lib/nutrition/assign";
import { pairLabel } from "@/lib/nutrition/template-library";
import type { MealPlanDraft } from "@/lib/nutrition/types";

/** Saves a client's plan as a template of the coach's own (T12-8). Its name says nothing about the client unless the coach writes it. */
export function SaveAsTemplateDialog({ source, clientName, onClose }: { source: MealPlanDraft; /** First name, only for the text of the dialog. */ clientName: string | null; onClose: () => void }) {
  const { user } = useAuth();
  const { toast } = useToast();
  const mutation = useSaveMealTemplate();
  const [open, setOpen] = useState(true);
  const [name, setName] = useState(pairLabel(source.targets.calories, source.dietType));
  const [failed, setFailed] = useState(false);
  const id = useRef(crypto.randomUUID());   // the same one on Retry, so a save whose answer was lost isn't made twice

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!user || !name.trim() || mutation.isPending) return;
    setFailed(false);
    try {
      const result = await mutation.mutateAsync({ template: { id: id.current, name: name.trim(), plan: planForOthers(source)!, coachId: user.id }, opened: null });
      if (!result.ok) throw new Error(result.why);
      toast({ title: "Saved to your templates", description: `“${result.saved.name}” is in Templates, under Meals.` });
      setOpen(false);
    } catch { setFailed(true); }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent onCloseAutoFocus={(e) => { e.preventDefault(); onClose(); }}>
        <DialogHeader>
          <DialogTitle>Save as template</DialogTitle>
          <DialogDescription>Saves these meals, targets and diet type as a template of your own. {clientName ? `${clientName}'s` : "The client's"} plan doesn't change.</DialogDescription>
        </DialogHeader>
        <form onSubmit={(e) => void save(e)} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="template-name">Template name</Label>
            <Input id="template-name" value={name} maxLength={100} autoComplete="off" onChange={(e) => setName(e.target.value)} onFocus={(e) => e.target.select()} />
          </div>
          {failed ? <p role="alert" className="text-sm font-medium text-danger">Couldn't save the template. Try again.</p> : null}
          <DialogFooter className="gap-2 sm:space-x-0">
            <Button type="button" variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={!name.trim() || mutation.isPending}>{mutation.isPending ? "Saving…" : "Save template"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
