import { useState } from 'react';
import { AccessibilityInfo, useWindowDimensions, View } from 'react-native';

import { PillButton, Surface, Text, useDesignTheme } from '@/design';
import { CardTitle, LINE, RunChip } from '@/features/running/v2/parts';
import { eatenAmounts, type Amounts, type DayPlan, type EatenFood, type LoggedMealType, type PlannedMeal } from '../../../../../shared/meal-log';
import { plannedFoods, readMealForm, type MealForm } from '../meal-form';
import type { MealPlace } from '../mealDraft';
import { useChoosePhoto } from '../useChoosePhoto';
import type { MealPhoto } from '../useMealPhotos';
import type { ShownMeal } from '../useMeals';
import { CookingOil } from './CookingOil';
import { EditorFoods } from './EditorFoods';
import { EditorPhoto, replacePhoto } from './EditorPhoto';
import { SIDE } from './LoggedMealCard';
import { amountsWords, kcalWords, mealName, NOT_SAVED, PHOTO_ONLY, planLines, standingWords } from './meal-words';
import { NoteField } from './NoteField';

export type MealEditorProps = {
  place: MealPlace;
  /** What the plan of now has for this meal. `planned`: what it is compared with, which for a logged meal is its own copy. */
  plan: DayPlan['meals'][number] | null; planned: PlannedMeal | null;
  /** The logged meal that is being changed; null for a new one. `logs`: all of them, for the foods that are offered first. */
  log: ShownMeal | null; logs: ShownMeal[];
  form: MealForm; onChange: (update: (form: MealForm) => MealForm) => void;
  photoGone: boolean;
  /** For the photo of the form when it is the one that the logged meal has. */
  logPhoto: MealPhoto; onRetryPhoto: () => void;
  /** Writes down what was entered, at once. */
  keepDraft: () => Promise<void>;
  saving: boolean; failed: boolean;
  onSave: (meal: { items: EatenFood[] | null; amounts: Amounts }) => void;
};

/** What was eaten: a photo, foods, or both. */
export function MealEditor({ place, plan, planned, log, logs, form, onChange, photoGone, logPhoto, onRetryPhoto, keepDraft, saving, failed, onSave }: MealEditorProps) {
  const setPhoto = (photo: MealForm['photo']) => void replacePhoto(place.userId, form.photo, photo, onChange, keepDraft);
  const choice = useChoosePhoto(place, { before: keepDraft, onChosen: setPhoto });
  const read = readMealForm(form);
  /** Save was pressed, and it couldn't be. The reason stays until it is put right. */
  const [isRefused, setIsRefused] = useState(false);
  if (isRefused && read.ok) setIsRefused(false);

  const save = () => {
    if (read.ok) { onSave({ items: read.items, amounts: read.amounts }); return; }
    setIsRefused(true);
    AccessibilityInfo.announceForAccessibility(read.problem);
  };
  const { photo } = form;
  const shown: MealPhoto = !photo ? { kind: 'none' } : 'uri' in photo ? { kind: 'there', url: photo.uri, waits: true } : logPhoto;
  const problem = isRefused && !read.ok ? read.problem : failed ? NOT_SAVED : null;
  const hasFoods = form.foods.length > 0;
  return (
    <>
      <EditorPhoto place={place} photo={photo} shown={shown} isGone={photoGone} choice={choice} onRemove={() => setPhoto(null)} onRetry={onRetryPhoto} />
      {planned && !plannedFoods(plan, log) ? <PlanText planned={planned} /> : null}
      <EditorFoods foods={form.foods} plan={plan} logs={logs} onChange={(update) => onChange((now) => ({ ...now, foods: update(now.foods) }))} />
      {hasFoods ? <CookingOil oil={form.oil} noOil={form.noOil} onChange={(oil) => onChange((now) => ({ ...now, ...oil }))} /> : null}
      {hasFoods ? <ThisMeal meal={place.meal} foods={form.oil ? [...form.foods, form.oil] : form.foods} planned={planned} /> : null}
      {!hasFoods && photo ? <Text accessibilityLiveRegion="polite" style={{ ...LINE, marginHorizontal: 3, marginBottom: 14 }}>{PHOTO_ONLY}</Text> : null}
      <Note value={form.note} onChange={(note) => onChange((now) => ({ ...now, note }))} />
      {problem ? <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={{ ...LINE, textAlign: 'center', marginBottom: 10 }}>{problem}</Text> : null}
      <SaveButton meal={place.meal} isChange={log !== null} saving={saving} disabled={saving || choice.state === 'choosing'} onPress={save} />
    </>
  );
}

/** A plan that the coach wrote as text can't be ticked off, so it stands above what was eaten. */
function PlanText({ planned }: { planned: PlannedMeal }) {
  const lines = planLines(planned);
  const calories = kcalWords(planned.calories);
  if (!lines.length && !calories) return null;
  return (
    <Surface variant="raised" radius="list" style={{ padding: SIDE, marginBottom: 12, gap: 4 }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between', columnGap: 10 }}>
        <CardTitle>Your plan</CardTitle>
        {calories ? <Text tone="muted" style={LINE}>{calories}</Text> : null}
      </View>
      {lines.map((line, index) => <Text key={`${index}-${line}`} style={LINE}>{line}</Text>)}
    </Surface>
  );
}

/** What the foods come to, beside the plan. It says how near that is, and not whether it is good. */
function ThisMeal({ meal, foods, planned }: { meal: LoggedMealType; foods: EatenFood[]; planned: PlannedMeal | null }) {
  const { colors } = useDesignTheme();
  const amounts = eatenAmounts(foods);
  const standing = standingWords({ status: 'other', meal_type: meal, calories: amounts.calories, planned });
  const plan = planned && amountsWords(planned, 'short');
  return (
    <Surface variant="raised" radius="list" style={{ padding: SIDE, marginBottom: 16 }}>
      <CardTitle>This meal</CardTitle>
      <Text variant="section" accessibilityLiveRegion="polite" style={{ marginTop: 3 }}>{amountsWords(amounts)}</Text>
      {plan || standing ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8, borderTopWidth: 1, borderTopColor: colors.line, marginTop: 10, paddingTop: 10 }}>
          <Text tone="muted" style={LINE}>{plan ? `Planned ${plan}` : ''}</Text>
          {standing ? <RunChip {...standing} /> : null}
        </View>
      ) : null}
    </Surface>
  );
}

function Note({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <View style={{ marginBottom: 18 }}>
      <View accessible={false} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 5, marginHorizontal: 3, marginBottom: 8 }}>
        <Text variant="button">Note for your coach</Text>
        <Text tone="muted" style={LINE}>(optional)</Text>
      </View>
      <NoteField label="Note for your coach, optional" value={value} onChange={onChange} />
    </View>
  );
}

function SaveButton({ meal, isChange, saving, disabled, onPress }: { meal: LoggedMealType; isChange: boolean; saving: boolean; disabled: boolean; onPress: () => void }) {
  // A button is one line high, and with large text there is only room for the short words.
  const isLarge = useWindowDimensions().fontScale >= 1.3;
  const words = isChange ? 'Save changes' : meal === 'Extra' || isLarge ? 'Save meal' : `Save to ${mealName(meal).toLowerCase()}`;
  return <PillButton variant="brand" label={saving ? 'Saving…' : words} disabled={disabled} onPress={onPress} testID="meal-save" />;
}
