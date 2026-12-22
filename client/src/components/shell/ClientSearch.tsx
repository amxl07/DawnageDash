import { useEffect, useState } from "react";
import { Search } from "lucide-react";
import { Link, useLocation } from "wouter";
import { useAuth } from "@/contexts/AuthContext";
import { CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { leavePage } from "@/hooks/useLeaveGuard";
import { useShellClients } from "./useShellData";

const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);

export function ClientSearch() {
  const [open, setOpen] = useState(false);
  const [, setLocation] = useLocation();
  const { clients, isLoading, isAdminAll } = useShellClients();
  const { setViewedCoachId } = useAuth();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <>
      <button
        type="button"
        data-testid="button-client-search"
        aria-label="Search clients"
        onClick={() => setOpen(true)}
        className="flex h-11 items-center gap-3 rounded-full bg-sunken px-4 text-sm text-muted-foreground shadow-sunken outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-w-[14rem]"
      >
        <Search className="h-4 w-4 shrink-0" aria-hidden />
        <span className="hidden flex-1 text-left sm:block">Search clients</span>
        <kbd className="hidden rounded-md bg-card px-1.5 py-0.5 font-sans text-xs font-medium sm:block">{isMac ? "⌘K" : "Ctrl K"}</kbd>
      </button>
      <CommandDialog open={open} onOpenChange={setOpen}>
        <DialogTitle className="sr-only">Search clients</DialogTitle>
        <DialogDescription className="sr-only">Find a client by name or email and open their page.</DialogDescription>
        <CommandInput placeholder="Search clients by name or email" />
        <CommandList>
          {isLoading ? (
            <div className="py-6 text-center text-sm text-muted-foreground" role="status">Loading clients…</div>
          ) : clients.length === 0 ? (
            <div className="py-6 text-center text-sm text-muted-foreground">
              No clients yet.{" "}
              {!isAdminAll ? (
                <Link href="/coach/claim" onClick={() => setOpen(false)} className="font-medium text-primary underline underline-offset-2">Claim clients</Link>
              ) : null}
            </div>
          ) : (
            <CommandEmpty>No clients match that search.</CommandEmpty>
          )}
          <CommandGroup heading="Clients">
            {clients.map((c) => (
              <CommandItem
                key={c.id}
                value={`${c.full_name ?? ""} ${c.email ?? ""} ${c.id}`}
                onSelect={() => {
                  setOpen(false);
                  leavePage(() => {
                    // Same as the admin Clients page: open the client in their coach's context.
                    if (isAdminAll && c.coach_id) setViewedCoachId(c.coach_id);
                    setLocation(`/clients/${c.id}/overview`);
                  });
                }}
              >
                <span className="flex min-w-0 flex-col">
                  <span className="truncate font-medium">{c.full_name || c.email}</span>
                  {c.full_name && c.email ? <span className="truncate text-xs text-muted-foreground">{c.email}</span> : null}
                </span>
              </CommandItem>
            ))}
          </CommandGroup>
        </CommandList>
      </CommandDialog>
    </>
  );
}
