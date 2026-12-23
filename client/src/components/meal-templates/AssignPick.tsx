import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/contexts/AuthContext";
import { parsePointer } from "@/lib/nutrition/plan-io";
import { pairLabel } from "@/lib/nutrition/template-library";
import { supabase } from "@/lib/supabase";

interface Client { id: string; name: string; email: string; target: string }

/** The coach's clients, by name. The same ones as before: an admin sees those of the coach they are viewing. */
function useClientsToAssign() {
  const { user, viewedCoachId } = useAuth();
  const coachId = viewedCoachId ?? user?.id;
  return useQuery({
    queryKey: ["clients-to-assign", coachId],
    enabled: !!coachId,
    staleTime: 0,
    gcTime: 0,   // it shows each client's targets, which a run may just have changed
    queryFn: async (): Promise<Client[]> => {
      const { data, error } = await supabase.from("users").select("id, full_name, email, active_meal_plan").eq("coach_id", coachId!).eq("role", "client").order("full_name");
      if (error) throw error;
      return (data ?? []).map((c) => {
        const pointer = parsePointer(c.active_meal_plan);
        return { id: c.id, name: c.full_name || c.email || "Client", email: c.email ?? "", target: pointer ? pairLabel(pointer.calories, pointer.dietType) : "No targets yet" };
      });
    },
  });
}

export interface AssignPickProps {
  chosen: Set<string>;
  onChange: (chosen: Set<string>) => void;
  excludeClientId?: string;
  onCancel: () => void;
  onNext: () => void;
}

/** Step one: which clients. */
export function AssignPick({ chosen, onChange, excludeClientId, onCancel, onNext }: AssignPickProps) {
  const { data, isError, isFetching, refetch } = useClientsToAssign();
  const [find, setFind] = useState("");
  const clients = useMemo(() => (data ?? []).filter((c) => c.id !== excludeClientId), [data, excludeClientId]);
  const words = find.trim().toLowerCase();
  const shown = clients.filter((c) => `${c.name} ${c.email}`.toLowerCase().includes(words));
  const allShown = shown.length > 0 && shown.every((c) => chosen.has(c.id));
  // Someone chosen earlier may have left the list since. Out of sight they couldn't be unticked, and would hold up everyone else.
  useEffect(() => {
    if (!data || isFetching) return;
    const left = Array.from(chosen).filter((id) => clients.some((c) => c.id === id));
    if (left.length < chosen.size) onChange(new Set(left));
  }, [data, isFetching]);
  const some = clients.filter((c) => chosen.has(c.id)).length;

  const set = (ids: string[], on: boolean) => {
    const next = new Set(chosen);
    for (const id of ids) if (on) next.add(id); else next.delete(id);
    onChange(next);
  };

  return (
    <>
      {isError ? (
        <p role="alert" className="flex flex-wrap items-center gap-3 text-danger">
          Couldn't load your clients.
          <Button size="sm" variant="outline" disabled={isFetching} onClick={() => void refetch()}>Retry</Button>
        </p>
      ) : !data ? (
        <div role="status" aria-label="Loading clients" className="flex flex-col gap-2">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-12 rounded-md bg-secondary" />)}</div>
      ) : clients.length === 0 ? <p className="rounded-md bg-secondary px-4 py-3 text-muted-foreground">There are no clients to give it to.</p> : (
        <>
          <div className="flex flex-col gap-2">
            <Input autoFocus aria-label="Find a client" placeholder="Find a client" value={find} onChange={(e) => setFind(e.target.value)} autoComplete="off" />
            <div className="flex min-h-9 flex-wrap items-center justify-between gap-2 px-1">
              <label className="flex cursor-pointer items-center gap-3 py-1 font-medium">
                <Checkbox checked={allShown} disabled={shown.length === 0} onCheckedChange={() => set(shown.map((c) => c.id), !allShown)} />
                {words ? `All ${shown.length} that match` : `All ${shown.length} clients`}
              </label>
              <span role="status" className="text-muted-foreground">{some} chosen</span>
            </div>
          </div>
          {shown.length === 0 ? <p className="px-1 text-muted-foreground">No clients match “{find.trim()}”.</p> : (
            <ul aria-label="Clients" className="-mx-2 flex min-h-0 flex-col overflow-y-auto px-2">
              {shown.map((c) => (
                <li key={c.id}>
                  <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-md px-1 py-1.5 hover:bg-secondary">
                    <Checkbox checked={chosen.has(c.id)} onCheckedChange={(on) => set([c.id], on === true)} />
                    <span className="flex min-w-0 grow flex-wrap items-baseline justify-between gap-x-3">
                      <span className="break-words font-semibold text-foreground">{c.name}</span>
                      <span className="text-xs text-muted-foreground">{c.target}</span>
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      <DialogFooter className="gap-2 sm:space-x-0">
        <Button variant="secondary" onClick={onCancel}>Cancel</Button>
        <Button disabled={some === 0} onClick={onNext}>{some === 0 ? "Choose clients" : `Check ${some} ${some === 1 ? "client" : "clients"}`}</Button>
      </DialogFooter>
    </>
  );
}
