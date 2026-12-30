import { Pressable, View } from 'react-native';

import { Icon, Text, useDesignTheme } from '@/design';
import { LINE, RunButton } from '@/features/running/v2/parts';
import { designRadius } from '@/theme/tokens';
import { dropUnsavedPhoto, type MealPlace } from '../mealDraft';
import type { MealForm } from '../meal-form';
import type { useChoosePhoto } from '../useChoosePhoto';
import type { MealPhoto } from '../useMealPhotos';
import { SIDE } from './LoggedMealCard';
import { MealPicture, useDrawnPhoto } from './MealPicture';
import { mealName, PHOTO_GONE, PHOTO_NOT_ADDED, PHOTO_UNAVAILABLE } from './meal-words';

/** `shown` is the photo as it can be seen. `isGone`: there was one, and it isn't on this device any more. */
export function EditorPhoto({ place, photo, shown, isGone, choice, onRemove, onRetry }: {
  place: MealPlace; photo: MealForm['photo']; shown: MealPhoto; isGone: boolean; choice: ReturnType<typeof useChoosePhoto>; onRemove: () => void; onRetry: () => void;
}) {
  const { colors, shadow } = useDesignTheme();
  const drawn = useDrawnPhoto(shown);
  const isChoosing = choice.state === 'choosing';
  const words = isChoosing ? 'Adding your photo…' : choice.state === 'failed' ? PHOTO_NOT_ADDED : isGone && !photo ? PHOTO_GONE : null;
  return (
    <View style={{ marginBottom: 12 }}>
      {photo ? (
        <>
          <MealPicture photo={shown} drawn={drawn} path={photo.path} about={mealName(place.meal)} />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'flex-end', columnGap: 8, marginTop: -8 }}>
            {drawn.isMissing ? <Text tone="muted" style={{ ...LINE, marginRight: 'auto', marginLeft: 3 }}>{PHOTO_UNAVAILABLE}</Text> : null}
            {drawn.isMissing ? <RunButton label="Try again" about="photo" onPress={() => { drawn.again(); onRetry(); }} /> : null}
            <RunButton label="Change" about="photo" onPress={() => choice.ask('Change photo')} />
            <RunButton label="Remove" about="photo" onPress={onRemove} />
          </View>
        </>
      ) : (
        <Pressable onPress={() => choice.ask('Add a photo')} disabled={isChoosing} accessibilityRole="button" accessibilityLabel="Add a photo"
          style={({ pressed }) => ({ minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 11, paddingVertical: 9, paddingHorizontal: SIDE, borderRadius: designRadius.list, backgroundColor: colors.raised, boxShadow: shadow.raised, opacity: pressed || isChoosing ? 0.6 : 1 })}>
          <Icon name="camera" size={20} />
          <Text variant="button">Add a photo</Text>
          <Text tone="muted" style={LINE}>(optional)</Text>
        </Pressable>
      )}
      {words ? <Text accessibilityRole={isChoosing ? undefined : 'alert'} accessibilityLiveRegion="polite" style={{ ...LINE, marginTop: 8, marginHorizontal: 3 }}>{words}</Text> : null}
    </View>
  );
}

/** A photo in the place of another one, or none. The draft names the new one before the old one goes. */
export async function replacePhoto(userId: string, before: MealForm['photo'], next: MealForm['photo'], onChange: (update: (form: MealForm) => MealForm) => void, keepDraft: () => Promise<void>): Promise<void> {
  onChange((form) => ({ ...form, photo: next }));
  await keepDraft();
  await dropUnsavedPhoto(userId, before);
}
