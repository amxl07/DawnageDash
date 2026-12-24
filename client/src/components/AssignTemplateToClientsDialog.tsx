import { useState } from "react";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter,
  DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/contexts/AuthContext";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { activePlanLine } from "@/lib/workout-templates";

interface AssignTemplateToClientsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: (clientIds: string[]) => Promise<void>;
  templateLabel: string;
  /** The days on screen are what is assigned, saved or not. */
  unsaved: boolean;
  returnFocus: () => void;
}

export function AssignTemplateToClientsDialog({
  open, onOpenChange, onConfirm, templateLabel, unsaved, returnFocus,
}: AssignTemplateToClientsDialogProps) {
  const { user, viewedCoachId } = useAuth();
  const effectiveCoachId = viewedCoachId || user?.id;
  const [selectedClients, setSelectedClients] = useState<Set<string>>(new Set());
  const [searchQuery, setSearchQuery] = useState("");
  const [isAssigning, setIsAssigning] = useState(false);

  const { data: clients, isError, isFetching, fetchStatus, refetch } = useQuery({
    queryKey: ['coachClients', effectiveCoachId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('users')
        .select('id, full_name, email, active_workout_plan, active_meal_plan')
        .eq('coach_id', effectiveCoachId!)
        .eq('role', 'client')
        .order('full_name', { ascending: true });
      if (error) throw error;
      return data || [];
    },
    enabled: open && !!effectiveCoachId,
  });

  const filteredClients = (clients || []).filter(c => {
    if (!searchQuery) return true;
    const query = searchQuery.toLowerCase();
    return c.full_name?.toLowerCase().includes(query) || c.email?.toLowerCase().includes(query);
  });

  const toggleClient = (clientId: string) => {
    setSelectedClients(prev => {
      const next = new Set(prev);
      if (next.has(clientId)) next.delete(clientId);
      else next.add(clientId);
      return next;
    });
  };

  const toggleAll = () => {
    if (selectedClients.size === filteredClients.length) {
      setSelectedClients(new Set());
    } else {
      setSelectedClients(new Set(filteredClients.map(c => c.id)));
    }
  };

  const handleConfirm = async () => {
    if (selectedClients.size === 0) return;
    setIsAssigning(true);
    try {
      await onConfirm(Array.from(selectedClients));
      setSelectedClients(new Set());
      setSearchQuery("");
      onOpenChange(false);
    } finally {
      setIsAssigning(false);
    }
  };

  const handleOpenChange = (newOpen: boolean) => {
    if (!newOpen) {
      setSelectedClients(new Set());
      setSearchQuery("");
    }
    onOpenChange(newOpen);
  };

  const chosen = selectedClients.size;

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-md" onCloseAutoFocus={(e) => { e.preventDefault(); returnFocus(); }}>
        <DialogHeader>
          <DialogTitle>Assign to clients</DialogTitle>
          <DialogDescription className="[overflow-wrap:anywhere]">
            “{templateLabel}” replaces the workout plan of each client you choose.{unsaved ? " It includes your unsaved changes." : ""}
          </DialogDescription>
        </DialogHeader>

        <div className="min-w-0 space-y-3">
          <Input
            aria-label="Search clients"
            placeholder="Search clients"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />

          {!clients ? (
            isError && !isFetching ? (
              <div role="alert" className="flex flex-wrap items-center gap-3 py-2 text-sm text-danger">
                Couldn't load your clients.
                <Button size="sm" variant="outline" className="max-sm:min-h-11" onClick={() => void refetch()}>Retry</Button>
              </div>
            ) : (
              <div role="status" aria-label="Loading clients" className="space-y-2">
                {fetchStatus === "paused" ? <p className="text-sm text-muted-foreground">Waiting for a connection.</p> : null}
                {[0, 1, 2].map((i) => <Skeleton key={i} className="h-14 rounded-lg" />)}
              </div>
            )
          ) : filteredClients.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              {searchQuery ? "No clients match your search" : "No clients assigned to you"}
            </p>
          ) : (
            <>
              <div className="flex items-center justify-between gap-3">
                <Button type="button" variant="ghost" size="sm" className="-ml-3 max-sm:min-h-11" onClick={toggleAll}>
                  {chosen === filteredClients.length ? "Deselect all" : "Select all"}
                </Button>
                <span role="status" className="text-xs tabular-nums text-muted-foreground">{chosen} selected</span>
              </div>

              <ul aria-label="Clients" className="max-h-[300px] space-y-1 overflow-y-auto p-0.5">
                {filteredClients.map((client) => (
                  <li key={client.id}>
                    <label className="flex min-h-14 cursor-pointer items-center gap-3 rounded-lg bg-sunken px-3 py-2 shadow-sunken">
                      <Checkbox
                        className="h-5 w-5"
                        aria-label={client.full_name || "Unknown"}
                        checked={selectedClients.has(client.id)}
                        onCheckedChange={() => toggleClient(client.id)}
                      />
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-semibold text-foreground">{client.full_name || "Unknown"}</span>
                        <span className="block truncate text-xs text-muted-foreground">{activePlanLine(client.active_workout_plan)}</span>
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>

        <DialogFooter className="gap-2 sm:space-x-0">
          <Button variant="secondary" onClick={() => handleOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={handleConfirm} disabled={chosen === 0 || isAssigning}>
            {isAssigning ? "Assigning…" : chosen === 0 ? "Assign to clients" : `Assign to ${chosen} ${chosen === 1 ? "client" : "clients"}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
