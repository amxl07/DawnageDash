import { Button } from "@/components/ui/button";

/** Shown while a client has no meal plan. Task 11b replaces it with the full choice (template, copy, blank). */
export function NoPlanCard({ name, onStartBlank }: { name: string | null; onStartBlank: () => void }) {
  return (
    <section aria-labelledby="no-plan-title" className="flex flex-col items-start gap-3 rounded-lg bg-card p-6 text-sm shadow-raised">
      <h2 id="no-plan-title" className="font-display text-lg font-medium leading-6 text-foreground">No meal plan yet</h2>
      <p className="text-muted-foreground">Build one from foods and amounts. {name ?? "Your client"} sees it in the app once you publish it.</p>
      <Button onClick={onStartBlank}>Start blank</Button>
    </section>
  );
}
