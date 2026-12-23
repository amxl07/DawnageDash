import type { QueryClient } from "@tanstack/react-query";
import { firstName } from "./client-facts";
import { answered } from "./refusal";

/** What a mark that failed says. The title names the client: the coach may have opened another one meanwhile. */
export function markFailureWords(error: unknown, fullName: string | null): { title: string; description: string } {
  const name = firstName(fullName);
  const refused = answered(error) && (error as { code?: string }).code === "42501";
  return {
    title: name ? `${name}'s weekly check-in` : "Weekly check-in",
    description: refused
      ? `Only ${name ? `${name}'s` : "their"} coach or an admin can mark this reviewed.`
      : "Couldn't mark it reviewed. Check your connection and try again.",
  };
}

/**
 * Puts check-ins that were just marked into the reviews that are already read, so no view steps back while it reads them again.
 * A list that isn't read is left alone: after a sign-out there is nothing, and part of a list would pass for all of it.
 */
export function keepMarked(queryClient: QueryClient, clientId: string, ids: string[]) {
  queryClient.setQueryData<{ weekly_check_in_id: string }[]>(["client-weekly-reviews", clientId], (old) => old && [...old, ...ids.map((id) => ({ weekly_check_in_id: id }))]);
  queryClient.setQueriesData<unknown>({ queryKey: ["coach-client-reviews"] }, (old: unknown) =>
    Array.isArray(old) ? [...old, ...ids.map((id) => ({ weekly_check_in_id: id, client_id: clientId }))] : old);
}
