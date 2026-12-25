import { useState } from "react";
import { format } from "date-fns";
import { Link } from "wouter";
import { ArrowLeft } from "lucide-react";
import { ClientAvatar } from "@/components/coach/ClientAvatar";
import { PageHeader } from "@/components/dash/PageHeader";
import { CARD, CardError } from "@/components/overview/OverviewCard";
import { PackageSelectDialog, PACKAGE_LABEL, type PackageType } from "@/components/PackageSelectDialog";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useClaimClient } from "@/hooks/useClaimClient";
import { useUnassignedClients } from "@/hooks/useUnassignedClients";
import { claimFacts, claimStart, pastLine, waitingLine } from "@/lib/claim-list";
import { cn } from "@/lib/utils";

export default function CoachClaimPage() {
  const { waiting, isError, refetch } = useUnassignedClients();
  const { isSaving, claim } = useClaimClient();
  // Who is being claimed stays after the dialog closes, so that it keeps its words while it fades.
  const [claiming, setClaiming] = useState<{ id: string; full_name?: string | null; package_start_date?: string | null } | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const name = claiming?.full_name || "Client";

  const confirm = async (packageType: PackageType, duration: number) => {
    if (!claiming) return;
    const result = await claim({ id: claiming.id, name }, { packageType, duration, startDate: claimStart(claiming, format(new Date(), "yyyy-MM-dd")) });
    if (result !== "failed") setIsOpen(false);
  };

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div>
        <Link href="/coach/clients" className="mb-2 inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-brand-ink underline-offset-2 hover:underline">
          <ArrowLeft className="h-4 w-4" aria-hidden />
          Back to Clients
        </Link>
        {/* No count until the list is here: an unread list is not 0. */}
        <PageHeader title="Claim clients" subtitle={waiting ? waitingLine(waiting.length) : undefined} />
      </div>

      {!waiting ? (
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
      ) : waiting.length === 0 ? (
        <Card className="p-6 text-sm">
          <p className="font-display text-lg font-medium text-foreground">No unassigned clients at the moment.</p>
          <p className="mt-1 text-muted-foreground">Check back later for new clients looking for a coach.</p>
        </Card>
      ) : (
        <ul className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {waiting.map((client) => {
            const facts = claimFacts(client);
            const past = pastLine(client);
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
                  {past && <p className="text-foreground">{past}</p>}
                  {facts.joined && <p className="text-muted-foreground">Joined {facts.joined}</p>}
                  {facts.goal && <p className="text-foreground">Goal: {facts.goal}</p>}
                  {facts.packageType && <p className="text-foreground">Last package: {PACKAGE_LABEL[facts.packageType].replace(" Package", "")}</p>}
                </div>
                <Button
                  className="mt-auto w-full sm:w-auto sm:self-end"
                  aria-label={`Claim ${facts.name}`}
                  aria-describedby={facts.email ? emailId : undefined}
                  onClick={() => { setClaiming(client); setIsOpen(true); }}
                >
                  Claim
                </Button>
              </li>
            );
          })}
        </ul>
      )}

      <PackageSelectDialog
        open={isOpen}
        onOpenChange={setIsOpen}
        onConfirm={(packageType, duration) => void confirm(packageType, duration)}
        isLoading={isSaving}
        clientName={name}
        mode="claim"
      />
    </div>
  );
}
