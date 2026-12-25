import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useToday } from "@/hooks/useToday";
import { CheckInDialog } from "@/components/CheckInDialog";
import { CheckInTrendsChart } from "@/components/CheckInTrendsChart";
import { WeeklyCheckInTable } from "@/components/WeeklyCheckInTable";
import { useClientRow } from "@/components/client/ClientHeader";
import { PageHeader } from "@/components/dash/PageHeader";
import { StatTile } from "@/components/dash/StatTile";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { CardError } from "@/components/overview/OverviewCard";
import { chartRows, checkInTiles, groupWeeks } from "@/lib/check-ins";
import { processCheckInHistory } from "@/lib/checkin-utils";
import { firstName } from "@/lib/client-facts";
import { supabase } from "@/lib/supabase";

export default function CheckIns() {
  const { viewedUserId } = useAuth();
  // Only a coach or admin looking at a client needs their name (the header's own read).
  return viewedUserId ? <ClientsCheckIns clientId={viewedUserId} /> : <CheckInsPage />;
}

function ClientsCheckIns({ clientId }: { clientId: string }) {
  const { data: client } = useClientRow(clientId);
  return <CheckInsPage name={firstName(client?.full_name)} />;
}

/** `name` is given only when someone else looks: a first name, or null while it isn't known. */
function CheckInsPage({ name }: { name?: string | null }) {
  const { user, viewedUserId } = useAuth();
  const targetUserId = viewedUserId || user?.id;
  const today = useToday();
  const coach = !!viewedUserId;

  // Dialog state
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [selectedDate, setSelectedDate] = useState<Date | undefined>(undefined);

  // Fetch check-ins from Supabase
  const { data: checkIns, isError, refetch } = useQuery({
    queryKey: ['dailyCheckIns', targetUserId],
    queryFn: async () => {
      if (!targetUserId) return [];

      const { data, error } = await supabase
        .from('daily_check_ins')
        .select('*')
        .eq('user_id', targetUserId)
        .order('date', { ascending: false });

      if (error) throw error;
      return data;
    },
    enabled: !!targetUserId,
  });

  const handleAddCheckIn = () => {
    setSelectedDate(undefined); // Default to today/empty in dialog logic
    setIsDialogOpen(true);
  };

  const handleEditCheckIn = (date: Date) => {
    setSelectedDate(date);
    setIsDialogOpen(true);
  };

  const handleSuccess = () => {
    refetch();
  };

  const history = processCheckInHistory(checkIns ?? [], today);
  const isEmpty = !checkIns?.length;

  const header = (
    <PageHeader
      as={coach ? "h2" : "h1"}
      title="Check-ins"
      titleTestId="text-checkins-title"
      subtitle={coach ? (name ? `${name}'s daily check-ins` : "Daily check-ins") : "Your daily check-ins"}
      actions={!coach ? ( // Only show Add button if viewing own data
        <Button onClick={handleAddCheckIn}>
          <Plus />
          Log check-in
        </Button>
      ) : undefined}
    />
  );
  const Section = coach ? "h3" : "h2";

  let body;
  if (isError && !checkIns) {
    body = <CardError what={coach && name ? `${name}'s check-ins` : "the check-ins"} onRetry={() => void refetch()} />;
  } else if (!checkIns) {
    // Nothing read yet, on its way or waiting for a connection, is not "none sent".
    body = <Loading />;
  } else if (isEmpty) {
    body = (
      <div className="rounded-lg bg-card p-6 text-center shadow-raised">
        <Section className="font-display text-lg font-medium text-foreground">No check-ins yet</Section>
        <p className="mt-1 text-sm text-muted-foreground">
          {coach ? `${name ?? "This client"} hasn't sent a daily check-in.` : "You haven't recorded any daily check-ins yet. Start tracking your progress today."}
        </p>
        {!coach && <Button className="mt-4" onClick={handleAddCheckIn}>Log first check-in</Button>}
      </div>
    );
  } else {
    const tiles = checkInTiles(checkIns, history.length);
    const last = tiles.recent === 1 ? "last check-in" : `last ${tiles.recent} check-ins`;
    body = (
      <>
        <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          <StatTile label="Nutrition score" value={tiles.nutrition} caption={`Out of 10, ${last}`} />
          <StatTile label="Workout performance" value={tiles.performance} caption={`Out of 10, when rated, ${last}`} />
          <StatTile label="Consistency" value={tiles.consistency} caption={tiles.days} />
          <StatTile label="Weight change" value={tiles.weight.value} caption={tiles.weight.caption} />
        </div>
        <CheckInTrendsChart data={chartRows(history)} heading={Section} />
        <WeeklyCheckInTable weeks={groupWeeks(history, today)} heading={Section} onEdit={!coach ? handleEditCheckIn : undefined} />
      </>
    );
  }

  return (
    <div className="space-y-6">
      {header}
      {body}
      <CheckInDialog
        open={isDialogOpen}
        onOpenChange={setIsDialogOpen}
        selectedDate={selectedDate}
        onSuccess={handleSuccess}
      />
    </div>
  );
}

function Loading() {
  return (
    <div role="status" aria-label="Loading check-ins" className="space-y-6">
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-32 rounded-lg bg-secondary" />)}
      </div>
      <Skeleton className="h-96 rounded-lg bg-secondary" />
      <Skeleton className="h-80 rounded-lg bg-secondary" />
    </div>
  );
}
