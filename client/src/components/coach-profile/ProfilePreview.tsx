import { useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { BadgeCheck, ChevronRight, MessageCircle } from "lucide-react";
import type { CoachView, ProfilePart, ShownCertificate } from "@shared/coach-profile";
import { facePosition } from "@/components/coach-profile/PhotoField";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { useCoachMedia } from "@/lib/coach-media";
import { cn } from "@/lib/utils";

/** The X of a dialog, as large as a finger needs it. */
export const LARGE_CLOSE = "[&>button]:right-2 [&>button]:top-2 [&>button]:grid [&>button]:h-11 [&>button]:w-11 [&>button]:place-items-center [&>button]:rounded-full";

const KICKER = "text-xs font-semibold uppercase leading-4 tracking-[0.13em] text-muted-foreground";
const CARD = "divide-y divide-border rounded-lg bg-card px-3.5 shadow-raised";

/** Opens a certificate; the focus goes back to what was pressed. */
type Open = (certificate: ShownCertificate, by: HTMLElement) => void;

export interface ProfilePreviewProps {
  /** Its pictures are addresses, not places in the store: they may not be stored yet. */
  view: CoachView;
  /** The coach looks at it, not an admin. */
  mine: boolean;
  /** The stored photo has no address yet. */
  waiting: boolean;
}

/** What the coach's clients see, in a phone: the line on Home, and what opens from it. After mobile/design-reference/figma-make-coach. */
export function ProfilePreview({ view, mine, waiting }: ProfilePreviewProps) {
  const [certificate, setCertificate] = useState<ShownCertificate | null>(null);
  const pressed = useRef<HTMLElement | null>(null);
  const open: Open = (one, by) => { pressed.current = by; setCertificate(one); };
  if (waiting) return <Skeleton className="h-96 w-full rounded-xl bg-secondary" />;
  // The page speaks here, not the app: a client never reads that something isn't there.
  if (!view.name) return <p className="text-sm text-muted-foreground">Clients see nothing while the account has no name.</p>;
  return (
    <>
      <div
        data-testid="phone" role="group" aria-label="A client's phone" tabIndex={0}
        className="min-h-0 w-full overflow-y-auto overscroll-contain border-capsule bg-background font-display text-foreground [overflow-wrap:anywhere] [scrollbar-width:thin] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ring max-sm:rounded-md sm:rounded-[36px] sm:border-8"
      >
        <div className="flex min-h-11 items-center justify-center gap-2 px-4 py-5 text-sm">
          {view.small ? <img src={view.small} alt="" className="h-8 w-8 shrink-0 rounded-full object-cover" /> : null}
          <p className="min-w-0"><span className="text-muted-foreground">Your coach</span> <span className="font-semibold">{view.name}</span></p>
          {view.opens ? <ChevronRight data-testid="home-arrow" className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden /> : null}
        </div>
        {view.opens ? (
          <div className="rounded-t-xl border-t border-border bg-background px-[18px] pb-7 pt-2 shadow-float">
            <div className="mx-auto h-1 w-8 rounded-full bg-muted-foreground/60" aria-hidden />
            <p className={cn(KICKER, "pb-4 pt-3")}>Your coach</p>
            <div data-testid="profile-parts" className="grid grid-cols-[minmax(0,1fr)] gap-6">{blocksOf(view.parts, open)}</div>
          </div>
        ) : null}
      </div>
      {view.opens ? null : <p className="text-sm text-muted-foreground">With only {mine ? "your" : "the"} name there is nothing more to open.</p>}
      <CertificateView certificate={certificate} onClose={() => setCertificate(null)} onClosed={() => pressed.current?.focus()} />
    </>
  );
}

/** The parts with the same space between them. The seal belongs to the photo above it, and the last line to the button above it. */
function blocksOf(parts: ProfilePart[], open: Open): ReactNode[] {
  const blocks: { key: string; parts: ProfilePart[] }[] = [];
  for (const part of parts) {
    const last = blocks[blocks.length - 1];
    if (part.kind === "checked" || (part.kind === "since" && last?.key === "whatsapp")) last.parts.push(part);
    else blocks.push({ key: part.kind, parts: [part] });
  }
  return blocks.map((block) => <div key={block.key} className="space-y-3">{block.parts.map((part) => <Part key={part.kind} part={part} open={open} />)}</div>);
}

function Part({ part, open }: { part: ProfilePart; open: Open }) {
  switch (part.kind) {
    case "top": return <Top {...part} />;
    case "checked":
      return <p className="flex items-center gap-2 text-sm text-muted-foreground"><BadgeCheck className="h-[18px] w-[18px] shrink-0 text-brand-ink" aria-hidden />Credentials checked by Dawnage</p>;
    case "facts":
      return (
        <ul className={cn("grid gap-1.5", part.tiles.length === 3 ? "grid-cols-3" : "grid-cols-2")}>
          {part.tiles.map((tile) => (
            <li key={tile.caption} className="flex min-h-[72px] min-w-0 flex-col items-center justify-center gap-0.5 rounded-md bg-sunken px-1 py-2 text-center shadow-sunken">
              <span className="sr-only">{tile.label}</span>
              <span className="text-sm leading-tight text-muted-foreground" aria-hidden>{tile.caption}</span>
              <span className="font-semibold tracking-tight" aria-hidden>{tile.value}</span>
            </li>
          ))}
        </ul>
      );
    case "fact": return <p>{part.text}</p>;
    case "specialties":
      return <Section title="Specialties"><ul className="flex flex-wrap gap-1.5">{part.items.map((item) => <li key={item} className="max-w-full rounded-xl bg-sunken px-3 py-1.5 text-sm">{item}</li>)}</ul></Section>;
    case "about": return <Section title="About"><About text={part.text} /></Section>;
    case "approach":
      return (
        <Section title="How I coach">
          <ul className={CARD}>
            {part.lines.map((line) => (
              <li key={line} className="flex min-h-[52px] items-center gap-3 py-2 text-sm"><span className="h-1.5 w-1.5 shrink-0 rounded-full bg-brand" aria-hidden /><span className="min-w-0">{line}</span></li>
            ))}
          </ul>
        </Section>
      );
    case "certificates": return <Section title="Certifications"><Certificates items={part.items} open={open} /></Section>;
    case "achievements":
      return (
        <Section title="Achievements">
          <ul className="ml-1 border-l border-border text-sm">
            {part.dated.map(({ year, text }) => <Achievement key={`${year} ${text}`}><span className="w-10 shrink-0 tabular-nums text-muted-foreground">{year}</span><span className="min-w-0">{text}</span></Achievement>)}
            {part.undated.map((text) => <Achievement key={text}><span className="min-w-0">{text}</span></Achievement>)}
          </ul>
        </Section>
      );
    case "practical":
      return (
        <div className="space-y-4 rounded-lg bg-card p-4 shadow-raised">
          {part.languages.length ? <Section title="Languages" close><p className="text-sm">{part.languages.join(" · ")}</p></Section> : null}
          {part.availability ? <Section title="Availability" close><p className="text-sm">{part.availability}</p></Section> : null}
        </div>
      );
    case "whatsapp":
      return <p className="flex min-h-[52px] items-center justify-center gap-2 rounded-full border border-foreground px-3 text-sm font-semibold"><MessageCircle className="h-5 w-5 shrink-0" aria-hidden />Message on WhatsApp</p>;
    case "since": return <p className="text-center text-sm text-muted-foreground">{part.text}</p>;
  }
}

function Section({ title, close = false, children }: { title: string; close?: boolean; children: ReactNode }) {
  return <section><h4 className={cn(KICKER, close ? "mb-1" : "mb-2.5")}>{title}</h4>{children}</section>;
}

function Achievement({ children }: { children: ReactNode }) {
  return <li className="relative flex gap-3 py-2 pl-4"><span className="absolute -left-[3.5px] top-[15px] h-1.5 w-1.5 rounded-full bg-muted-foreground" aria-hidden />{children}</li>;
}

function Top({ name, title, photo }: Extract<ProfilePart, { kind: "top" }>) {
  const words = (
    <>
      <h3 className="text-[28px] font-semibold leading-tight tracking-[-0.03em]">{name}</h3>
      {title ? <p className={cn("mt-1 text-sm", !photo && "text-muted-foreground")}>{title}</p> : null}
    </>
  );
  if (!photo) return <div>{words}</div>;
  return (
    <div className="relative flex aspect-[4/5] flex-col justify-end overflow-hidden rounded-xl">
      <img src={photo.path} alt="" style={{ objectPosition: facePosition(photo) }} className="absolute inset-0 h-full w-full object-cover" />
      {/* Dark behind all of the words, however many lines they take, and fading only above them: they are read on a white photo too. */}
      <div
        className="relative px-5 pb-5 pt-24 text-primary-foreground"
        style={{ backgroundImage: "linear-gradient(to top, hsl(var(--scrim) / 0.9), hsl(var(--scrim) / 0.68) calc(100% - 6rem), transparent)" }}
      >
        {words}
      </div>
    </div>
  );
}

/** Five lines, and the rest behind "Read more", which is there only when there is a rest. */
function About({ text }: { text: string }) {
  const id = useId();
  const words = useRef<HTMLParagraphElement>(null);
  const [open, setOpen] = useState(false);
  const [long, setLong] = useState(false);
  const [most, setMost] = useState<number>();
  useLayoutEffect(() => {
    const node = words.current;
    if (!node) return;
    const measure = () => {
      const five = 5 * parseFloat(getComputedStyle(node).lineHeight);
      setMost(five);
      setLong(node.scrollHeight > five + 1);
    };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(node);
    return () => watch.disconnect();
  }, [text]);
  return (
    <>
      {/* Not line-clamp: its three dots would stand alone where the fifth line is an empty one. */}
      <p ref={words} id={id} style={open ? undefined : { maxHeight: most }} className="overflow-hidden whitespace-pre-line leading-6">{text}</p>
      {long ? <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)} className="-mb-2 min-h-11 rounded-sm pr-2 text-sm font-semibold text-brand-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">{open ? "Read less" : "Read more"}</button> : null}
    </>
  );
}

function Certificates({ items, open }: { items: ShownCertificate[]; open: Open }) {
  const sealed = items.some((one) => one.checked);
  return (
    <ul className={CARD}>
      {items.map((one) => {
        const line = (
          <>
            {one.checked ? <BadgeCheck role="img" aria-label="Checked by Dawnage" className="h-5 w-5 shrink-0 text-brand-ink" /> : sealed ? <span className="w-5 shrink-0" /> : null}
            <span className="min-w-0 flex-1"><span className="block text-sm font-semibold">{one.name}</span>{one.detail ? <span className="block text-sm text-muted-foreground">{one.detail}</span> : null}</span>
          </>
        );
        const row = "flex min-h-[64px] w-full items-center gap-2.5 py-2 text-left";
        return (
          <li key={one.id}>
            {one.opens
              ? <button type="button" aria-haspopup="dialog" onClick={(event) => open(one, event.currentTarget)} className={cn(row, "rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring")}>{line}<ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden /></button>
              : <div className={row}>{line}</div>}
          </li>
        );
      })}
    </ul>
  );
}

/** A certificate as a client opens it: only what is there. */
function CertificateView({ certificate, onClose, onClosed }: { certificate: ShownCertificate | null; onClose: () => void; onClosed: () => void }) {
  // Its words stay while the dialog fades out.
  const last = useRef(certificate);
  if (certificate) last.current = certificate;
  const shown = last.current;
  const [broken, setBroken] = useState<string | null>(null);
  const picture = certificate?.picture ?? null;
  const url = useCoachMedia(picture ? [picture] : []).get(picture ?? "");
  return (
    <Dialog open={!!certificate} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent aria-describedby={undefined} onCloseAutoFocus={(event) => { event.preventDefault(); onClosed(); }} className={cn("max-h-[90dvh] w-[calc(100%-2rem)] max-w-[390px] grid-cols-[minmax(0,1fr)] overflow-y-auto rounded-xl p-5 pt-14 font-display [overflow-wrap:anywhere]", LARGE_CLOSE)}>
        {picture && url !== "" && broken !== picture ? (
          url ? <img src={url} alt={`${shown?.name}, certificate`} onError={() => setBroken(picture)} className="max-h-[50dvh] w-full rounded-lg bg-sunken object-contain" />
            : <Skeleton className="h-56 w-full rounded-lg bg-secondary" />
        ) : null}
        <div>
          <DialogTitle className="text-xl leading-snug">{shown?.name}</DialogTitle>
          {shown?.detail ? <DialogDescription className="mt-1">{shown.detail}</DialogDescription> : null}
        </div>
        {shown?.credentialId ? <div className="rounded-md bg-sunken px-3.5 py-2.5 shadow-sunken"><p className="text-sm text-muted-foreground">Credential ID</p><p className="font-semibold">{shown.credentialId}</p></div> : null}
        {shown?.checked ? <p className="flex items-center gap-2 text-sm text-muted-foreground"><BadgeCheck className="h-5 w-5 shrink-0 text-brand-ink" aria-hidden />Checked by Dawnage on {shown.checked}</p> : null}
      </DialogContent>
    </Dialog>
  );
}
