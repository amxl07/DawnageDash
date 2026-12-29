import { useEffect, useRef, useState, type Ref, type RefObject } from 'react';
import { Alert, Pressable, View } from 'react-native';

import { DesignSheet, Icon, PillButton, Text, useDesignTheme, type IconName } from '@/design';
import { CoachAvatar } from '@/features/coach/CoachAvatar';
import { CardTitle, LINE } from '@/features/running/v2/parts';
import * as Haptics from '@/lib/haptics';
import { designRadius } from '@/theme/tokens';
import { eatenAmounts, isTyped, type EatenFood } from '../../../../../shared/meal-log';
import { amountLabel } from '../../../../../shared/nutrition/describe';
import { dropUnsavedPhoto, type MealPlace } from '../mealDraft';
import { keepMeal, removeMeal } from '../mealOutbox';
import type { MealInput } from '../persistMeal';
import { useChoosePhoto } from '../useChoosePhoto';
import type { MealPhoto } from '../useMealPhotos';
import { inputOf, type MealAnswer, type ShownMeal } from '../useMeals';
import { Answers } from './Answers';
import { Card, Notices, SIDE, Standing } from './LoggedMealCard';
import { MealPicture, useDrawnPhoto } from './MealPicture';
import { amountsWords, ANSWERED, CHANGED_ELSEWHERE, COACH_WILL_SEE, fromCoach, kcalWords, mealName, NOT_SAVED, NOT_TAKEN_BACK, PHOTO_NOT_ADDED, planLines, standingWords } from './meal-words';
import { NoteField } from './NoteField';

/** What is taken back is on the phone before it is sent, so on a weak signal the client needn't wait for the answer. */
const LONGEST_WAIT = 4000;
export type LoggedMealProps = {
  place: MealPlace; log: ShownMeal; answer: MealAnswer | null; coach: string | null; photo: MealPhoto; onRetryPhoto: () => void;
  /** To say what was eaten instead. */
  onEdit: () => void;
  /** From here on it may be gone; with `stays` it turned out that it doesn't go. */
  onTakingBack: (log: ShownMeal, stays: boolean) => void;
  onBack: () => void;
};

/** A meal that is logged: what was eaten beside the plan, what the coach said, and what can still be done about it. */
export function LoggedMeal({ place, log, answer, coach, photo, onRetryPhoto, onEdit, onTakingBack, onBack }: LoggedMealProps) {
  const name = mealName(log.meal_type);
  const drawn = useDrawnPhoto(photo);
  const [sheet, setSheet] = useState<{ kind: 'none' | 'answers' | 'note'; times: number }>({ kind: 'none', times: 0 });
  const [problem, setProblem] = useState<string | null>(null);
  /** The row that stayed after it was taken back, and whether it is the one that the client had seen. */
  const [stayed, setStayed] = useState<{ asSeen: boolean } | null>(null);
  const openSheet = (kind: 'answers' | 'note') => setSheet(({ times }) => ({ kind, times: times + 1 }));
  const closeSheet = () => setSheet((now) => ({ ...now, kind: 'none' }));
  const [changeButton, noteButton] = [useRef<View>(null), useRef<View>(null)];

  /** Says something new about the meal. It is with the client at once, and with the coach once it is sent. */
  const say = async (change: Partial<MealInput>): Promise<boolean> => {
    setProblem(null);
    setStayed(null);
    void Haptics.selectionAsync();
    try {
      await keepMeal(place.userId, { ...inputOf(log), ...change }, log.updated_at);
      return true;
    } catch {
      setProblem(NOT_SAVED);
      return false;
    }
  };
  const choice = useChoosePhoto(place, { onChosen: (chosen) => { void say({ photo: chosen.path }).then((isKept) => (isKept ? undefined : dropUnsavedPhoto(place.userId, chosen))); } });

  const [isGoing, setIsGoing] = useState(false);
  // Who has left meanwhile isn't led back once more.
  const isHere = useRef(true);
  useEffect(() => {
    isHere.current = true;
    return () => { isHere.current = false; };
  }, []);
  const takeBack = async () => {
    setIsGoing(true);
    setProblem(null);
    setStayed(null);
    onTakingBack(log, false);
    // Their own tap isn't a saved meal that they have seen, also when it was sent while they were asked: then another meal may be there.
    const seen = log.firstTap ? undefined : log.updated_at;
    let waiting: ReturnType<typeof setTimeout> | undefined;
    try {
      const late = new Promise<null>((resolve) => { waiting = setTimeout(() => resolve(null), LONGEST_WAIT); });
      const result = await Promise.race([removeMeal(place.userId, inputOf(log), seen), late]);
      if (!result || result.status === 'offline' || (result.status === 'synced' && !result.value)) {
        if (isHere.current) onBack();
        return;
      }
      if (result.status === 'synced') setStayed({ asSeen: result.value!.updated_at === seen });
      else setProblem(NOT_TAKEN_BACK);
    } catch {
      setProblem(NOT_TAKEN_BACK);
    } finally {
      clearTimeout(waiting);
    }
    onTakingBack(log, true);
    setIsGoing(false);
  };
  const askToTakeBack = () => Alert.alert('Take this meal back?', 'It will be as if you hadn’t logged it.', [
    { text: 'Keep it', style: 'cancel' },
    { text: 'Take back', style: 'destructive', onPress: () => void takeBack() },
  ]);
  const askToRemovePhoto = () => Alert.alert('Remove this photo?', 'Your coach won’t see it any more.', [
    { text: 'Keep it', style: 'cancel' },
    { text: 'Remove', style: 'destructive', onPress: () => void say({ photo: null }) },
  ]);
  const hasPhoto = log.photo !== null && !log.photoGone;
  /** Both answers have no foods of their own, and a skipped meal has no photo either. The sheet stays until it is sure. */
  const answered = (status: 'as_planned' | 'skipped') => {
    const change = () => { closeSheet(); void say({ status, items: null }); };
    const lost = [log.items?.length ? 'foods' : null, status === 'skipped' && hasPhoto && !log.photo_removed_at ? 'photo' : null].filter(Boolean);
    if (!lost.length) { change(); return; }
    Alert.alert(`Change to “${status === 'skipped' ? 'Skipped' : 'Ate as planned'}”?`, `The ${lost.join(' and the ')} you logged will be removed.`, [
      { text: 'Keep it', style: 'cancel' },
      { text: 'Change', style: 'destructive', onPress: change },
    ]);
  };
  // A photo alone is the whole meal, so it can only be changed.
  const mayRemovePhoto = hasPhoto && !(log.status === 'other' && !log.items);
  const isBusy = isGoing || choice.state === 'choosing';
  const words = stayed ? (answer || stayed.asSeen ? ANSWERED : CHANGED_ELSEWHERE) : problem ?? (choice.state === 'failed' ? PHOTO_NOT_ADDED : choice.state === 'choosing' ? 'Adding your photo…' : null);
  return (
    <>
      {hasPhoto ? <MealPicture photo={photo} drawn={drawn} path={log.photo!} about={name} /> : null}
      <Card>
        <Eaten log={log} />
        <Notices log={log} name={name} photo={photo} isMissing={drawn.isMissing} onOpen={null}
          onSendAgain={() => { void keepMeal(place.userId, inputOf(log)).catch(() => undefined); }} onRetryPhoto={() => { drawn.again(); onRetryPhoto(); }} />
      </Card>
      {log.note ? <Card><View style={{ padding: SIDE, gap: 4 }}><CardTitle>Your note</CardTitle><Text style={LINE}>{log.note}</Text></View></Card> : null}
      <FromTheCoach answer={answer} coach={coach} isSent={log.delivery !== 'blocked'} />
      {words ? <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={{ ...LINE, marginHorizontal: 3, marginTop: 4, marginBottom: 4 }}>{words}</Text> : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 9, marginTop: 6, marginBottom: 20 }}>
        <Action ref={changeButton} icon="food" label="Change" disabled={isBusy} onPress={log.planned ? () => openSheet('answers') : onEdit} />
        <Action ref={noteButton} icon="chat" label={log.note ? 'Edit note' : 'Add a note'} disabled={isBusy} onPress={() => openSheet('note')} />
        {log.status === 'skipped' ? null : <Action icon="camera" label={hasPhoto ? 'Change photo' : 'Add a photo'} disabled={isBusy} onPress={() => choice.ask(hasPhoto ? 'Change photo' : 'Add a photo')} />}
        {mayRemovePhoto ? <Action icon="close" label="Remove photo" disabled={isBusy} onPress={askToRemovePhoto} /> : null}
        {answer ? null : <Action icon="undo" label="Take back" disabled={isBusy} onPress={askToTakeBack} />}
      </View>
      <PillButton variant="secondary" label="Back to meals" onPress={onBack} />

      <DesignSheet visible={sheet.kind === 'answers'} onClose={closeSheet} returnFocusRef={changeButton} title={`Change ${name.toLowerCase()}`}>
        {/* They keep the distance to the edge of a card, and the sheet has its own. */}
        <View style={{ marginHorizontal: -SIDE }}>
          <Answers about={name} answers={[
            { label: 'Ate as planned', icon: 'check', onPress: () => answered('as_planned') },
            { label: 'Something else', icon: 'food', onPress: () => { closeSheet(); onEdit(); } },
            { label: 'Skipped', icon: 'minus', onPress: () => answered('skipped') },
          ]} />
        </View>
      </DesignSheet>
      <NoteSheet key={sheet.times} from={noteButton} visible={sheet.kind === 'note'} note={log.note ?? ''} onClose={closeSheet} onSave={async (note) => { if (await say({ note: note.trim() || null })) closeSheet(); }} failed={problem === NOT_SAVED} />
    </>
  );
}

/** What was eaten, and what was planned when it was logged. */
function Eaten({ log }: { log: ShownMeal }) {
  const { colors } = useDesignTheme();
  const standing = standingWords(log);
  const isOther = log.status === 'other';
  const planned = log.planned && amountsWords(log.planned, 'short');
  const eaten = amountsWords(log, 'short');
  const amounts: [string, string][] = [];
  if (isOther && eaten) amounts.push(['Eaten', eaten]);
  if (log.status !== 'as_planned' && planned) amounts.push(['Planned', planned]);
  const lines = isOther ? [] : planLines(log.planned);
  const line = { borderTopWidth: 1, borderTopColor: colors.line };
  return (
    <View style={{ padding: SIDE, gap: 10 }}>
      {standing ? <View style={{ alignSelf: 'flex-start' }}><Standing {...standing} answered={!isOther} skipped={log.status === 'skipped'} /></View> : null}
      {isOther && log.items ? <View style={{ gap: 7 }}>{log.items.map((food, index) => <FoodLine key={index} food={food} />)}</View> : null}
      {lines.length ? <View style={{ gap: 4 }}>{lines.map((text, index) => <Text key={index} tone={log.status === 'skipped' ? 'muted' : 'ink'} style={LINE}>{text}</Text>)}</View> : null}
      {log.status === 'as_planned' && eaten ? <Text variant="button" style={LINE}>{amountsWords(log)}</Text> : null}
      {amounts.length ? (
        <View style={[{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }, standing || log.items ? { ...line, paddingTop: 10 } : null]}>
          {amounts.map(([label, words]) => (
            <View key={label} style={{ flexGrow: 1, flexBasis: 120 }}>
              <Text tone="muted">{label}</Text>
              <Text variant="button" style={LINE}>{words}</Text>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

function FoodLine({ food }: { food: EatenFood }) {
  const words = [isTyped(food) ? null : amountLabel(food), kcalWords(eatenAmounts([food]).calories)].filter(Boolean).join(' · ');
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: 12 }}>
      <Text style={{ ...LINE, flexShrink: 1 }}>{isTyped(food) ? food.name : food.food_name}</Text>
      <Text tone="muted" style={{ ...LINE, marginLeft: 'auto' }}>{words}</Text>
    </View>
  );
}

/** Their words, that they liked it, or that they will see it; nothing about a meal that isn't on its way to them. */
function FromTheCoach({ answer, coach, isSent }: { answer: MealAnswer | null; coach: string | null; isSent: boolean }) {
  const { colors } = useDesignTheme();
  const { who, body, liked } = fromCoach(answer, coach);
  const isNothing = !body && !liked;
  if (isNothing && !isSent) return null;
  return (
    <Card>
      <View style={{ flexDirection: 'row', gap: 12, padding: SIDE, alignItems: isNothing ? 'center' : 'flex-start' }}>
        <CoachAvatar size="small" opens />
        <View style={{ flex: 1, gap: 4 }}>
          {isNothing ? <Text style={LINE}>{COACH_WILL_SEE}</Text> : <Text variant="button" style={LINE}>{who}</Text>}
          {body ? <Text style={LINE}>{body}</Text> : null}
          {liked ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Icon name="heart" size={14} color={colors.muted} />
              <Text tone="muted" style={{ ...LINE, flexShrink: 1 }}>{liked}</Text>
            </View>
          ) : null}
        </View>
      </View>
    </Card>
  );
}

function Action({ ref, icon, label, disabled, onPress }: { ref?: Ref<View>; icon: IconName; label: string; disabled: boolean; onPress: () => void }) {
  const { colors, shadow } = useDesignTheme();
  return (
    <Pressable ref={ref} onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }}
      style={({ pressed }) => ({ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8, paddingHorizontal: 15, borderRadius: designRadius.pill, backgroundColor: colors.raised, boxShadow: shadow.raised, opacity: disabled ? 0.4 : pressed ? 0.7 : 1 })}>
      <Icon name={icon} size={16} />
      <Text variant="button" style={{ flexShrink: 1 }}>{label}</Text>
    </Pressable>
  );
}

/** A new `key` for each opening: what is typed lives as long as the component. `from`: the button that opens it. */
function NoteSheet({ from, visible, note, failed, onClose, onSave }: { from: RefObject<View | null>; visible: boolean; note: string; failed: boolean; onClose: () => void; onSave: (note: string) => Promise<void> }) {
  const [text, setText] = useState(note);
  const close = () => {
    if (text.trim() === note.trim()) { onClose(); return; }
    Alert.alert('Discard your changes?', 'What you typed will be lost.', [{ text: 'Keep editing', style: 'cancel' }, { text: 'Discard', style: 'destructive', onPress: onClose }]);
  };
  return (
    <DesignSheet visible={visible} onClose={close} dismissible={text.trim() === note.trim()} title="Note for your coach" returnFocusRef={from}>
      <NoteField inSheet label="Note for your coach" value={text} onChange={setText} />
      {failed ? <Text accessibilityRole="alert" style={{ ...LINE, marginTop: 10, textAlign: 'center' }}>{NOT_SAVED}</Text> : null}
      <View style={{ marginTop: 16 }}><PillButton variant="brand" label="Save note" onPress={() => void onSave(text)} /></View>
    </DesignSheet>
  );
}
