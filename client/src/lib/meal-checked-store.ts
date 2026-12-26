// What a coach has said "publish anyway" to, for each client, in this browser. Relative imports only so `tsx --test` can run it.
import { doubtId, type Doubt } from './nutrition/plan-checks';

const keyOf = (clientId: string, coachId: string) => `dawnage-meal-checked:${clientId}:${coachId}`;

/** Unreadable or not there: nothing was confirmed, so everything is asked. */
export function confirmedDoubts(clientId: string, coachId: string): Set<string> {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(keyOf(clientId, coachId)) ?? '[]');
    return new Set(Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
  } catch { return new Set(); }
}

/** Remembers the doubts of the plan that goes out. Those of an earlier plan are forgotten, so the same mistake is asked about again when it comes back. */
export function confirmDoubts(clientId: string, coachId: string, doubts: Doubt[]): void {
  const asked = doubts.filter((d) => d.ask).map(doubtId);
  try {
    if (asked.length === 0) localStorage.removeItem(keyOf(clientId, coachId));
    else localStorage.setItem(keyOf(clientId, coachId), JSON.stringify(asked));
  } catch { /* then it is asked again */ }
}
