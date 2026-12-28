import { useRef, useState } from "react";
import { BadgeCheck, ChevronRight, Plus } from "lucide-react";
import { dayText, LIMITS, type CoachCertificate } from "@shared/coach-profile";
import { CertificateDialog } from "@/components/coach-profile/CertificateDialog";
import { OverviewCard } from "@/components/overview/OverviewCard";
import { Button } from "@/components/ui/button";

export const NOT_CHECKED = "Not checked yet. Clients see it without the seal.";
export const detailOf = ({ issuer, year }: CoachCertificate) => [issuer, year].filter(Boolean).join(" · ");

/** The certificates, each saved by itself in a dialog. */
export function Certificates({ coachId, admin, certificates }: { coachId: string; admin: boolean; certificates: CoachCertificate[] }) {
  /** The one that is open; `certificate` is null for a new one. */
  const [opened, setOpened] = useState<{ certificate: CoachCertificate | null } | null>(null);
  const list = useRef<HTMLUListElement>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const full = certificates.length >= LIMITS.certificates;
  const closed = (id: string | null) => {
    setOpened(null);
    const line = id && list.current?.querySelector<HTMLElement>(`[data-certificate="${id}"]`);
    (line || addButton.current || list.current?.querySelector<HTMLElement>("button"))?.focus();
  };

  return (
    <OverviewCard title="Certifications" note="Each is saved by itself, not with the button below.">
      {certificates.length ? (
        <ul ref={list} className="divide-y divide-border">
          {certificates.map((one) => (
            <li key={one.id}>
              <button
                type="button" data-certificate={one.id} aria-haspopup="dialog" onClick={() => setOpened({ certificate: one })}
                className="flex min-h-16 w-full items-center gap-3 rounded-sm py-3 text-left [overflow-wrap:anywhere] hover:bg-secondary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className="min-w-0 flex-1 space-y-0.5 text-sm">
                  <span className="block font-medium text-foreground">{one.name}</span>{" "}
                  {detailOf(one) ? <span className="block text-muted-foreground">{detailOf(one)}</span> : null}{" "}
                  {one.checked_at
                    ? <span className="flex items-center gap-1.5 text-xs font-medium text-success"><BadgeCheck className="h-4 w-4 shrink-0" aria-hidden />Checked on {dayText(one.checked_at)}</span>
                    : <span className="block text-xs text-muted-foreground">{NOT_CHECKED}</span>}
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {full
        ? <p className="text-xs text-muted-foreground">{LIMITS.certificates} is the most.</p>
        : <Button ref={addButton} type="button" variant="ghost" className="-ml-3 self-start px-3 text-brand-ink" onClick={() => setOpened({ certificate: null })}><Plus aria-hidden />Add a certificate</Button>}
      {opened ? <CertificateDialog coachId={coachId} admin={admin} certificate={opened.certificate} onClosed={closed} /> : null}
    </OverviewCard>
  );
}
