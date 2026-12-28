import * as WebBrowser from 'expo-web-browser';
import { useRef } from 'react';
import { Pressable, View } from 'react-native';

import { DesignSheet, Icon, PillButton, Surface, Text, useDesignTheme } from '@/design';
import { CoachAvatar } from '@/features/coach/CoachAvatar';
import { CoachContext, useShownCoach } from '@/features/coach/coachContext';
import type { PlanExercise } from '@/hooks/usePlans';
import { designRadius } from '@/theme/tokens';
import { exerciseTargetLabel } from '../plan-labels';
import { noteKicker } from './TrainingDayView';

function Tile({ label, value }: { label: string; value: string }) {
  const { colors } = useDesignTheme();
  return (
    <View style={{ flexBasis: '47%', flexGrow: 1, minHeight: 66, borderRadius: 18, backgroundColor: colors.sunken, padding: 12, gap: 2 }}>
      <Text tone="muted">{label}</Text>
      <Text variant="list">{value}</Text>
    </View>
  );
}

/** Exercise details (inventory §1.6), showing only what the plan stores: no load, tempo or last time (ruling 4). */
export function ExerciseSheet({ exercise, coachName, onClose }: { exercise: PlanExercise | null; coachName: string | null; onClose: () => void }) {
  const { colors } = useDesignTheme();
  const coach = useShownCoach();
  // Keep the content on screen while the sheet animates closed.
  const last = useRef(exercise);
  if (exercise) last.current = exercise;
  const shown = exercise ?? last.current;
  return (
    <DesignSheet visible={exercise !== null} onClose={onClose} kicker="EXERCISE DETAILS" title={shown?.name ?? ''}>
      {shown ? (
        <View style={{ gap: 12 }}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            <Tile label="Sets × reps" value={exerciseTargetLabel(shown)} />
            {shown.restSeconds !== undefined ? <Tile label="Rest" value={`${shown.restSeconds} sec`} /> : null}
            {shown.warmupSets > 0 ? <Tile label="Warm-up" value={`${shown.warmupSets} ${shown.warmupSets === 1 ? 'set' : 'sets'}`} /> : null}
          </View>
          {shown.notes ? (
            <Surface variant="sunken" style={{ padding: 15, flexDirection: 'row', gap: 13, alignItems: 'flex-start' }}>
              {/* Only their face: a sheet doesn't open over a sheet. */}
              <CoachContext value={{ ...coach, open: null }}><CoachAvatar size="small" /></CoachContext>
              <View style={{ flex: 1 }}>
                <Text variant="kicker" tone="brandInk">{noteKicker(coachName, true)}</Text>
                <Text>{shown.notes}</Text>
              </View>
            </Surface>
          ) : null}
          {shown.videoLink ? (
            <Pressable
              onPress={() => void WebBrowser.openBrowserAsync(shown.videoLink!)}
              accessibilityRole="button"
              accessibilityLabel={`Watch the technique video for ${shown.name}`}
              style={({ pressed }) => ({ height: 150, borderRadius: designRadius.list, backgroundColor: colors.sunken, alignItems: 'center', justifyContent: 'center', gap: 10, opacity: pressed ? 0.8 : 1 })}
            >
              <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: colors.ink, alignItems: 'center', justifyContent: 'center' }}><Icon name="play" size={30} color={colors.canvas} /></View>
              <Text tone="muted">Technique video</Text>
            </Pressable>
          ) : null}
          {shown.substitutions.length ? (
            <View style={{ gap: 6 }}>
              <Text variant="section">Alternatives</Text>
              {shown.substitutions.map((alternative, index) => (
                <View key={`${alternative.name}-${index}`} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12, minHeight: 44, alignItems: 'center', borderTopWidth: index ? 1 : 0, borderTopColor: colors.line }}>
                  <Text variant="list" style={{ flex: 1 }}>{alternative.name}</Text>
                  <Text tone="muted">{exerciseTargetLabel(alternative)}</Text>
                </View>
              ))}
            </View>
          ) : null}
          <PillButton label="Done" onPress={onClose} />
        </View>
      ) : null}
    </DesignSheet>
  );
}
