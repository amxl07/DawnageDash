import { createLiveActivity, createWidget } from 'expo-widgets';
import { BUILD_DESIGN } from '@/design/variant';
import { widgetPalettes } from './palette';
import { CheckInWidget, TrainingWidget, WorkoutActivity } from './layouts.ios';
import type { NativeSurfaceAdapter } from './model';

const checkIn = createWidget('DawnageCheckIn', CheckInWidget);
const training = createWidget('DawnageTraining', TrainingWidget);
// ActivityKit is registered at runtime; config.widgets contains WidgetKit kinds only.
const workout = createLiveActivity('DawnageWorkout', WorkoutActivity);
const palettes = widgetPalettes(BUILD_DESIGN);

export const nativeSurfaceAdapter: NativeSurfaceAdapter = {
  initialize: (links) => {
    checkIn.updateSnapshot({ url: links.checkIn, palettes });
    training.updateSnapshot({ url: links.training, palettes });
  },
  getInstances: () => workout.getInstances(),
  start: (props, url, staleDate) => workout.start(props, url, staleDate),
};
