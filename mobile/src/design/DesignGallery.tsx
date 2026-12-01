import { ScrollView, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useThemePreference } from '@/theme';
import { designRadius, designShadow, designSpacing, designType, type DesignTypeVariant } from '@/theme/tokens';
import { ICON_NAMES, Icon, PillButton, ProgressTrack, Surface, Text, useDesignLoop, useDesignTheme } from './index';

/**
 * Dev-only kit gallery (EXPO_PUBLIC_UI_GALLERY=design). Compare on a device against
 * docs/research/.../screens/home-light.png and home-dark.png; switch themes to check both.
 */
export function DesignGallery() {
  const { colors, isDark } = useDesignTheme();
  const { setPreference } = useThemePreference();
  const breathe = useDesignLoop('breathe');
  const pulse = useDesignLoop('restPulse');
  const shimmer = useDesignLoop('shimmer');
  const section = (title: string) => (
    <Text variant="kicker" tone="brandInk" style={{ marginTop: designSpacing.sectionTop, marginBottom: designSpacing.sectionBottom }}>{title}</Text>
  );

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.canvas }}>
      <ScrollView contentContainerStyle={{ padding: designSpacing.gutter, paddingBottom: 64 }}>
        <Text variant="headline">Design kit</Text>
        <View style={{ marginTop: 12 }}>
          <PillButton variant="secondary" label={isDark ? 'Switch to light' : 'Switch to dark'} onPress={() => setPreference(isDark ? 'light' : 'dark')} />
        </View>

        {section('Week card (Home)')}
        <Surface variant="raised" style={{ padding: 20, gap: 16 }}>
          <View style={{ flexDirection: 'row', gap: 12 }}>
            <View style={{ flex: 1, gap: 6 }}>
              <Text variant="section">You&apos;re 3 of 4 sessions into this week</Text>
              <Text variant="bodyStrong" tone="brandInk">Check in for today</Text>
            </View>
            <Animated.View style={[{ width: 44, height: 44, borderRadius: designRadius.pill, backgroundColor: colors.brand, boxShadow: designShadow.brandButton, alignItems: 'center', justifyContent: 'center' }, breathe]}>
              <Icon name="bolt" color={colors.onBrandFill} />
            </Animated.View>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={{ flex: 1 }}><ProgressTrack value={0.75} accessibilityLabel="Sessions this week" /></View>
            <Text variant="list">3/4</Text>
          </View>
        </Surface>

        {section('Type')}
        {(Object.keys(designType) as DesignTypeVariant[]).map((variant) => (
          <Text key={variant} variant={variant}>{variant} 0123456789</Text>
        ))}

        {section('Surfaces')}
        <View style={{ flexDirection: 'row', gap: designSpacing.gap }}>
          <Surface variant="raised" style={{ flex: 1, height: 88 }} />
          <Surface variant="sunken" radius="tile" style={{ flex: 1, height: 88 }} />
        </View>

        {section('Buttons')}
        <View style={{ gap: designSpacing.gap }}>
          <PillButton label="Primary" onPress={() => undefined} />
          <PillButton variant="secondary" label="Secondary" onPress={() => undefined} />
          <PillButton variant="brand" label="Brand" onPress={() => undefined} />
          <PillButton label="Disabled" onPress={() => undefined} disabled />
        </View>

        {section('Icons')}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 16 }}>
          {ICON_NAMES.map((name) => (
            <View key={name} style={{ width: 56, alignItems: 'center', gap: 4 }}>
              <Icon name={name} />
              <Text variant="note" tone="muted">{name}</Text>
            </View>
          ))}
        </View>

        {section('Loops (still under Reduce Motion)')}
        <View style={{ gap: designSpacing.gap }}>
          <Animated.View style={[{ height: 64, borderRadius: 27, backgroundColor: colors.raised, boxShadow: designShadow.sheet, justifyContent: 'center', paddingHorizontal: 20 }, pulse]}>
            <Text variant="bodyStrong">Rest 1:30</Text>
          </Animated.View>
          <Surface variant="sunken" radius="list" style={{ height: 24, overflow: 'hidden' }}>
            <Animated.View style={[{ width: '50%', height: '100%', backgroundColor: colors.raised, opacity: 0.75 }, shimmer]} />
          </Surface>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
