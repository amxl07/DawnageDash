import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Text, useDesignTheme } from '@/design';
import { designRadius } from '@/theme/tokens';
import { GALLERY_SCREENS } from './galleryFixtures';

/** Dev-only (EXPO_PUBLIC_UI_GALLERY=screens): each v2 screen with the prototype's data, for side-by-side checks. */
export function ScreenGallery() {
  const { colors } = useDesignTheme();
  const { top, bottom } = useSafeAreaInsets();
  const [chosen, setChosen] = useState(GALLERY_SCREENS[0]?.name);
  const screen = GALLERY_SCREENS.find((item) => item.name === chosen);
  return (
    <View style={{ flex: 1, backgroundColor: colors.canvas, paddingTop: top }}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingHorizontal: 12, paddingVertical: 8 }} style={{ flexGrow: 0 }}>
        {GALLERY_SCREENS.map((item) => (
          <Pressable
            key={item.name}
            onPress={() => setChosen(item.name)}
            accessibilityRole="button"
            accessibilityLabel={item.name}
            accessibilityState={{ selected: item.name === chosen }}
            style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 12, borderRadius: designRadius.pill, backgroundColor: item.name === chosen ? colors.ink : colors.sunken }}
          >
            <Text style={{ color: item.name === chosen ? colors.canvas : colors.ink }}>{item.name}</Text>
          </Pressable>
        ))}
      </ScrollView>
      <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 16, paddingBottom: bottom + 40 }}>
        {screen ? <View testID={`gallery-${screen.name}`}>{screen.render()}</View> : null}
      </ScrollView>
    </View>
  );
}
