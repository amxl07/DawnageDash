import type { ReactNode } from "react";
import { Apple, Dumbbell, Heart, MessageSquare } from "lucide-react";
import { stepsText } from "@/lib/client-overview";

type Answers = Record<string, string | null | undefined>;
type Pair = [label: string, value: string | null | undefined, long?: boolean];

function Group({ icon, title, pairs }: { icon: ReactNode; title: string; pairs: Pair[] }) {
  const answered = pairs.filter(([, value]) => value);
  if (!answered.length) return null;
  return (
    <section>
      <h3 className="flex items-center gap-2 font-display text-sm font-semibold text-foreground">
        <span aria-hidden className="text-muted-foreground">{icon}</span>
        {title}
      </h3>
      <dl className="mt-2 grid grid-cols-2 gap-x-6 gap-y-3 lg:grid-cols-4">
        {answered.map(([label, value, long]) => (
          <div key={label} className={long ? "col-span-full min-w-0" : "min-w-0"}>
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="mt-0.5 whitespace-pre-wrap text-sm text-foreground [overflow-wrap:anywhere]">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** Every answer of one weekly check-in, grouped as the form asks them. Used by the coach's tab and the client's own page. */
export function WeeklyAnswers({ checkIn: c }: { checkIn: Answers }) {
  return (
    <div className="space-y-5">
      <Group icon={<MessageSquare className="h-4 w-4" />} title="Weekly overview" pairs={[
        ["Overall feeling", c.overall_feeling, true], ["Weekly wins", c.weekly_wins, true],
      ]} />
      <Group icon={<Apple className="h-4 w-4" />} title="Nutrition" pairs={[
        ["Adherence", c.nutrition_adherence], ["Digestion", c.digestion], ["Enjoying meals", c.enjoying_meals], ["Hunger", c.hunger_levels],
        ["Questions", c.nutrition_questions, true],
      ]} />
      <Group icon={<Dumbbell className="h-4 w-4" />} title="Training" pairs={[
        ["Progress", c.training_progress], ["Enjoying", c.enjoying_training], ["Missed sessions", c.missed_sessions], ["Joint pain", c.joint_pain],
        ["Average steps", stepsText(c.step_count)], ["Questions", c.training_questions, true],
      ]} />
      <Group icon={<Heart className="h-4 w-4" />} title="Wellbeing" pairs={[
        ["Recovery issues", c.recovery_issues], ["Water (L)", c.water_intake], ["Stress", c.stress_level ? `${c.stress_level}/10` : null],
        ["Overall experience", c.overall_experience, true],
      ]} />
      <Group icon={<MessageSquare className="h-4 w-4" />} title="Client feedback" pairs={[["Suggestions", c.feedback, true]]} />
    </div>
  );
}
