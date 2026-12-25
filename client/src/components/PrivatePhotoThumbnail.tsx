import { Image as ImageIcon, Download } from 'lucide-react';
import { usePrivatePhotoUrl } from '@/hooks/usePrivatePhotoUrl';

interface PrivatePhotoThumbnailProps {
  reference: string | null;
  ownerId: string;
  label: string;
  /** "17 Dec": names the picture and its download. */
  date?: string;
  /** The label over the picture; false where the words stand under it. */
  caption?: boolean;
}

export function PrivatePhotoThumbnail({ reference, ownerId, label, date, caption = true }: PrivatePhotoThumbnailProps) {
  const photo = usePrivatePhotoUrl(reference, ownerId);
  if (!photo.url) return (
    <div className="flex aspect-[3/4] flex-col items-center justify-center gap-2 rounded-lg bg-sunken shadow-sunken">
      <ImageIcon aria-hidden="true" className="h-5 w-5 text-muted-foreground" />
      <span className="text-xs text-muted-foreground">{label}</span>
      {reference && <button type="button" onClick={() => void photo.refresh()} disabled={photo.loading} className="min-h-11 rounded-full px-2 text-xs font-semibold text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">{photo.loading ? 'Loading…' : 'Retry photo'}</button>}
    </div>
  );
  return (
    <div className="group relative aspect-[3/4] overflow-hidden rounded-lg border border-border">
      <img key={photo.url} src={photo.url} referrerPolicy="no-referrer" alt={date ? `${label} photo, ${date}` : label} className="h-full w-full object-cover" />
      {/* Always there for the keyboard; seen on hover, on focus, and always where there is no hover.
          The focus ring is on the circle inside: this box cuts off what is drawn outside the link in its corner. */}
      <a
        href={photo.url} download target="_blank" rel="noreferrer"
        aria-label={date ? `Download ${label.toLowerCase()} photo, ${date}` : `Download ${label} photo`}
        className="absolute right-0 top-0 flex h-11 w-11 items-center justify-center rounded-full text-primary-foreground opacity-0 transition-opacity focus-visible:opacity-100 focus-visible:outline-none group/link group-hover:opacity-100 [@media(hover:none)]:opacity-100"
      >
        {/* Where there is no hover it is always over the picture, so what is seen is smaller than what is pressed. */}
        <span className="flex h-9 w-9 items-center justify-center rounded-full bg-scrim/60 group-focus-visible/link:ring-2 group-focus-visible/link:ring-ring [@media(hover:none)]:h-7 [@media(hover:none)]:w-7">
          <Download aria-hidden="true" className="h-4 w-4" />
        </span>
      </a>
      {caption && <div className="absolute inset-x-0 bottom-0 bg-scrim/60 px-2 py-1"><span className="text-xs font-medium text-primary-foreground">{label}</span></div>}
    </div>
  );
}
