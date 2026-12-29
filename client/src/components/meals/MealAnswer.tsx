import { useEffect, useRef, useState } from "react";
import { Heart } from "lucide-react";
import type { MealLog } from "@shared/meal-log";
import type { MealWeek } from "@/components/meals/MealDay";
import { ReplyBox } from "@/components/running/ReplyBox";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import type { useAnswerMeal } from "@/hooks/useMealLogs";
import { mealName } from "@/lib/meals";
import { noteDraft } from "@/lib/note-drafts";
import { cn } from "@/lib/utils";

const MOST = 1000;   // as the database takes them (migration 24)

/** The like as the coach sees it: it changes at once. Pressed again before it was saved, it ends as they left it. */
function useLike(logId: string, saved: boolean, like: ReturnType<typeof useAnswerMeal>["like"]) {
  const wanted = useRef(saved);
  const busy = useRef(false);
  const [shown, setShown] = useState<boolean | null>(null);
  const [failed, setFailed] = useState(false);
  const liked = shown ?? saved;
  // What was pressed is shown until the saved row is here: the button would flick back for a moment otherwise.
  useEffect(() => { if (!busy.current) setShown(null); }, [saved]);
  const press = async () => {
    wanted.current = !liked;
    setShown(!liked);
    setFailed(false);
    if (busy.current) return;
    busy.current = true;
    try {
      for (let now = saved; now !== wanted.current;) {
        const next = wanted.current;
        await like(logId, next);
        now = next;
      }
    } catch {
      setFailed(true);
      setShown(null);
    } finally {
      busy.current = false;
    }
  };
  return { liked, failed, press };
}

/** The coach's like and reply under a meal. An admin only reads them. */
export function MealAnswer({ log, week }: { log: MealLog; week: MealWeek }) {
  const { user } = useAuth();
  const { name, mayReply, answer } = week;
  const given = week.replies.get(log.id);
  const words = given?.body ? { body: given.body, coach_id: given.coach_id } : undefined;
  const { liked, failed, press } = useLike(log.id, !!given?.liked, answer.like);
  const [replying, setReplying] = useState(() => !!noteDraft(user?.id, log.id));
  const closed = useRef(false);
  const which = name ? `${name}'s ${mealName(log.meal_type).toLowerCase()}` : `this ${mealName(log.meal_type).toLowerCase()}`;

  if (!mayReply && !given) return null;
  return (
    <div className="space-y-2">
      {mayReply ? (
        <div className="flex flex-wrap gap-2">
          {/* Never disabled: that would drop the keyboard's place while it is saved. */}
          <Button type="button" size="sm" variant="outline" aria-pressed={liked} aria-label={`Like ${which}`} className="min-h-11 sm:min-h-9" onClick={() => void press()}>
            <Heart aria-hidden className={cn("h-4 w-4", liked && "fill-current text-brand")} />Like
          </Button>
          {words || replying ? null : (
            <Button type="button" size="sm" variant="outline" aria-label={`Reply to ${which}`} autoFocus={closed.current} className="min-h-11 sm:min-h-9" onClick={() => setReplying(true)}>Reply</Button>
          )}
        </div>
      ) : liked ? <p className="flex items-center gap-1.5 text-xs text-muted-foreground"><Heart aria-hidden className="h-4 w-4 fill-current text-brand" />Liked by the coach</p> : null}
      {failed ? <p role="alert" className="text-sm text-danger">Couldn't save your like. Check your connection and try again.</p> : null}
      {words || replying ? (
        <ReplyBox
          logId={log.id} name={name} reply={words} mayReply={mayReply} most={MOST} save={answer.save}
          remove={async (logId) => { setReplying(true); await answer.remove(logId); }}
          onClose={() => { closed.current = true; setReplying(false); }}
        />
      ) : null}
    </div>
  );
}
