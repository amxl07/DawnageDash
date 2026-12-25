/** The people who were in the program and have no coach now, for every coach to write to or take back. */
import { useMemo, useState } from "react";
import { format } from "date-fns";
import { Link } from "wouter";
import { ArrowLeft, MessageCircle } from "lucide-react";
import { SearchBox } from "@/components/admin/table";
import { ClientAvatar } from "@/components/coach/ClientAvatar";
import { PeopleSkeleton } from "@/components/coach/PeopleSkeleton";
import { PageHeader } from "@/components/dash/PageHeader";
import { CARD, CardError } from "@/components/overview/OverviewCard";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useToday } from "@/hooks/useToday";
import { useUnassignedClients } from "@/hooks/useUnassignedClients";
import { completedCards, finishedLine, searchCompleted } from "@/lib/completed-list";
import { cn } from "@/lib/utils";

export default function CoachCompletedPage() {
  const { finished, isError, refetch } = useUnassignedClients();
  const today = format(useToday(), "yyyy-MM-dd");
  const cards = useMemo(() => (finished ? completedCards(finished, today) : undefined), [finished, today]);
  const [query, setQuery] = useState("");
  const shown = searchCompleted(cards ?? [], query);

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div>
        <Link href="/coach/clients" className="mb-2 inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-brand-ink underline-offset-2 hover:underline">
          <ArrowLeft className="h-4 w-4" aria-hidden />
          Back to Clients
        </Link>
        {/* No count until the list is here: an unread list is not 0. */}
        <PageHeader
          title="Completed clients"
          subtitle={cards?.length ? finishedLine(cards.length) : undefined}
          actions={<Button asChild variant="outline"><Link href="/coach/claim">Claim clients</Link></Button>}
        />
      </div>

      {!cards ? (
        isError ? <CardError what="the completed clients" onRetry={() => void refetch()} /> : <PeopleSkeleton label="Loading completed clients" />
      ) : cards.length === 0 ? (
        <Card className="p-6 text-sm">
          <p className="font-display text-lg font-medium text-foreground">Nobody has finished a program yet.</p>
          <p className="mt-1 text-muted-foreground">Clients come here once their package is over and they have no coach.</p>
        </Card>
      ) : (
        <>
          <SearchBox value={query} onChange={setQuery} label="Search by name or email" className="sm:w-72" />
          {shown.length === 0 ? (
            <p className={cn(CARD, "text-sm [overflow-wrap:anywhere]")}>No completed client matches “{query.trim()}”.</p>
          ) : (
            <ul className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {shown.map((person) => (
                <li key={person.id} className={cn(CARD, "flex min-w-0 flex-col gap-3.5 [overflow-wrap:anywhere]")}>
                  <div className="flex items-start gap-3">
                    <ClientAvatar entry={person} />
                    <div className="min-w-0">
                      <h2 className="font-display text-lg font-medium leading-6 text-foreground">{person.name}</h2>
                      {person.email && <p className="text-sm text-muted-foreground">{person.email}</p>}
                    </div>
                  </div>
                  <div className="space-y-1 text-sm">
                    <p className="text-foreground">{person.ended}</p>
                    {person.pkg && <p className="text-muted-foreground">{person.pkg}</p>}
                    {person.goal && <p className="text-foreground">Goal: {person.goal}</p>}
                  </div>
                  {person.whatsapp && (
                    <div className="mt-auto flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:justify-end">
                      <Button asChild variant="outline">
                        <a href={person.whatsapp} target="_blank" rel="noopener noreferrer" aria-label={`Message on WhatsApp, ${person.name}`}>
                          <MessageCircle className="mr-1.5 h-4 w-4" aria-hidden />
                          Message on WhatsApp
                        </a>
                      </Button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
