import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useRef, useState, type ReactNode, type RefObject } from 'react';
import { Linking, Pressable, StyleSheet, useWindowDimensions, View, type ViewStyle } from 'react-native';
import Animated from 'react-native-reanimated';

import { Icon, Surface, Text, useDesignTheme } from '@/design';
import type { PhotoUrl } from '@/features/photos/signPhotos';
import { useMotion } from '@/theme';
import { designFonts, designMotion, designPhoto, designRadius } from '@/theme/tokens';
import type { CoachView, ProfilePart, ShownCertificate } from '../../../../shared/coach-profile';
import { CopyValue } from './CopyValue';

type Of<Kind extends ProfilePart['kind']> = Extract<ProfilePart, { kind: Kind }>;
/** undefined while it is on its way, null when it can't be had. */
type Photo = PhotoUrl | null | undefined;
type OpenCertificate = (certificate: ShownCertificate, from: RefObject<View | null>) => void;

/** The one space between all parts; no part has any above or below it. */
const GAP = 24;
/** Between a line and what it belongs to. */
const CLOSE = 12;
const LINE = { fontSize: 14, lineHeight: 20 } as const;
const READING = { fontSize: 16, lineHeight: 24 } as const;
const CARD = { paddingHorizontal: 14 } as const;
/** How much larger the client has the text; `Text` stops at 1.6. */
const useTextScale = () => Math.min(useWindowDimensions().fontScale, 1.6);

/** What the coach filled in, in its order. Which parts there are was decided by `coachView`; nothing here asks again. */
export function CoachProfileView({ view, photo, arrive, onCertificate }: {
  view: CoachView; photo: Photo;
  /** The parts come one after the other: the first time only. */
  arrive: boolean;
  onCertificate: OpenCertificate;
}) {
  const { reduced } = useMotion();
  // The seal belongs to the photo above it, and the last line to the button above it.
  const blocks: { key: string; parts: ProfilePart[] }[] = [];
  for (const part of view.parts) {
    const last = blocks.at(-1);
    if (last && (part.kind === 'checked' || (part.kind === 'since' && last.key === 'whatsapp'))) last.parts.push(part);
    else blocks.push({ key: part.kind, parts: [part] });
  }
  return (
    <View testID="coach-profile" style={{ gap: GAP }}>
      {blocks.map(({ key, parts }, order) => (
        <Animated.View key={key} style={[{ gap: CLOSE }, arrive && !reduced && order > 0 ? arriving(order) : null]}>
          {parts.map((part) => <Part key={part.kind} part={part} photo={photo} onCertificate={onCertificate} />)}
        </Animated.View>
      ))}
    </View>
  );
}

const RISE = { from: { opacity: 0, transform: [{ translateY: 8 }] }, to: { opacity: 1, transform: [{ translateY: 0 }] } };
const arriving = (order: number) => ({
  animationName: RISE, animationDuration: designMotion.duration.questionIn, animationDelay: 100 + 40 * order, animationFillMode: 'backwards', animationTimingFunction: designMotion.easing,
}) as unknown as ViewStyle;

function Part({ part, photo, onCertificate }: { part: ProfilePart; photo: Photo; onCertificate: OpenCertificate }) {
  switch (part.kind) {
    case 'top': return <Top part={part} photo={photo} />;
    case 'checked': return <Checked>Credentials checked by Dawnage</Checked>;
    case 'facts': return <Facts tiles={part.tiles} />;
    case 'fact': return <Text style={READING}>{part.text}</Text>;
    case 'specialties': return <Section title="Specialties"><Chips items={part.items} /></Section>;
    case 'about': return <Section title="About"><About text={part.text} /></Section>;
    case 'approach': return <Section title="How I coach"><Lines lines={part.lines} /></Section>;
    case 'certificates': return <Section title="Certifications"><Certificates items={part.items} onOpen={onCertificate} /></Section>;
    case 'achievements': return <Section title="Achievements"><Achievements dated={part.dated} undated={part.undated} /></Section>;
    case 'practical':
      return (
        <Surface variant="raised" radius="list" style={{ padding: 16, gap: 16 }}>
          {part.languages.length ? <Section title="Languages" gap={4}><Text style={LINE}>{part.languages.join(' · ')}</Text></Section> : null}
          {part.availability ? <Section title="Availability" gap={4}><Text style={LINE}>{part.availability}</Text></Section> : null}
        </Surface>
      );
    case 'whatsapp': return <WhatsApp url={part.url} />;
    case 'since': return <Text tone="muted" style={[LINE, { textAlign: 'center' }]}>{part.text}</Text>;
  }
}

function Section({ title, gap = 10, children }: { title: string; gap?: number; children: ReactNode }) {
  return <View style={{ gap }}><Text variant="kicker" tone="muted" accessibilityRole="header">{title}</Text>{children}</View>;
}

/** A line with the seal before it. */
export function Checked({ children }: { children: string }) {
  const { colors } = useDesignTheme();
  return <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><Icon name="seal" size={18} color={colors.brandInk} /><Text tone="muted" style={[LINE, { flex: 1, minWidth: 0 }]}>{children}</Text></View>;
}

const FADE = 96;
/** The photo with name and title on it. While it loads they stand in the same place on a quiet surface; without one they are all there is. */
function Top({ part, photo }: { part: Of<'top'>; photo: Photo }) {
  const { colors } = useDesignTheme();
  const { reduced } = useMotion();
  const [loaded, setLoaded] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [behind, setBehind] = useState(2 * FADE);
  const without = !part.photo || photo === null || (photo !== undefined && failed === photo.url);
  const there = !without && photo !== undefined && loaded === photo.cacheKey;
  const words = (
    <>
      <Text variant="question" accessibilityRole="header" style={{ fontFamily: designFonts.semiBold, color: there ? designPhoto.onPhoto : colors.ink }}>{part.name}</Text>
      {part.title ? <Text style={[LINE, { marginTop: 4, color: there ? designPhoto.onPhoto : colors.muted }]}>{part.title}</Text> : null}
    </>
  );
  if (without) return <View>{words}</View>;
  return (
    <View testID="coach-photo" style={{ flexDirection: 'row', borderRadius: 28, overflow: 'hidden', backgroundColor: colors.sunken }}>
      {photo && part.photo ? (
        <Image source={{ uri: photo.url, cacheKey: photo.cacheKey }} cachePolicy="memory" contentFit="cover" contentPosition={{ left: `${part.photo.x * 100}%`, top: `${part.photo.y * 100}%` }}
          transition={reduced ? 0 : designMotion.duration.rise} alt="" onLoad={() => setLoaded(photo.cacheKey)} onError={() => setFailed(photo.url)} style={StyleSheet.absoluteFill} />
      ) : null}
      {/* As high as 4:5 asks for, and higher when a long name in large text needs it. */}
      <View style={{ width: 0, paddingTop: '125%' }} />
      <View style={{ flex: 1, minWidth: 0, justifyContent: 'flex-end' }}>
        <View style={{ paddingTop: FADE, paddingHorizontal: 20, paddingBottom: 20 }}>
          {/* Dark behind all of the words, however many lines they take, and fading only above them. */}
          {there ? (
            <LinearGradient colors={['transparent', designPhoto.fade, designPhoto.fadeEnd]} locations={[0, Math.min(FADE / behind, 0.9), 1]} pointerEvents="none"
              onLayout={(event) => setBehind(event.nativeEvent.layout.height || 2 * FADE)} style={StyleSheet.absoluteFill} />
          ) : null}
          {words}
        </View>
      </View>
    </View>
  );
}

function Facts({ tiles }: { tiles: Of<'facts'>['tiles'] }) {
  const scale = useTextScale();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
      {tiles.map((tile) => (
        <Surface key={tile.caption} testID="coach-fact" variant="sunken" accessible role="group" accessibilityLabel={tile.label}
          style={{ flexGrow: 1, flexBasis: 84 * scale, minHeight: 72, borderRadius: 18, paddingVertical: 8, paddingHorizontal: 4, alignItems: 'center', justifyContent: 'center', gap: 2 }}>
          <Text aria-hidden tone="muted" style={[LINE, { textAlign: 'center' }]}>{tile.caption}</Text>
          <Text aria-hidden variant="button" style={{ fontSize: 16, lineHeight: 22, textAlign: 'center' }}>{tile.value}</Text>
        </Surface>
      ))}
    </View>
  );
}

function Chips({ items }: { items: string[] }) {
  const { colors } = useDesignTheme();
  return (
    <View role="list" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
      {items.map((item) => <View key={item} role="listitem" style={{ maxWidth: '100%', borderRadius: 16, backgroundColor: colors.sunken, paddingVertical: 6, paddingHorizontal: 12 }}><Text style={LINE}>{item}</Text></View>)}
    </View>
  );
}

/** Five lines, and the rest behind "Read more", which is there only when there is a rest. */
function About({ text }: { text: string }) {
  const five = 5 * READING.lineHeight * useTextScale();
  const [open, setOpen] = useState(false);
  const [height, setHeight] = useState(0);
  // Half a line more is rounding, not a sixth line.
  const long = height > five + READING.lineHeight / 2;
  return (
    <View>
      {/* Not `numberOfLines`: its three dots would stand alone where the fifth line is an empty one. */}
      <View style={{ overflow: 'hidden', maxHeight: open ? undefined : five }}><Text onLayout={(event) => setHeight(event.nativeEvent.layout.height)} style={READING}>{text}</Text></View>
      {long ? (
        <Pressable onPress={() => setOpen(!open)} accessibilityRole="button" accessibilityLabel={open ? 'Read less' : 'Read more'} accessibilityState={{ expanded: open }}
          style={{ minHeight: 44, alignSelf: 'flex-start', justifyContent: 'center', paddingRight: 8, marginBottom: -12 }}>
          <Text variant="button" tone="brandInk">{open ? 'Read less' : 'Read more'}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

function Lines({ lines }: { lines: string[] }) {
  const { colors } = useDesignTheme();
  return (
    <Surface variant="raised" radius="list" role="list" style={CARD}>
      {lines.map((line, index) => (
        <View key={line} role="listitem" style={{ minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8, borderTopWidth: index ? 1 : 0, borderTopColor: colors.line }}>
          <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: colors.brand }} />
          <Text style={[LINE, { flex: 1, minWidth: 0 }]}>{line}</Text>
        </View>
      ))}
    </Surface>
  );
}

function Certificates({ items, onOpen }: { items: ShownCertificate[]; onOpen: OpenCertificate }) {
  const sealed = items.some((one) => one.checked !== null);
  return (
    <Surface variant="raised" radius="list" style={CARD}>
      {items.map((one, index) => <Certificate key={one.id} certificate={one} sealed={sealed} divider={index > 0} onOpen={onOpen} />)}
    </Surface>
  );
}

function Certificate({ certificate, sealed, divider, onOpen }: { certificate: ShownCertificate; sealed: boolean; divider: boolean; onOpen: OpenCertificate }) {
  const { colors } = useDesignTheme();
  const row = useRef<View>(null);
  const { name, detail, checked, opens } = certificate;
  const label = [name, detail, checked && 'checked by Dawnage'].filter(Boolean).join(', ');
  const style: ViewStyle = { minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, borderTopWidth: divider ? 1 : 0, borderTopColor: colors.line };
  const line = (
    <>
      {/* One that isn't checked keeps the room, so that all names begin in one line. */}
      {sealed ? <View style={{ width: 20 }}>{checked ? <Icon name="seal" size={20} color={colors.brandInk} /> : null}</View> : null}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text variant="button" style={LINE}>{name}</Text>
        {detail ? <Text tone="muted" style={LINE}>{detail}</Text> : null}
      </View>
    </>
  );
  if (!opens) return <View accessible role="group" accessibilityLabel={label} style={style}>{line}</View>;
  return (
    <Pressable ref={row} onPress={() => onOpen(certificate, row)} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => ({ ...style, opacity: pressed ? 0.7 : 1 })}>
      {line}
      <Icon name="arrow" size={16} color={colors.muted} />
    </Pressable>
  );
}

function Achievements({ dated, undated }: { dated: Of<'achievements'>['dated']; undated: string[] }) {
  const { colors } = useDesignTheme();
  const year = 40 * useTextScale();
  return (
    <View role="list" style={{ marginLeft: 3, borderLeftWidth: 1, borderLeftColor: colors.line }}>
      {[...dated, ...undated.map((text) => ({ year: null, text }))].map((one) => (
        <View key={`${one.year} ${one.text}`} testID="coach-achievement" role="listitem" accessible style={{ flexDirection: 'row', gap: 12, paddingVertical: 8, paddingLeft: 16 }}>
          <View style={{ position: 'absolute', left: -3.5, top: 15, width: 6, height: 6, borderRadius: 3, backgroundColor: colors.muted }} />
          {one.year === null ? null : <Text tone="muted" style={[LINE, { width: year }]}>{one.year}</Text>}
          <Text style={[LINE, { flex: 1, minWidth: 0 }]}>{one.text}</Text>
        </View>
      ))}
    </View>
  );
}

function WhatsApp({ url }: { url: string }) {
  const { colors } = useDesignTheme();
  const [refused, setRefused] = useState(false);
  return (
    <>
      <Pressable onPress={() => { Linking.openURL(url).then(() => setRefused(false), () => setRefused(true)); }} accessibilityRole="link" accessibilityLabel="Message on WhatsApp"
        style={({ pressed }) => ({ minHeight: 52, borderRadius: designRadius.pill, borderWidth: 1, borderColor: colors.ink, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9, paddingVertical: 8, paddingHorizontal: 16, opacity: pressed ? 0.7 : 1 })}>
        <Icon name="chat" size={20} />
        <Text variant="button" style={{ flexShrink: 1 }}>Message on WhatsApp</Text>
      </Pressable>
      {refused ? <CopyValue label="WhatsApp number" value={`+${url.slice(url.lastIndexOf('/') + 1)}`} action="Copy number" /> : null}
    </>
  );
}
