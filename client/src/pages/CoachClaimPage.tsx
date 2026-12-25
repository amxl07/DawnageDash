import { useQueryClient } from "@tanstack/react-query";
import { Link } from "wouter";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/lib/supabase";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { PageHeader } from "@/components/dash/PageHeader";
import { ClientAvatar } from "@/components/coach/ClientAvatar";
import { CARD, CardError } from "@/components/overview/OverviewCard";
import { claimFacts, waitingLine } from "@/lib/claim-list";
import { cn } from "@/lib/utils";
import { ArrowLeft } from "lucide-react";
import { useUnassignedClients } from "@/hooks/useUnassignedClients";
import { useToast } from "@/hooks/use-toast";
import { useState } from "react";
import { PackageSelectDialog, PACKAGE_LABEL, PackageType } from "@/components/PackageSelectDialog";

export default function CoachClaimPage() {
  const { user, viewedCoachId } = useAuth();
  const effectiveCoachId = viewedCoachId || user?.id || null;
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const [isClaimDialogOpen, setIsClaimDialogOpen] = useState(false);
  const [selectedClientId, setSelectedClientId] = useState<string | null>(null);
  const [selectedClientName, setSelectedClientName] = useState("");
  const [isClaiming, setIsClaiming] = useState(false);

  const { data: unassignedClients, isError, refetch } = useUnassignedClients();

  const openClaimDialog = (clientId: string, clientName: string) => {
    setSelectedClientId(clientId);
    setSelectedClientName(clientName || "Client");
    setIsClaimDialogOpen(true);
  };

  const handleClaimConfirmation = async (
    packageType: PackageType,
    duration: number
  ) => {
    if (!selectedClientId || !effectiveCoachId) return;

    setIsClaiming(true);
    const reread = () => {
      queryClient.invalidateQueries({ queryKey: ["unassigned-clients"] });
      queryClient.invalidateQueries({ queryKey: ["coach-clients"] });
      queryClient.invalidateQueries({ queryKey: ["coachClients"] });   // the assign and copy lists
      queryClient.invalidateQueries({ queryKey: ["shell-clients"] });
      queryClient.invalidateQueries({ queryKey: ["admin-all-clients"] });
    };
    try {
      // Only while nobody coaches them. Row security lets a second claim change 0 rows without an error, so the count is asked for.
      const { error, count } = await supabase
        .from("users")
        .update({
          coach_id: effectiveCoachId,
          package_type: packageType,
          package_duration: duration,
          active_workout_plan: JSON.stringify({
            level: "Beginner",
            workoutType: "ASSESSMENT",
            subCategory: "5_DAY_PLAN",
            daysPerWeek: 5,
          }),
        }, { count: "exact" })
        .eq("id", selectedClientId)
        .is("coach_id", null);

      if (error) throw error;

      // The dialog closes and the lists are read again, claimed or not.
      const done = () => {
        setIsClaimDialogOpen(false);
        reread();
      };

      // What is written to the history and said: what was chosen, or what an earlier press saved.
      let saved: { package_type: PackageType | null; package_duration: number | null } = { package_type: packageType, package_duration: duration };
      if (!(count && count > 0)) {
        // Nothing changed: another coach was faster, or an earlier press went through and its answer was lost.
        const { data: now, error: readError } = await supabase
          .from("users")
          .select("coach_id, package_type, package_duration")
          .eq("id", selectedClientId)
          .maybeSingle();
        if (readError) throw readError;
        if (now?.coach_id !== effectiveCoachId) {
          toast({ title: `${selectedClientName} isn’t waiting any more`, description: "Another coach may have claimed them already." });
          done();
          return;
        }
        saved = { package_type: now.package_type, package_duration: now.package_duration };
      }

      // Log assignment in history for retention tracking
      await supabase.from("coach_client_history").insert({
        coach_id: effectiveCoachId,
        client_id: selectedClientId,
        event_type: "assigned",
        ...saved,
      });

      const label = saved.package_type ? PACKAGE_LABEL[saved.package_type] : undefined;
      toast({
        title: "Client claimed",
        description: `${selectedClientName} is on your list now${label ? `, with the ${label.replace("Package", "package")} for ${saved.package_duration} months` : ""}.`,
      });

      // ponytail: welcome email removed; the "send-welcome-email" function was never deployed
      // and, as designed, let any signed-in user mail any address. Rebuild it server-side (Phase 6).
      done();
    } catch (error: any) {
      reread();   // the claim may be in though its answer isn't: they mustn't stay among the waiting
      toast({
        title: "Error",
        description: "Failed to claim client",
        variant: "destructive",
      });
    } finally {
      setIsClaiming(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div>
        <Link href="/coach/clients" className="mb-2 inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-brand-ink underline-offset-2 hover:underline">
          <ArrowLeft className="h-4 w-4" aria-hidden />
          Back to Clients
        </Link>
        {/* No count until the list is here: an unread list is not 0. */}
        <PageHeader title="Claim clients" subtitle={unassignedClients ? waitingLine(unassignedClients.length) : undefined} />
      </div>

      {!unassignedClients ? (
        isError ? (
          <CardError what="the clients waiting for a coach" onRetry={() => void refetch()} />
        ) : (
          <div role="status" aria-label="Loading waiting clients" className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className={cn(CARD, "space-y-4")}>
                <div className="flex items-center gap-3">
                  <Skeleton className="h-10 w-10 shrink-0 rounded-full bg-secondary" />
                  <div className="flex-1 space-y-2">
                    <Skeleton className="h-5 w-1/2 bg-secondary" />
                    <Skeleton className="h-4 w-3/4 bg-secondary" />
                  </div>
                </div>
                <Skeleton className="h-11 w-full rounded-full bg-secondary" />
              </div>
            ))}
          </div>
        )
      ) : unassignedClients.length === 0 ? (
        <Card className="p-6 text-sm">
          <p className="font-display text-lg font-medium text-foreground">No unassigned clients at the moment.</p>
          <p className="mt-1 text-muted-foreground">Check back later for new clients looking for a coach.</p>
        </Card>
      ) : (
        <ul className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {unassignedClients.map((client) => {
            const facts = claimFacts(client);
            const emailId = `claim-email-${client.id}`;
            return (
              <li key={client.id} className={cn(CARD, "flex min-w-0 flex-col gap-3.5 [overflow-wrap:anywhere]")}>
                <div className="flex items-start gap-3">
                  <ClientAvatar entry={facts} />
                  <div className="min-w-0">
                    <h2 className="font-display text-lg font-medium leading-6 text-foreground">{facts.name}</h2>
                    {facts.email && <p id={emailId} className="text-sm text-muted-foreground">{facts.email}</p>}
                    {facts.country && <p className="text-xs text-muted-foreground">{facts.country}</p>}
                  </div>
                </div>
                <div className="space-y-1 text-sm">
                  {facts.joined && <p className="text-muted-foreground">Joined {facts.joined}</p>}
                  {facts.goal && <p className="text-foreground">Goal: {facts.goal}</p>}
                  {facts.packageType && <p className="text-foreground">Last package: {PACKAGE_LABEL[facts.packageType].replace(" Package", "")}</p>}
                </div>
                <Button
                  className="mt-auto w-full sm:w-auto sm:self-end"
                  aria-label={`Claim ${facts.name}`}
                  aria-describedby={facts.email ? emailId : undefined}
                  onClick={() =>
                    openClaimDialog(client.id, client.full_name || "")
                  }
                >
                  Claim
                </Button>
              </li>
            );
          })}
        </ul>
      )}

      <PackageSelectDialog
        open={isClaimDialogOpen}
        onOpenChange={setIsClaimDialogOpen}
        onConfirm={handleClaimConfirmation}
        isLoading={isClaiming}
        clientName={selectedClientName}
        mode="claim"
      />
    </div>
  );
}
