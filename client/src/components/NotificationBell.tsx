import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { formatDistanceToNow } from "date-fns";
import { Bell } from "lucide-react";
import { useLocation } from "wouter";

import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useAuth } from "@/contexts/AuthContext";
import { leavePage } from "@/hooks/useLeaveGuard";
import { supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";

type Notification = { id: string; title: string; body: string; data: { url?: string }; created_at: string; read_at: string | null };

/** Coach/admin inbox: alerts written by database triggers and the daily coach-alerts job. */
export function NotificationBell() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [, setLocation] = useLocation();
  const queryKey = ["notifications", user?.id];

  const { data: items = [] } = useQuery({
    queryKey,
    enabled: !!user?.id,
    queryFn: async (): Promise<Notification[]> => {
      const { data, error } = await supabase
        .from("notifications")
        .select("id, title, body, data, created_at, read_at")
        .order("created_at", { ascending: false })
        .limit(20);
      if (error) throw error;
      return data ?? [];
    },
  });

  /** An alert can be about something that the page "Problems", a coach's certificates or a client's meals don't have yet, if that is what is open. */
  const readAgain = () => ["admin-problems", "coach-certificates", "coach-profiles", "meal-logs", "first-meal"].forEach((key) => void queryClient.invalidateQueries({ queryKey: [key] }));
  useEffect(() => {
    if (!user?.id) return;
    const channel = supabase
      .channel(`notifications-${user.id}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "notifications", filter: `user_id=eq.${user.id}` },
        () => { void queryClient.invalidateQueries({ queryKey: ["notifications", user.id] }); readAgain(); })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [user?.id, queryClient]);

  const unread = items.filter((n) => !n.read_at).length;
  const markAllRead = async () => {
    if (!unread) return;
    await supabase.from("notifications").update({ read_at: new Date().toISOString() }).is("read_at", null);
    queryClient.invalidateQueries({ queryKey });
  };

  return (
    <Popover onOpenChange={(open) => { if (open) void markAllRead(); }}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" className="relative h-11 w-11 rounded-full bg-card shadow-raised hover:bg-card" aria-label={unread ? `${unread} unread alerts` : "Alerts"} data-testid="button-notifications">
          <Bell className="w-5 h-5" />
          {unread > 0 && (
            <span className="absolute right-2.5 top-2.5 h-2.5 w-2.5 rounded-full bg-brand" aria-hidden data-testid="dot-unread" />
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-0">
        <p className="px-4 py-3 text-sm font-medium border-b">Alerts</p>
        {items.length === 0 ? (
          <p className="px-4 py-6 text-sm text-muted-foreground">No alerts yet. Check-ins and package reminders appear here.</p>
        ) : (
          <ul className="max-h-96 overflow-auto divide-y">
            {items.map((n) => (
              <li key={n.id}>
                <button
                  type="button"
                  className={cn("w-full text-left px-4 py-3 hover:bg-secondary", !n.read_at && "bg-brand-soft")}
                  onClick={() => { const url = n.data?.url; if (url) leavePage(() => { setLocation(url); readAgain(); }); }}
                >
                  <p className="text-sm">{n.title}</p>
                  {n.body ? <p className="text-xs text-muted-foreground">{n.body}</p> : null}
                  <p className="text-xs text-muted-foreground mt-1">{formatDistanceToNow(new Date(n.created_at), { addSuffix: true })}</p>
                </button>
              </li>
            ))}
          </ul>
        )}
      </PopoverContent>
    </Popover>
  );
}
