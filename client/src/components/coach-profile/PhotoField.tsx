import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from "react";
import { ImagePlus } from "lucide-react";
import type { CoachProfile } from "@shared/coach-profile";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { NewPhoto } from "@/hooks/useCoachProfile";
import { PictureError, readPicture, smallPicture, useCoachMedia } from "@/lib/coach-media";

/** What was done to the photo since it was read. */
interface Draft {
  /** The photo as it was chosen here; it stays after it was saved, so that it doesn't have to be loaded. */
  chosen: Blob | null;
  change: "none" | "photo" | "cut" | "removed";
  x: number;
  y: number;
  /** The part of the shorter side that the small picture shows. It isn't stored: only the picture is. */
  size: number;
}
/** In a photo of a person the face is mostly above the middle. */
const FACE = { x: 0.5, y: 0.35 };
const SIZE = 0.6;
const draftOf = (profile: CoachProfile | null): Draft => ({ chosen: null, change: "none", x: profile?.face_x ?? FACE.x, y: profile?.face_y ?? FACE.y, size: SIZE });

/** An address for a picture that is only here. */
export function useObjectUrl(blob: Blob | null): string | null {
  const [url, setUrl] = useState<string | null>(null);
  // Before anything is drawn, or a new photo would first be seen as none.
  useLayoutEffect(() => {
    if (!blob) return setUrl(null);
    const made = URL.createObjectURL(blob);
    setUrl(made);
    return () => URL.revokeObjectURL(made);
  }, [blob]);
  return url;
}

/** The photo of the form: the one that is stored, or what was chosen in its place, and the two cuts that clients see. */
export function usePhoto(from: CoachProfile | null) {
  const [draft, setDraft] = useState(() => draftOf(from));
  const [small, setSmall] = useState<Blob | null>(null);
  const [opening, setOpening] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [broken, setBroken] = useState<string | null>(null);
  const media = useCoachMedia([from?.photo, from?.photo_small].filter((path): path is string => !!path));
  const chosenUrl = useObjectUrl(draft.chosen);
  const smallUrl = useObjectUrl(small);

  const stored = draft.change === "removed" ? null : from?.photo ?? null;
  const storedUrl = stored ? media.get(stored) : undefined;
  const isBroken = !draft.chosen && !!stored && (storedUrl === "" || broken === stored);
  const large = draft.chosen ? chosenUrl : isBroken ? null : storedUrl || null;

  /** The photo itself, to cut the small one from. */
  const original = useCallback(async (): Promise<Blob> => {
    if (draft.chosen) return draft.chosen;
    const answer = await fetch(storedUrl ?? "");
    if (!answer.ok) throw new Error("The stored photo didn't load");
    return answer.blob();
  }, [draft.chosen, storedUrl]);

  // The small picture is made again while the face or its size is changed, so what is shown is what will be stored.
  const cuts = draft.change === "photo" || draft.change === "cut";
  useEffect(() => {
    if (!cuts) return;
    let on = true;
    original().then((photo) => smallPicture(photo, draft, draft.size)).then((made) => { if (on) setSmall(made); }, () => {});   // Save tries again, and says so
    return () => { on = false; };
  }, [cuts, draft, original]);

  /** One and the same for as long as nothing changes, so that a second try stores the same pictures. */
  const made = useRef<{ of: Draft; photo: NewPhoto } | null>(null);
  const forSave = async (): Promise<NewPhoto | "same" | "none"> => {
    if (draft.change === "none") return "same";
    if (draft.change === "removed") return "none";
    if (made.current?.of !== draft) {
      const { x, y, size } = draft;
      made.current = { of: draft, photo: { id: crypto.randomUUID(), photo: draft.change === "photo" ? draft.chosen : null, small: await smallPicture(await original(), { x, y }, size), x, y } };
    }
    return made.current.photo;
  };

  const latest = useRef(0);
  const choose = async (file: File | undefined) => {
    if (!file) return;
    const mine = ++latest.current;
    setOpening(true);
    setProblem(null);
    try {
      const chosen = await readPicture(file);
      if (mine !== latest.current) return;
      setSmall(null);
      setDraft({ chosen, change: "photo", ...FACE, size: SIZE });
    } catch (error) {
      if (mine === latest.current) setProblem(error instanceof PictureError ? error.message : new PictureError().message);
    } finally {
      if (mine === latest.current) setOpening(false);
    }
  };
  const cut = (change: Partial<Pick<Draft, "x" | "y" | "size">>) => setDraft((was) => ({ ...was, ...change, change: was.change === "photo" ? "photo" : "cut" }));

  return {
    /** Whether there is one, chosen or stored. */
    there: !!draft.chosen || !!stored,
    large,
    small: smallUrl ?? ((!draft.chosen && stored && from?.photo_small && media.get(from.photo_small)) || null),
    broken: isBroken,
    /** The stored one has no address yet. */
    waiting: !draft.chosen && !!stored && storedUrl === undefined,
    x: draft.x, y: draft.y, size: draft.size,
    changed: draft.change !== "none",
    opening, problem,
    choose, cut, forSave,
    remove: () => { latest.current += 1; setOpening(false); setProblem(null); setSmall(null); setDraft({ ...draftOf(null), change: from?.photo ? "removed" : "none" }); },
    /** It didn't load. */
    failed: () => setBroken(stored),
    /** What was changed is stored now. */
    saved: () => setDraft((was) => (was.change === "removed" ? draftOf(null) : { ...was, change: "none" })),
    /** Back to what is stored in this profile. */
    reset: (profile: CoachProfile | null) => { latest.current += 1; setOpening(false); setProblem(null); setSmall(null); setDraft(draftOf(profile)); },
  };
}
export type Photo = ReturnType<typeof usePhoto>;

const percent = (share: number) => Math.round(share * 100);
/** Both cuts keep the face in view. */
export const facePosition = ({ x, y }: { x: number; y: number }) => `${percent(x)}% ${percent(y)}%`;
const within = (value: number) => Math.min(Math.max(Math.round(value * 100) / 100, 0), 1);
const STEPS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

/** Choosing the photo, and marking the face in it. */
export function PhotoField({ photo, alt, disabled }: { photo: Photo; alt: string; disabled: boolean }) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const tap = (event: MouseEvent<HTMLDivElement>) => {
    if (disabled) return;
    const box = event.currentTarget.getBoundingClientRect();
    photo.cut({ x: within((event.clientX - box.left) / box.width), y: within((event.clientY - box.top) / box.height) });
  };
  const move = (event: KeyboardEvent) => {
    const step = STEPS[event.key];
    if (!step || disabled) return;
    event.preventDefault();
    const by = event.shiftKey ? 0.1 : 0.02;
    photo.cut({ x: within(photo.x + step[0] * by), y: within(photo.y + step[1] * by) });
  };

  return (
    <div className="space-y-4">
      {photo.large ? (
        <div className="flex flex-wrap items-start gap-x-8 gap-y-5">
          <div className="space-y-2">
            {/* The mark in it does the same with the arrow keys. */}
            <div className="relative w-fit cursor-crosshair touch-manipulation select-none" onClick={tap}>
              <img src={photo.large} alt={alt} draggable={false} onError={photo.failed} className="block max-h-80 max-w-full rounded-md" />
              <span
                role="slider" tabIndex={disabled ? -1 : 0} aria-label="The face in the photo" aria-describedby={id} aria-disabled={disabled}
                aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent(photo.x)} aria-valuetext={`${percent(photo.x)}% from the left, ${percent(photo.y)}% from the top`}
                onKeyDown={move}
                style={{ left: `${percent(photo.x)}%`, top: `${percent(photo.y)}%` }}
                className="absolute h-11 w-11 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-primary-foreground shadow-float ring-1 ring-scrim/50 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ring"
              />
            </div>
            <p id={id} className="max-w-xs text-xs text-muted-foreground">Tap the face, or move the circle with the arrow keys. Both pictures keep it in view.</p>
          </div>
          <div className="min-w-0 flex-1 basis-64 space-y-4">
            <div className="flex items-start gap-5">
              <figure className="space-y-2">
                <img data-testid="photo-large" src={photo.large} alt="" style={{ objectPosition: facePosition(photo) }} className="aspect-[4/5] w-32 rounded-lg object-cover" />
                <figcaption className="text-xs text-muted-foreground">On the profile</figcaption>
              </figure>
              <figure className="space-y-2">
                {photo.small ? <img data-testid="photo-small" src={photo.small} alt="" className="h-16 w-16 rounded-full object-cover" /> : <Skeleton className="h-16 w-16 rounded-full bg-secondary" />}
                <figcaption className="text-xs text-muted-foreground">On Home</figcaption>
              </figure>
            </div>
            <div className="max-w-xs">
              <label htmlFor={`${id}-size`} className="text-sm font-medium">Small picture</label>
              <input
                id={`${id}-size`} type="range" min={20} max={100} step={5} value={percent(photo.size)} onChange={(event) => photo.cut({ size: Number(event.target.value) / 100 })}
                className="block h-11 w-full cursor-pointer accent-brand focus-visible:rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
              <div className="flex justify-between text-xs text-muted-foreground" aria-hidden><span>Closer</span><span>Wider</span></div>
            </div>
          </div>
        </div>
      ) : photo.there && !photo.broken ? <Skeleton className="h-64 w-52 rounded-md bg-secondary" /> : null}
      {photo.broken ? <p className="text-sm text-muted-foreground">The photo couldn't be loaded. Check your connection, or choose another one.</p> : null}

      {photo.problem ? <p role="alert" className="text-sm font-medium text-danger">{photo.problem}</p> : null}
      <div className="flex flex-wrap items-center gap-2">
        <input
          ref={input} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" tabIndex={-1} aria-hidden
          onChange={(event) => { void photo.choose(event.target.files?.[0]); event.target.value = ""; }}
        />
        <Button ref={button} type="button" variant="outline" aria-disabled={photo.opening} className="aria-disabled:opacity-50" onClick={() => { if (!photo.opening) input.current?.click(); }}>
          <ImagePlus aria-hidden />{photo.opening ? "Opening the picture…" : photo.there ? "Choose another photo" : "Choose a photo"}
        </Button>
        {photo.there ? <Button type="button" variant="ghost" className="text-danger" onClick={() => { photo.remove(); button.current?.focus(); }}>Remove photo</Button>
          : <p className="hidden text-sm text-muted-foreground lg:block">or drop one here</p>}
      </div>
    </div>
  );
}
