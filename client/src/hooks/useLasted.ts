import { useEffect, useState } from "react";

/** Long enough to type the next digit: "2" on the way to "250" is not an amount yet. */
const LAST_MS = 600;

/** The value once it has stayed the same for a moment. The first one counts at once. */
export function useLasted<T>(value: T, ms = LAST_MS): T {
  const [lasted, setLasted] = useState(value);
  useEffect(() => {
    if (Object.is(lasted, value)) return;
    const timer = setTimeout(() => setLasted(value), ms);
    return () => clearTimeout(timer);
  }, [value, lasted, ms]);
  return lasted;
}
