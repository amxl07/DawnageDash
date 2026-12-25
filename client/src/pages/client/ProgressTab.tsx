import { useId, type ReactNode } from "react";
import { format, parseISO } from "date-fns";
import { useClientRow } from "@/components/client/ClientHeader";
import { PhotoCompareDialog } from "@/components/client/PhotoCompareDialog";
import { ProgressPhoto } from "@/components/client/ProgressPhoto";
import { StatTile } from "@/components/dash/StatTile";
import { MeasurementProgressChart } from "@/components/MeasurementProgressChart";
import { CARD, CardError, CardSkeleton } from "@/components/overview/OverviewCard";
import { useAuth } from "@/contexts/AuthContext";
import { useBodyMeasurements, useProgressPhotos } from "@/hooks/useProgressReads";
import { useToday } from "@/hooks/useToday";
import { firstName } from "@/lib/client-facts";
import { fullDate, measurementRows, partTiles, PARTS, photoSets, weekName, type MeasurementRow, type PhotoRow } from "@/lib/progress";
import { cn } from "@/lib/utils";

/** A client's measurements and photos, for their coach or an admin. Nothing is uploaded or edited here. */
export default function ProgressTab({ clientId }: { clientId: string }) {
  const { data: client } = useClientRow(clientId);
  const name = firstName(client?.full_name);
  return (
    <div className="space-y-8">
      <Measurements clientId={clientId} name={name} />
      <Photos clientId={clientId} name={name} start={client?.package_start_date} months={client?.package_duration} />
    </div>
  );
}

function Section({ title, titleTestId, actions, children }: { title: string; titleTestId: string; actions?: ReactNode; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="space-y-4">
      <div className="flex min-h-11 flex-wrap items-center justify-between gap-3">
        <h2 id={id} data-testid={titleTestId} className="font-display text-[21px] font-medium leading-7 text-foreground">{title}</h2>
        {actions}
      </div>
      {children}
    </section>
  );
}

function Empty({ title, name }: { title: string; name: string | null }) {
  return (
    <div className={cn(CARD, "text-center")}>
      <h3 className="font-display text-lg font-medium text-foreground">{title}</h3>
      <p className="mt-1 text-sm text-muted-foreground">{name ?? "This client"} hasn't added any.</p>
    </div>
  );
}

function Measurements({ clientId, name }: { clientId: string; name: string | null }) {
  const today = useToday();
  const { data, isError, refetch } = useBodyMeasurements(clientId);

  let body;
  if (isError && !data) {
    body = <CardError what={name ? `${name}'s measurements` : "the measurements"} onRetry={() => void refetch()} />;
  } else if (!data) {
    body = <CardSkeleton label="Loading measurements" lines={6} />;
  } else if (!data.length) {
    body = <Empty title="No measurements yet" name={name} />;
  } else {
    const rows = measurementRows(data);
    body = (
      <>
        <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 xl:grid-cols-5">
          {partTiles(data, today).map((tile) => (
            <div key={tile.key} role="group" aria-label={tile.label} className="grid">
              <StatTile label={tile.label} value={tile.value} caption={tile.caption} />
            </div>
          ))}
        </div>
        <MeasurementProgressChart data={rows} heading="h3" />
        <History rows={rows} />
      </>
    );
  }
  return <Section title="Measurements" titleTestId="text-measurements-title">{body}</Section>;
}

const CELL = "px-1.5 py-2.5 first:pl-4 last:pr-4 sm:px-3";

function History({ rows }: { rows: MeasurementRow[] }) {
  const id = useId();
  return (
    <div className="overflow-hidden rounded-lg bg-card shadow-raised">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 px-5 py-4">
        <h3 id={id} className="font-display text-lg font-medium leading-6 text-foreground">History</h3>
        <p className="text-xs text-muted-foreground">All in cm, newest first</p>
      </div>
      <div className="overflow-x-auto">
        <table aria-labelledby={id} className="w-full border-collapse text-left text-[13px] tabular-nums text-foreground">
          <thead>
            <tr className="border-y border-border">
              {["Date", ...PARTS.map((p) => p.label)].map((label) => <th key={label} scope="col" className={`${CELL} text-xs font-medium text-muted-foreground`}>{label}</th>)}
            </tr>
          </thead>
          <tbody>
            {[...rows].reverse().map((row, i) => (
              <tr key={`${row.date}-${i}`} className="border-b border-border last:border-0">
                <th scope="row" className={`${CELL} font-semibold`}>{fullDate(row.date)}</th>
                {PARTS.map((p) => <td key={p.key} className={CELL}>{row[p.key] ?? "–"}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Photos({ clientId, name, start, months }: { clientId: string; name: string | null; start?: string | null; months?: number | null }) {
  const { user } = useAuth();
  const { data, isError, refetch } = useProgressPhotos(user?.id, clientId);
  const sets = photoSets((data ?? []) as PhotoRow[]);
  const week = (date: string) => weekName(date, start, months);

  let body;
  if (isError && !data) {
    body = <CardError what={name ? `${name}'s progress photos` : "the progress photos"} onRetry={() => void refetch()} />;
  } else if (!data) {
    body = <CardSkeleton label="Loading photos" lines={5} />;
  } else if (!sets.length) {
    body = <Empty title="No progress photos yet" name={name} />;
  } else {
    body = (
      <ul className="grid gap-4 lg:grid-cols-2">
        {sets.map((set) => (
          <li key={set.id} className="min-w-0 rounded-lg bg-card p-5 shadow-raised">
            <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
              <h3 className="font-display text-lg font-medium leading-6 text-foreground">{week(set.date)}</h3>
              {set.count < 4 ? <p className="text-xs text-muted-foreground">{set.count} of 4 photos</p> : null}
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {set.photos.map((photo) => (
                <figure key={photo.angle} className="min-w-0">
                  <ProgressPhoto reference={photo.reference} ownerId={clientId} label={photo.label} date={format(parseISO(set.date), "d MMM")} />
                  <figcaption className="mt-1.5 text-center text-xs text-muted-foreground">{photo.label}</figcaption>
                </figure>
              ))}
            </div>
          </li>
        ))}
      </ul>
    );
  }
  return (
    <Section
      title="Progress photos"
      titleTestId="text-media-title"
      actions={sets.length > 1 ? <PhotoCompareDialog ownerId={clientId} name={name} sets={sets} week={week} /> : undefined}
    >
      {body}
    </Section>
  );
}
