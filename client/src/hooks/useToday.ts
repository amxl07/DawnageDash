import { useEffect, useState } from "react";

/** `today` while it is still the same day where the browser is, so what was built from it stays; else `now`. */
export const keepSameDay = (today: Date, now: Date): Date => (today.toDateString() === now.toDateString() ? today : now);

/** Now, as a date that is replaced only when the day changes: checked every minute and when the tab is shown again. */
export function useToday(): Date {
  const [today, setToday] = useState(() => new Date());
  useEffect(() => {
    const check = () => setToday((current) => keepSameDay(current, new Date()));
    const timer = window.setInterval(check, 60_000);
    document.addEventListener("visibilitychange", check);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, []);
  return today;
}
