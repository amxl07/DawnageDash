import { useQuery } from "@tanstack/react-query";
import { format, parseISO } from "date-fns";
import { Link } from "wouter";
import { supabase } from "@/lib/supabase";
import { PrivatePhotoThumbnail } from "@/components/PrivatePhotoThumbnail";
import { useClientRow } from "@/components/client/ClientHeader";
import { clientPath } from "@/lib/client-routes";
import { frontPhotos, photoWeek, waistSummary } from "@/lib/client-overview";
import { weightText } from "@/lib/roster-view";
import { CardError, CardSkeleton, OverviewCard } from "./OverviewCard";
import { LINK } from "./WeeklyCard";

const date = (iso: string) => format(parseISO(iso), "d MMM");

export function ProgressCard({ clientId, className }: { clientId: string; className?: string }) {
  const row = useClientRow(clientId);
  const { data, isError, refetch } = useQuery({
    queryKey: ["client-overview-progress", clientId],
    staleTime: 0,
    refetchOnMount: "always",
    queryFn: async () => {
      const [measurements, photos] = await Promise.all([
        supabase.from("body_measurements").select("date, waist").eq("user_id", clientId).order("date", { ascending: true }),
        supabase.from("weekly_progress_photos").select("id, date, front_url").eq("user_id", clientId).order("date", { ascending: true }),
      ]);
      for (const r of [measurements, photos]) if (r.error) throw r.error;
      return {
        measurements: (measurements.data ?? []) as { date: string; waist: number | string | null }[],
        photos: (photos.data ?? []) as { id: string; date: string; front_url: string | null }[],
      };
    },
  });

  if (row.unread || (isError && !data)) {
    return <CardError what="progress" onRetry={() => { void refetch(); if (row.unread) void row.refetch(); }} className={className} />;
  }
  if (!data || !row.data) return <CardSkeleton label="Loading progress" lines={4} className={className} />;

  const { waist, lastMeasured } = waistSummary(data.measurements);
  const photos = frontPhotos(data.photos);
  const { package_start_date: start, package_duration: months } = row.data;
  return (
    <OverviewCard title="Progress" className={className}>
      <div className="flex flex-1 flex-wrap items-stretch gap-[18px]">
        <div className="flex min-w-0 flex-[1_1_160px] flex-col gap-2.5">
          {!lastMeasured ? <p className="text-sm text-muted-foreground">No measurements yet</p> : (
            <dl className="space-y-2.5">
              {!waist ? <div className="text-sm text-muted-foreground"><dt className="sr-only">Waist</dt><dd>No waist measurement yet</dd></div> : (
              <div>
                <dt className="text-xs text-muted-foreground">{waist.change === null ? `Waist on ${date(waist.date)}` : "Waist since start"}</dt>
                <dd className="font-display text-[26px] font-medium leading-8 text-foreground">
                  {waist.change === null ? waist.value : weightText(waist.change).replace(" kg", "")} <span className="text-[13px] text-muted-foreground">cm</span>
                </dd>
              </div>
              )}
              <div>
                <dt className="text-xs text-muted-foreground">Last measured</dt>
                <dd className="text-sm font-semibold text-foreground">{date(lastMeasured)}</dd>
              </div>
            </dl>
          )}
          <Link href={clientPath(clientId, "progress")} className={`${LINK} mt-auto self-start`}>Open progress</Link>
        </div>
        {!photos.length ? <p className="flex-[2_1_200px] text-sm text-muted-foreground">No photos yet</p> : (
          // The two stay side by side, also where they wrap below the measurements.
          <div className={`grid flex-[2_1_240px] gap-[18px] ${photos.length > 1 ? "max-w-[458px] grid-cols-2" : "max-w-[220px]"}`}>
            {photos.map((photo) => {
              const week = photoWeek(photo.date, start, months);
              return (
                <figure key={photo.id} className="min-w-0">
                  <PrivatePhotoThumbnail reference={photo.front_url} ownerId={clientId} label="Front" />
                  <figcaption className="mt-1.5 text-xs text-muted-foreground">{week === null ? date(photo.date) : `Week ${week} · ${date(photo.date)}`}</figcaption>
                </figure>
              );
            })}
          </div>
        )}
      </div>
    </OverviewCard>
  );
}
