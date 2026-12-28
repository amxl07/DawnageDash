/** What is typed into the form of a coach's profile, what of it is stored, and what is wrong with it. Pure, so it can be unit-tested without the app. */
import { LIMITS, phoneNumber, textLength, tidyAchievements, tidyLines, tidyText, type Achievement, type CoachCertificate, type CoachProfile } from "@shared/coach-profile";

/** One line of a list. Its id stays while it is typed into. */
export interface Line { id: string; text: string; /** Only an achievement has one. */ year?: string }
export interface ProfileText {
  title: string; about: string; coachingSince: string; clients: string; replyHours: string; sinceMonth: string; sinceYear: string;
  specialties: Line[]; approach: Line[]; achievements: Line[]; languages: Line[]; availability: string; whatsapp: string;
}
/** The words and numbers of a profile, without its photo. */
export type ProfileContent = Omit<CoachProfile, "coach_id" | "photo" | "photo_small" | "face_x" | "face_y" | "revision">;

export function textOf(profile: CoachProfile | null, newId: () => string): ProfileText {
  // A list always has a line to type into.
  const lines = (items: string[] = []): Line[] => (items.length ? items : [""]).map((text) => ({ id: newId(), text }));
  const [year, month] = profile?.with_dawnage_since?.split("-") ?? ["", ""];
  const achievements: Achievement[] = profile?.achievements.length ? profile.achievements : [{ year: null, text: "" }];
  return {
    title: profile?.title ?? "", about: profile?.about ?? "", coachingSince: String(profile?.coaching_since ?? ""), clients: String(profile?.clients_coached ?? ""),
    replyHours: String(profile?.reply_hours ?? ""), sinceMonth: month && String(Number(month)), sinceYear: year,
    specialties: lines(profile?.specialties), approach: lines(profile?.approach), languages: lines(profile?.languages),
    achievements: achievements.map((one) => ({ id: newId(), text: one.text, year: String(one.year ?? "") })),
    availability: profile?.availability ?? "", whatsapp: profile?.whatsapp ?? "",
  };
}

const whole = (text: string, from: number, to: number): number | null => (/^\d+$/.test(text) && Number(text) >= from && Number(text) <= to ? Number(text) : null);
const yearOf = (text: string, thisYear: number) => whole(text.trim(), 1950, thisYear);
/** "1,240+" and "1 240" are 1240. */
const clientsOf = (text: string) => whole(text.replace(/[\s,]/g, "").replace(/(\d)\+$/, "$1"), 1, 99_999);

/** What Save stores. Only for a text without problems: what can't be read is left out. */
export function contentOf(text: ProfileText): ProfileContent {
  const texts = (lines: Line[]) => tidyLines(lines.map((line) => line.text));
  return {
    title: tidyText(text.title),
    coaching_since: yearOf(text.coachingSince, 2099),
    clients_coached: clientsOf(text.clients),
    reply_hours: Number(text.replyHours) || null,
    specialties: texts(text.specialties),
    about: tidyText(text.about),
    approach: texts(text.approach),
    achievements: tidyAchievements(text.achievements.map((line) => ({ year: yearOf(line.year ?? "", 2099), text: line.text }))),
    languages: texts(text.languages),
    availability: tidyText(text.availability),
    whatsapp: phoneNumber(text.whatsapp),
    with_dawnage_since: text.sinceMonth && text.sinceYear ? `${text.sinceYear}-${text.sinceMonth.padStart(2, "0")}-01` : null,
  };
}

/** Whether both store the same, and nothing typed would be lost by going from one to the other. */
export function sameText(a: ProfileText, b: ProfileText): boolean {
  const left = (text: ProfileText) => {
    const { achievements, coachingSince, clients, whatsapp, sinceMonth, sinceYear } = text;
    const content = contentOf(text);
    return JSON.stringify([
      content, sinceMonth, sinceYear,
      content.coaching_since ?? tidyText(coachingSince), content.clients_coached ?? tidyText(clients), content.whatsapp ?? tidyText(whatsapp),
      achievements.filter((line) => yearOf(line.year ?? "", 2099) === null || tidyText(line.text) === null).map((line) => [tidyText(line.year ?? ""), tidyText(line.text)]).filter(([year]) => year !== null),
    ]);
  };
  return left(a) === left(b);
}

export interface ProfileProblem {
  /** The name of the field, or a line's id, or that with "-year". */
  field: string;
  message: string;
  /** Said while it is typed. The others only once somebody wants to save: what isn't finished isn't wrong yet. */
  live: boolean;
}

const characters = (n: number) => `${n} ${n === 1 ? "character" : "characters"}`;
const lengthOf = (text: string) => textLength(tidyText(text) ?? "");
/** "6 characters left", once a text comes near its limit. */
export function nearLimit(text: string, most: number): string | null {
  const left = most - lengthOf(text);
  return left >= 0 && left <= Math.max(5, Math.ceil(most / 10)) ? `${characters(left)} left` : null;
}

const given = (typed: string) => tidyText(typed) !== null;
const aYearTo = (thisYear: number) => `Give a year from 1950 to ${thisYear}`;
/** The problems that are found, one by one. */
function collect() {
  const found: ProfileProblem[] = [];
  return {
    found,
    later: (field: string, message: string) => { found.push({ field, message, live: false }); },
    fits: (field: string, typed: string, most: number) => {
      const over = lengthOf(typed) - most;
      if (over > 0) found.push({ field, message: `${characters(over)} too many`, live: true });
    },
  };
}

export function problemsOf(text: ProfileText, thisYear: number): ProfileProblem[] {
  const { found, later, fits } = collect();
  const aYear = aYearTo(thisYear);

  fits("title", text.title, LIMITS.title);
  fits("about", text.about, LIMITS.about);
  if (given(text.coachingSince) && yearOf(text.coachingSince, thisYear) === null) later("coachingSince", aYear);
  if (given(text.clients) && clientsOf(text.clients) === null) later("clients", "Give a whole number from 1 to 99,999");
  if (text.sinceYear && !text.sinceMonth) later("sinceMonth", "Choose the month too");
  if (text.sinceMonth && !text.sinceYear) later("sinceYear", "Choose the year too");
  for (const [name, longest] of [["specialties", LIMITS.specialties[1]], ["approach", LIMITS.approach[1]], ["achievements", LIMITS.achievements[1]], ["languages", LIMITS.languages[1]]] as const) {
    for (const line of text[name]) {
      fits(line.id, line.text, longest);
      if (!line.year || !given(line.year)) continue;
      if (!given(line.text)) later(line.id, "Say what it was");
      if (yearOf(line.year, thisYear) === null) later(`${line.id}-year`, aYear);
    }
  }
  fits("availability", text.availability, LIMITS.availability);
  if (given(text.whatsapp) && phoneNumber(text.whatsapp) === null) later("whatsapp", "Start with + and the country code");
  return found;
}

// ---------------------------------------------------------------- a certificate

export interface CertificateText { name: string; issuer: string; year: string; credentialId: string }
/** The words of a certificate, without its picture. */
export type CertificateContent = Pick<CoachCertificate, "name" | "issuer" | "year" | "credential_id">;

export const certificateTextOf = (certificate: CoachCertificate | null): CertificateText =>
  ({ name: certificate?.name ?? "", issuer: certificate?.issuer ?? "", year: String(certificate?.year ?? ""), credentialId: certificate?.credential_id ?? "" });

export const certificateContentOf = (text: CertificateText): CertificateContent =>
  ({ name: tidyText(text.name) ?? "", issuer: tidyText(text.issuer), year: yearOf(text.year, 2099), credential_id: tidyText(text.credentialId) });

/** `field` is the name of the field. */
export function certificateProblemsOf(text: CertificateText, thisYear: number): ProfileProblem[] {
  const { found, later, fits } = collect();
  if (!given(text.name)) later("name", "Give the certificate a name");
  fits("name", text.name, LIMITS.certificate);
  fits("issuer", text.issuer, LIMITS.issuer);
  if (given(text.year) && yearOf(text.year, thisYear) === null) later("year", aYearTo(thisYear));
  fits("credentialId", text.credentialId, LIMITS.credentialId);
  return found;
}
