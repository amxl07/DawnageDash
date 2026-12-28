import { Link } from "wouter";
import { ArrowLeft } from "lucide-react";
import { COLUMNS, ProfileForm } from "@/components/coach-profile/ProfileForm";
import { PageHeader } from "@/components/dash/PageHeader";
import { CARD, CardError, CardSkeleton } from "@/components/overview/OverviewCard";
import { Button } from "@/components/ui/button";
import { PROFILE_LIVE, useCoachProfile } from "@/hooks/useCoachProfile";

const WHERE = "Clients see it in the web app. The phone app shows it from its next version on.";

/** A coach's profile, to fill in: their own ("My profile"), or for an admin any coach's. */
export default function CoachProfilePage({ coachId, mine = false }: { coachId: string; mine?: boolean }) {
  const { profile, certificates, name, accountPhone, missing, ready, failed, retry } = useCoachProfile(coachId);
  const coaches = (
    <Button asChild variant="outline"><Link href="/admin/coaches"><ArrowLeft aria-hidden />Coaches</Link></Button>
  );
  if (missing) {
    return (
      <div className="mx-auto max-w-3xl space-y-6">
        <PageHeader title={mine ? "My profile" : "Coach"} />
        <div className={CARD}>
          <p className="font-display text-lg font-medium text-foreground">This coach wasn't found</p>
          <p className="mb-4 mt-1 text-sm text-muted-foreground">{mine ? "This account isn't a coach's. Ask an admin to look at it." : "The address is wrong, or this person isn't a coach any more."}</p>
          {mine ? null : coaches}
        </div>
      </div>
    );
  }
  const header = (
    <div className="space-y-1">
      <PageHeader
        eyebrow={mine ? undefined : "Coach profile"}
        title={mine ? "My profile" : name ?? (ready ? "Coach without a name" : "Coach")}
        subtitle={mine ? "Fill in what you like. Clients see only what is there." : "Clients see only what is filled in."}
        actions={mine ? undefined : coaches}
      />
      {PROFILE_LIVE ? <p className="text-sm text-muted-foreground">{WHERE}</p> : null}
    </div>
  );
  if (ready && profile !== undefined && certificates) {
    return <ProfileForm key={coachId} coachId={coachId} name={name} mine={mine} accountPhone={accountPhone} profile={profile} certificates={certificates} header={header} />;
  }
  return (
    <div className={COLUMNS}>
      <div className="min-w-0 space-y-6">
        {header}
        {failed ? <CardError what={mine ? "your profile" : "the profile"} onRetry={retry} />
          : <><CardSkeleton label="Loading the profile" /><CardSkeleton label="Loading the profile" lines={4} /></>}
      </div>
    </div>
  );
}
