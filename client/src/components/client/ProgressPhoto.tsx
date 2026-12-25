import { PrivatePhotoThumbnail } from "@/components/PrivatePhotoThumbnail";

/** One angle of a photo set where the words stand under the picture; a missing one is a quiet placeholder. */
export function ProgressPhoto({ reference, ownerId, label, date }: { reference: string | null; ownerId: string; label: string; date: string }) {
  if (!reference) {
    return <div className="flex aspect-[3/4] items-center justify-center rounded-lg bg-sunken p-2 text-center text-xs text-muted-foreground shadow-sunken">Not added</div>;
  }
  return <PrivatePhotoThumbnail reference={reference} ownerId={ownerId} label={label} date={date} caption={false} />;
}
