/** A coach's profile and certificates, for the page that fills them in: reading, and saving without losing what somebody else saved. */
import { useCallback, useMemo, useRef } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { COACH_MEDIA_BUCKET, coachMediaPath } from "@shared/coach-media";
import type { CoachCertificate, CoachProfile } from "@shared/coach-profile";
import type { CertificateContent, ProfileContent } from "@/lib/coach-profile-draft";
import { readAll } from "@/lib/read-all";
import { answered } from "@/lib/refusal";
import { supabase } from "@/lib/supabase";
import { withinTime } from "@/lib/time-limit";

/** Whether a client sees profiles: the web app does since Part 2, the phone app from its next version on. */
export const PROFILE_LIVE = true;

export interface StoredProfile extends CoachProfile { /** Who saved it last; null when their account is gone. */ updated_by: string | null }
/** What is to be stored, and the profile it was made from: null when there was none. */
export interface ProfileDraft extends ProfileContent { from: CoachProfile | null }
/** What is to be stored, and the certificate it was made from: null for a new one. */
export interface CertificateDraft extends CertificateContent { from: CoachCertificate | null }
export interface NewPhoto {
  /** Names the files, so that a second try stores the same ones and not others. */
  id: string;
  /** null: the photo stays, and only the face or the size of the small picture is new. */
  photo: Blob | null;
  small: Blob;
  x: number;
  y: number;
}

/** An admin may be changing it, so it is read again on every visit and when somebody comes back to the window. */
const FRESH = { staleTime: 0, refetchOnMount: "always", refetchOnWindowFocus: "always" } as const;
const LIMIT_MS = 20_000;
const UPLOAD_LIMIT_MS = 60_000;
export const PROFILE_KEY = (coachId: string) => ["coach-profile", coachId];
export const CERTIFICATES_KEY = (coachId: string) => ["coach-certificates", coachId];
const PROFILE_COLUMNS = "coach_id, title, photo, photo_small, face_x, face_y, coaching_since, clients_coached, reply_hours, specialties, about, approach, achievements, languages, availability, whatsapp, with_dawnage_since, revision, updated_by";
const CERTIFICATE_COLUMNS = "id, coach_id, name, issuer, year, credential_id, picture, checked_at, revision";
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

async function readProfile(coachId: string): Promise<StoredProfile | null> {
  const { data, error } = await withinTime(LIMIT_MS, (signal) => supabase.from("coach_profiles").select(PROFILE_COLUMNS).eq("coach_id", coachId).abortSignal(signal));
  if (error) throw error;
  return (data[0] as unknown as StoredProfile | undefined) ?? null;
}

async function readCertificates(coachId: string): Promise<CoachCertificate[]> {
  const { data, error } = await withinTime(LIMIT_MS, (signal) => supabase.from("coach_certificates").select(CERTIFICATE_COLUMNS).eq("coach_id", coachId).order("created_at").order("id").abortSignal(signal));
  if (error) throw error;
  return data as unknown as CoachCertificate[];
}

/** Every coach's profile and certificates, for the admin's list of coaches. */
export async function fetchCoachProfiles(): Promise<{ profiles: Map<string, CoachProfile>; certificates: CoachCertificate[] }> {
  const [profiles, certificates] = await Promise.all([
    readAll((from, to) => supabase.from("coach_profiles").select(PROFILE_COLUMNS).order("coach_id").range(from, to)),
    readAll((from, to) => supabase.from("coach_certificates").select(CERTIFICATE_COLUMNS).order("created_at").order("id").range(from, to)),
  ]);
  return { profiles: new Map((profiles as unknown as CoachProfile[]).map((one) => [one.coach_id, one])), certificates: certificates as unknown as CoachCertificate[] };
}

export function useCoachProfile(coachId: string) {
  const isId = UUID.test(coachId);
  const account = useQuery({
    ...FRESH,
    queryKey: ["coach-account", coachId],
    enabled: isId,
    queryFn: async () => {
      const { data, error } = await supabase.from("users").select("id, full_name, phone_number, role").eq("id", coachId).eq("role", "coach");
      if (error) throw error;
      return (data[0] as { full_name: string | null; phone_number: string | null } | undefined) ?? null;
    },
  });
  const profile = useQuery({ ...FRESH, queryKey: PROFILE_KEY(coachId), enabled: isId, queryFn: () => readProfile(coachId) });
  const certificates = useQuery({ ...FRESH, queryKey: CERTIFICATES_KEY(coachId), enabled: isId, queryFn: () => readCertificates(coachId) });
  // What was read before still stands when it can't be read again.
  const unread = [account, profile, certificates].filter((query) => query.isError && query.data === undefined);
  return {
    profile: profile.data,
    certificates: certificates.data,
    name: account.data?.full_name?.trim() || null,
    accountPhone: account.data?.phone_number?.trim() || null,
    /** There is no coach with this id. */
    missing: !isId || account.data === null,
    /** Everything the page needs is there. */
    ready: [account, profile, certificates].every((query) => query.data !== undefined),
    failed: unread.length > 0,
    retry: () => { unread.forEach((query) => { void query.refetch(); }); },
  };
}

const store = () => supabase.storage.from(COACH_MEDIA_BUCKET);

type Row = Omit<CoachProfile, "coach_id" | "revision">;
const rowOf = ({ title, photo, photo_small, face_x, face_y, coaching_since, clients_coached, reply_hours, specialties, about, approach, achievements, languages, availability, whatsapp, with_dawnage_since }: Row): Row => ({
  title, photo, photo_small, face_x, face_y, coaching_since, clients_coached, reply_hours, specialties, about, approach,
  achievements: achievements.map(({ year, text }) => ({ year, text })), languages, availability, whatsapp, with_dawnage_since,
});
const sameRow = (a: Row, b: Row) => JSON.stringify(rowOf(a)) === JSON.stringify(rowOf(b));
/** The database keeps three places. */
const place = (share: number) => Math.round(Math.min(Math.max(share, 0), 1) * 1000) / 1000;

/** The pictures of a coach: put there once, and deleted when nothing shows them. */
export function useCoachFiles() {
  /** Uploaded from here, and not deleted since. */
  const there = useRef(new Set<string>());
  /** Best effort. The store refuses by itself what a profile or a certificate still shows, and a file that stays is seen by nobody. */
  const discard = useCallback(async (paths: string[]) => {
    if (!paths.length) return;
    paths.forEach((path) => there.current.delete(path));
    try { await store().remove(paths); } catch { /* it stays, unseen */ }
  }, []);
  /** All of them or none. A picture that an earlier try has already stored isn't sent again. */
  const upload = useCallback(async (pictures: { path: string; picture: Blob }[]) => {
    const sent = await Promise.allSettled(pictures.filter(({ path }) => !there.current.has(path)).map(async ({ path, picture }) => {
      const { error } = await withinTime(UPLOAD_LIMIT_MS, () => store().upload(path, picture, { contentType: "image/jpeg" }));
      // The name is made up here, so a file that has it is this one: it arrived, and only the answer got lost.
      if (error && String((error as { statusCode?: string }).statusCode) !== "409") throw error;
      there.current.add(path);
    }));
    const failed = sent.find((one): one is PromiseRejectedResult => one.status === "rejected");
    if (!failed) return;
    await discard(pictures.map(({ path }) => path));
    throw failed.reason;
  }, [discard]);
  return { upload, discard };
}

/** "conflict": somebody else saved it since it was read, and nothing was changed. Throws when it couldn't be saved. */
export function useSaveProfile(coachId: string): (draft: ProfileDraft, photo: NewPhoto | "same" | "none") => Promise<"saved" | "conflict"> {
  const queryClient = useQueryClient();
  const { upload, discard } = useCoachFiles();
  return useCallback(async ({ from, ...content }, photo) => {
    const chosen = typeof photo === "object" ? photo : null;
    const pictures = chosen ? [
      ...(chosen.photo ? [{ path: coachMediaPath(coachId, "photo", chosen.id), picture: chosen.photo }] : []),
      { path: coachMediaPath(coachId, "small", chosen.id), picture: chosen.small },
    ] : [];
    const fresh = pictures.map(({ path }) => path);
    const row = rowOf({
      ...content,
      ...(chosen ? { photo: chosen.photo ? fresh[0] : from?.photo ?? null, photo_small: fresh[fresh.length - 1], face_x: place(chosen.x), face_y: place(chosen.y) }
        : photo === "none" || !from ? { photo: null, photo_small: null, face_x: null, face_y: null }
        : { photo: from.photo, photo_small: from.photo_small, face_x: from.face_x, face_y: from.face_y }),
    });
    const show = async (stored: StoredProfile) => {
      await queryClient.cancelQueries({ queryKey: PROFILE_KEY(coachId) });   // a read on its way may not know it yet
      queryClient.setQueryData(PROFILE_KEY(coachId), stored);
    };

    await upload(pictures);
    /** What was stored; null when the row isn't the one that was read any more. */
    const write = async (): Promise<StoredProfile | null> => {
      const { data, error } = await withinTime(LIMIT_MS, (signal) => (from
        ? supabase.from("coach_profiles").update(row).eq("coach_id", coachId).eq("revision", from.revision).select(PROFILE_COLUMNS).abortSignal(signal)
        : supabase.from("coach_profiles").insert({ coach_id: coachId, ...row }).select(PROFILE_COLUMNS).abortSignal(signal)));
      if (error?.code === "23505") return null;
      if (error) throw error;
      return (data[0] as unknown as StoredProfile | undefined) ?? null;
    };
    let stored: StoredProfile | null = null;
    let lost: unknown = null;
    try {
      stored = await write();
    } catch (error) {
      if (answered(error)) { await discard(fresh); throw error; }
      lost = error;   // it may have been saved all the same
    }
    if (!stored) {
      // Without this look nobody can say what is stored, so the new pictures stay: a row may name them, and the next try uses them.
      const now = await readProfile(coachId);
      if (now && sameRow(now, row)) stored = now;
      else if (!now || now.revision === from?.revision) throw lost ?? new Error("The profile was not changed");
      else {
        await discard(fresh);
        await show(now);
        return "conflict";
      }
    }
    await show(stored);
    const { photo: large, photo_small: small } = stored;
    void discard([from?.photo, from?.photo_small].filter((path): path is string => !!path && path !== large && path !== small));
    return "saved";
  }, [coachId, discard, queryClient, upload]);
}

/** What was stored is in the list right away. Each of them throws when it couldn't be done, or when nobody can say whether it was. */
export function useCertificates(coachId: string): {
  /** A new one, or the revision that was read. */
  save: (certificate: CertificateDraft, picture: Blob | "same" | "none") => Promise<"saved" | "conflict">;
  remove: (certificate: CoachCertificate) => Promise<void>;
  /** Admins only: gives the seal to the version they looked at, or takes it away. */
  check: (certificate: CoachCertificate, checked: boolean) => Promise<"saved" | "conflict">;
} {
  const queryClient = useQueryClient();
  const { upload, discard } = useCoachFiles();
  /** Where a picture is stored: the same place on a second try. */
  const places = useRef(new WeakMap<Blob, string>());
  /** The certificates that were there before a new one was sent of which nobody knows whether it arrived. */
  const before = useRef<Set<string> | null>(null);

  return useMemo(() => {
    const key = CERTIFICATES_KEY(coachId);
    const show = async (change: (list: CoachCertificate[]) => CoachCertificate[]) => {
      await queryClient.cancelQueries({ queryKey: key });   // a read on its way may not know it yet
      queryClient.setQueryData<CoachCertificate[]>(key, (list = []) => change(list));
    };
    const put = (one: CoachCertificate) => show((list) => (list.some(({ id }) => id === one.id) ? list.map((old) => (old.id === one.id ? one : old)) : [...list, one]));
    const readAgain = async () => {
      const list = await readCertificates(coachId);
      await show(() => list);
      return list;
    };

    return {
      save: async ({ from, name, issuer, year, credential_id }, picture) => {
        const chosen = typeof picture === "object" ? picture : null;
        if (chosen && !places.current.has(chosen)) places.current.set(chosen, coachMediaPath(coachId, "certificate", crypto.randomUUID()));
        const path = chosen && places.current.get(chosen)!;
        const fresh = path ? [path] : [];
        const row = { name, issuer, year, credential_id, picture: path ?? (picture === "same" ? from?.picture ?? null : null) };
        const known = before.current ?? new Set((queryClient.getQueryData<CoachCertificate[]>(key) ?? []).map(({ id }) => id));
        /** What this save has stored, if it has. */
        const mine = (list: CoachCertificate[]) => list.find((one) =>
          (from ? one.id === from.id && one.revision > from.revision : !known.has(one.id)) && (Object.keys(row) as (keyof typeof row)[]).every((column) => one[column] === row[column]));

        // An earlier try may have arrived after all, and a second one would add the certificate twice.
        let stored = !from && before.current ? mine(await readAgain()) : undefined;
        if (!stored) {
          if (path && chosen) await upload([{ path, picture: chosen }]);
          let lost: unknown = null;
          try {
            const { data, error } = await withinTime(LIMIT_MS, (signal) => (from
              ? supabase.from("coach_certificates").update(row).eq("id", from.id).eq("revision", from.revision).select(CERTIFICATE_COLUMNS).abortSignal(signal)
              : supabase.from("coach_certificates").insert({ coach_id: coachId, ...row }).select(CERTIFICATE_COLUMNS).abortSignal(signal)));
            if (error) throw error;
            stored = data[0] as unknown as CoachCertificate | undefined;
          } catch (error) {
            if (answered(error)) {
              await discard(fresh);
              await readAgain().catch(() => {});   // there may be twelve already
              throw error;
            }
            lost = error;   // it may have been saved all the same
            if (!from) before.current = known;
          }
          if (!stored) {
            // Until somebody has looked, the picture stays: a certificate may show it.
            const list = await readAgain();
            stored = mine(list);
            if (!stored && lost && (!from || list.some((one) => one.id === from.id && one.revision === from.revision))) throw lost;
          }
          if (!stored) {
            await discard(fresh);
            return "conflict";
          }
        }
        before.current = null;
        await put(stored);
        if (from?.picture && from.picture !== stored.picture) void discard([from.picture]);
        return "saved";
      },

      remove: async ({ id, picture }) => {
        let last = picture;
        try {
          const { data, error } = await withinTime(LIMIT_MS, (signal) => supabase.from("coach_certificates").delete().eq("id", id).select("picture").abortSignal(signal));
          if (error) throw error;
          last = (data[0] as { picture: string | null } | undefined)?.picture ?? picture;   // it may have got another one meanwhile
        } catch (error) {
          if (answered(error) || (await readAgain()).some((one) => one.id === id)) throw error;
        }
        await show((list) => list.filter((one) => one.id !== id));
        if (last) void discard([last]);
      },

      check: async ({ id, revision }, checked) => {
        try {
          const { data, error } = await withinTime(LIMIT_MS, (signal) => supabase.rpc("check_certificate", { p_id: id, p_checked: checked, p_revision: revision }).select(CERTIFICATE_COLUMNS).abortSignal(signal));
          if (error) throw error;
          await put((data as unknown as CoachCertificate[])[0]);
          return "saved";
        } catch (error) {
          const changed = (error as { code?: string }).code === "55000";
          if (answered(error) && !changed) throw error;
          const now = (await readAgain()).find((one) => one.id === id);
          if (changed || now?.revision !== revision) return "conflict";
          if ((now.checked_at !== null) === checked) return "saved";
          throw error;
        }
      },
    };
  }, [coachId, discard, queryClient, upload]);
}
