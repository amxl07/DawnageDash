/** A coach's pictures: made small in the browser before they are stored, and shown through addresses that work for an hour. */
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { COACH_MEDIA_BUCKET } from "@shared/coach-media";
import { supabase } from "@/lib/supabase";

/** Its words are for the person who chose the picture. */
export class PictureError extends Error {
  constructor() { super("This picture can't be opened here. Choose a JPG or PNG."); this.name = "PictureError"; }
}

/** What the store takes (migration 25): 1 MB. */
const MOST_BYTES = 1_048_576;
const LONGEST = 1600;
const SMALL = 256;

/** The browser turns a phone's picture upright by itself, here and when it is drawn. */
async function opened<T>(file: Blob, use: (image: HTMLImageElement) => Promise<T>): Promise<T> {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    if (!image.naturalWidth || !image.naturalHeight) throw new PictureError();
    return await use(image);
  } catch {
    throw new PictureError();
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Draws a part of the picture as a JPEG. Only the drawing is in it: not where it was taken, nor with what. */
async function jpeg(image: HTMLImageElement, part: { x: number; y: number; width: number; height: number }, width: number, height: number, quality: number): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  const context = canvas.getContext("2d");
  if (!context) throw new PictureError();
  context.fillStyle = "white";   // a JPEG can't be looked through: without this it would be black
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.imageSmoothingQuality = "high";
  context.drawImage(image, part.x, part.y, part.width, part.height, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", quality));
  canvas.width = canvas.height = 0;   // an iPhone keeps the memory otherwise
  if (!blob) throw new PictureError();
  return blob;
}

/** A JPEG of at most 1,600 px and 1 MB, upright, with nothing in it but the picture. Throws PictureError with words for the person. */
export function readPicture(file: File): Promise<Blob> {
  return opened(file, async (image) => {
    const { naturalWidth: width, naturalHeight: height } = image;
    const whole = { x: 0, y: 0, width, height };
    for (const longest of [LONGEST, 1280, 1024, 800, 512]) {
      const scale = Math.min(1, longest / Math.max(width, height));
      for (const quality of [0.86, 0.74, 0.6]) {
        const blob = await jpeg(image, whole, width * scale, height * scale, quality);
        if (blob.size <= MOST_BYTES) return blob;
      }
    }
    throw new PictureError();
  });
}

/** 256 px square around the face. `size` is the part of the shorter side it shows, from 0.2 to 1. */
export function smallPicture(photo: Blob, face: { x: number; y: number }, size: number): Promise<Blob> {
  return opened(photo, (image) => {
    const { naturalWidth: width, naturalHeight: height } = image;
    const side = Math.min(width, height) * size;
    const start = (at: number, length: number) => Math.min(Math.max(at * length - side / 2, 0), length - side);
    return jpeg(image, { x: start(face.x, width), y: start(face.y, height), width: side, height: side }, SMALL, SMALL, 0.86);
  });
}

const AN_HOUR_S = 3600;
const BEFORE_IT_ENDS_MS = 50 * 60_000;
const NONE = new Map<string, string>();

/** Signed addresses, in one request, never stored. A path isn't in it until it was asked for; "" when there is no address to be had. */
export function useCoachMedia(paths: string[]): Map<string, string> {
  const wanted = Array.from(new Set(paths)).sort();
  const { data } = useQuery({
    queryKey: ["coach-media", ...wanted],
    enabled: wanted.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase.storage.from(COACH_MEDIA_BUCKET).createSignedUrls(wanted, AN_HOUR_S);
      const found = new Map(data?.map((one) => [one.path, one.signedUrl]));
      if (error) console.warn("The coach's pictures have no address:", error.message);
      return new Map(wanted.map((path) => [path, found.get(path) ?? ""]));
    },
    staleTime: BEFORE_IT_ENDS_MS,
    refetchInterval: BEFORE_IT_ENDS_MS,
    refetchOnWindowFocus: true,
    refetchOnReconnect: "always",
    gcTime: 0,
    placeholderData: keepPreviousData,   // the pictures that are still shown don't blink when another one is added
    meta: { persist: false },
  });
  return data ?? NONE;
}
