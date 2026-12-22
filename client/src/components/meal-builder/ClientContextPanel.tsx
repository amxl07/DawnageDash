import type { ReactNode } from "react";
import type { ClientMealProfile } from "@/hooks/useClientMealPlan";
import { formatAmount, signedAmount } from "@/lib/nutrition/summary";
import type { ClientDiet } from "@/lib/nutrition/types";

export interface ClientContextPanelProps {
  /** First name, or null when the client has no name on file. */
  name: string | null;
  profile: ClientMealProfile;
  diet: ClientDiet;
  /** Weight change over the last 30 days, null when there are too few check-ins. */
  weightChange: number | null;
}

function Fact({ label, strong, children }: { label: string; strong?: boolean; children: ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className={`mt-0.5 whitespace-pre-line break-words text-foreground ${strong ? "font-semibold" : ""}`}>{children}</dd>
    </div>
  );
}
const Missing = ({ children }: { children: string }) => <span className="font-normal text-muted-foreground">{children}</span>;

/** What the coach needs to know about the client while building their plan. */
export function ClientContextPanel({ name, profile, diet, weightChange }: ClientContextPanelProps) {
  const who = name ?? "your client";
  const weight = profile.weightKg === null ? "no weight yet" : `${formatAmount(profile.weightKg)} kg${
    weightChange === null ? "" : weightChange === 0 ? ", no change in 30 days" : `, ${signedAmount(weightChange)} kg in 30 days`}`;
  return (
    <section aria-labelledby="context-title" className="flex flex-col gap-3.5 rounded-lg bg-card p-[22px] text-sm shadow-raised">
      <h2 id="context-title" className="font-display text-lg font-medium leading-6 text-foreground">About {who}</h2>
      <dl className="flex flex-col gap-3">
        <Fact label="Goal · weight" strong>{profile.goal ?? "No goal yet"} · {weight}</Fact>
        <Fact label="Diet · allergies" strong>
          {diet} · {profile.allergiesUnknown ? <span className="text-danger">Couldn't read allergies</span> : null}
          {profile.allergiesUnknown && profile.allergies ? ". From the profile: " : null}
          {profile.allergies ?? (profile.allergiesUnknown ? null : "none listed")}
        </Fact>
        <Fact label={`What ${who} usually eats`}>{profile.usualMeals ?? <Missing>Not answered yet</Missing>}</Fact>
        <Fact label="What makes eating to plan hard">{profile.eatingChallenges ?? <Missing>Not answered yet</Missing>}</Fact>
        {profile.digestion ? <Fact label="Digestion">{profile.digestion}</Fact> : null}
        <Fact label="Nutrition score, last 7 days" strong>
          {profile.nutritionAvg7d === null ? <Missing>No scores yet</Missing> : `${profile.nutritionAvg7d.toFixed(1)} / 10`}
        </Fact>
      </dl>
      <p className="text-xs text-muted-foreground">From {name ? `${name}'s` : "the client's"} assessment and daily check-ins.</p>
    </section>
  );
}
