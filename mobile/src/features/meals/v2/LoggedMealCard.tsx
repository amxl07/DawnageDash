import { Image } from 'expo-image';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { Platform, Pressable, View } from 'react-native';

import { Icon, Surface, Text, useDesignTheme } from '@/design';
import { LINE, RunButton, RunChip } from '@/features/running/v2/parts';
import { focusHeader } from '@/lib/focusHeader';
import { useAppOffline } from '@/lib/offline-state';
import type { MealPhoto } from '../useMealPhotos';
import type { ShownMeal } from '../useMeals';
import type { MealCardProps } from './MealCard';
import { coachWords, foodsLine, kcalWords, loggedLabel, mealName, PAGE_WAITS, PHOTO_DELETED, PHOTO_GONE, PHOTO_UNAVAILABLE, planLines, REFUSED, standingWords, WAITS } from './meal-words';

export const SIDE = 14;
export const NAME = { fontSize: 16, lineHeight: 22 } as const;
/** A finger that taps twice does it well within this. */
export const SECOND_TAP = 600;
/** Online a meal is sent in less than this, and words that come and go would only flicker. */
const SOON = 1500;

/** `next`: the meal that comes now. A line around it, and nothing that moves. */
export function Card({ next = false, children }: { next?: boolean; children: ReactNode }) {
  const { colors, shadow } = useDesignTheme();
  return <Surface variant="raised" radius="list" style={[{ marginBottom: 10 }, next ? { boxShadow: `0 0 0 1px ${colors.brand}, ${shadow.raised}` } : null]}>{children}</Surface>;
}

/** The name of a meal, and what the plan says of it. `eaten`: the calories are those of the meal itself. `isCut`: a tap shows all of the line. */
export function Head({ name, calories, eaten = false, line, isCut = true, accessory }: { name: string; calories: string | null; eaten?: boolean; line?: string; isCut?: boolean; accessory?: ReactNode }) {
  return (
    <>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <View style={{ flex: 1, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between', columnGap: 10 }}>
          <Text variant="button" style={NAME}>{name}</Text>
          {calories ? <Text variant={eaten ? 'button' : 'body'} tone={eaten ? 'ink' : 'muted'} style={LINE}>{calories}</Text> : null}
        </View>
        {accessory}
      </View>
      {line ? <Text tone="muted" numberOfLines={isCut ? 1 : undefined} style={{ ...LINE, marginTop: 1 }}>{line}</Text> : null}
    </>
  );
}

/** A meal that is logged: what was eaten beside the plan, what the coach said, and what is still to be done about it. `justNow`: it was answered here a moment ago. */
export function LoggedMealCard({ day: { answer }, log, photo, coach, justNow, onOpen, onSendAgain, onRetryPhoto }: MealCardProps & { log: ShownMeal; justNow: RefObject<boolean> }) {
  const { colors } = useDesignTheme();
  const button = useRef<View>(null);
  const [broken, setBroken] = useState<string | null>(null);
  // The button that was tapped is gone, so a screen reader and a keyboard go on from the meal that stands in its place. The key that is pressed twice doesn't open it.
  useLayoutEffect(() => {
    if (!justNow.current) return;
    focusHeader(button.current);
    const timer = setTimeout(() => { justNow.current = false; }, SECOND_TAP);
    return () => clearTimeout(timer);
  }, [justNow]);

  const name = mealName(log.meal_type);
  const standing = standingWords(log);
  const said = coachWords(answer, coach);
  const eaten = log.status === 'other' ? kcalWords(log.calories) : null;
  const foods = log.status === 'other' ? foodsLine(log.items) : null;
  const url = photo.kind === 'there' && photo.url !== broken ? photo.url : undefined;
  const isMissing = photo.kind === 'unavailable' || (photo.kind === 'there' && !url);
  return (
    <Card>
      <Pressable ref={button} onPress={() => { if (!justNow.current) onOpen(); }} accessibilityRole="button" accessibilityLabel={loggedLabel(log, said?.spoken ?? null)}
        style={({ pressed }) => ({ paddingVertical: 12, paddingHorizontal: SIDE, opacity: pressed ? 0.7 : 1 })}>
        {/* Without a plan there is nothing above a line to compare with what is below it. */}
        {log.planned ? <Head name={name} calories={kcalWords(log.planned.calories)} line={planLines(log.planned)[0]} /> : <Head name={name} calories={eaten} eaten />}
        <View style={[{ flexDirection: 'row', alignItems: 'center', gap: 12 }, log.planned ? { borderTopWidth: 1, borderTopColor: colors.line, marginTop: 9, paddingTop: 9 } : { marginTop: 4 }]}>
          {photo.kind === 'none' || photo.kind === 'deleted' ? null : (
            <View style={{ width: 44, height: 44, borderRadius: 12, overflow: 'hidden', backgroundColor: colors.sunken, alignItems: 'center', justifyContent: 'center', alignSelf: 'flex-start' }}>
              {url ? <Image testID="meal-photo" source={{ uri: url, cacheKey: photo.waits ? url : log.photo ?? url }} cachePolicy="memory" contentFit="cover" alt="" onError={() => setBroken(url)} style={{ width: 44, height: 44 }} /> : null}
              {isMissing ? <Icon name="camera" size={18} color={colors.muted} /> : null}
            </View>
          )}
          <View style={{ flex: 1, gap: 3 }}>
            {standing ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', alignContent: 'center', columnGap: 8, rowGap: 3, minHeight: 24 }}>
                <Standing {...standing} answered={log.status !== 'other'} skipped={log.status === 'skipped'} />
                {eaten ? <Text variant="button" style={LINE}>{eaten}</Text> : null}
              </View>
            ) : null}
            {foods ? <Text numberOfLines={1} style={LINE}>{foods}</Text> : null}
            {said ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <View style={{ flexShrink: 0 }}><Icon name={said.icon} size={14} color={colors.muted} /></View>
                <Text tone="muted" numberOfLines={1} style={{ ...LINE, flexShrink: 1 }}>{said.text}</Text>
              </View>
            ) : null}
          </View>
          <Icon name="arrow" size={15} color={colors.muted} />
        </View>
      </Pressable>
      <Notices log={log} name={name} photo={photo} isMissing={isMissing} onOpen={onOpen} onSendAgain={onSendAgain} onRetryPhoto={() => { setBroken(null); onRetryPhoto(); }} />
    </Card>
  );
}

/** One tap was the whole answer: a sign and a word. What was eaten instead is compared with the plan, so that stands apart as a chip. */
function Standing({ label, tone, answered, skipped }: { label: string; tone: 'success' | 'muted'; answered: boolean; skipped: boolean }) {
  const { colors } = useDesignTheme();
  if (!answered) return <RunChip label={label} tone={tone} />;
  const color = tone === 'success' ? colors.success : colors.muted;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      <Icon name={skipped ? 'minus' : 'check'} size={16} color={color} />
      <Text variant="button" style={{ ...LINE, color }}>{label}</Text>
    </View>
  );
}

/** A meal that isn't sent yet says so, once it is clear that it will take longer than a moment. */
function useStillWaits(waits: boolean): boolean {
  const offline = useAppOffline();
  const [late, setLate] = useState(false);
  useEffect(() => {
    if (!waits) return;
    const timer = setTimeout(() => setLate(true), SOON);
    return () => { clearTimeout(timer); setLate(false); };
  }, [waits]);
  return waits && (offline || late);
}

/** Where the meal and its photo are, when that isn't simply with the coach. Below the meal: a button can't hold another one. */
function Notices({ log, name, photo, isMissing, onOpen, onSendAgain, onRetryPhoto }: {
  log: ShownMeal; name: string; photo: MealPhoto; isMissing: boolean; onOpen: () => void; onSendAgain: () => void; onRetryPhoto: () => void;
}) {
  const waits = log.delivery === 'queued';
  const stillWaits = useStillWaits(waits);
  // A browser forgets the photo with its page, so nothing may say there that the meal is safe.
  const pageWaits = waits && photo.waits === true && Platform.OS === 'web';
  const notices: { words: string; stopped?: true; action?: { label: string; about: string; onPress: () => void } }[] = [];
  if (pageWaits) notices.push({ words: PAGE_WAITS });
  else if (stillWaits) notices.push({ words: WAITS });
  if (log.photoGone) notices.push({ words: PHOTO_GONE, stopped: true, action: { label: 'Open meal', about: name, onPress: onOpen } });
  else if (log.delivery === 'blocked') notices.push({ words: REFUSED, stopped: true, action: { label: 'Try again', about: name, onPress: onSendAgain } });
  if (photo.kind === 'deleted') notices.push({ words: PHOTO_DELETED });
  else if (isMissing && !log.photoGone) notices.push({ words: PHOTO_UNAVAILABLE, action: { label: 'Try again', about: `photo of ${name}`, onPress: onRetryPhoto } });
  if (!notices.length) return null;
  return (
    <View style={{ paddingHorizontal: SIDE, marginTop: -6, paddingBottom: notices.at(-1)?.action ? 2 : 12 }}>
      {notices.map(({ words, stopped, action }) => (
        <View key={words} style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: 8 }}>
          <Text tone={stopped ? 'ink' : 'muted'} accessibilityLiveRegion="polite" style={{ ...LINE, flexShrink: 1 }}>{words}</Text>
          {/* Its words end where the others do, also on a line of their own; what can be tapped goes a little further. */}
          {action ? <View style={{ marginLeft: 'auto', marginRight: -7 }}><RunButton {...action} /></View> : null}
        </View>
      ))}
    </View>
  );
}
