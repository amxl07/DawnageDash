/**
 * Metro picks `x.web.ts` over `x.ts` on web, but TypeScript only checks callers against `x.ts`.
 * These assignments make tsc (npm run typecheck) fail when a web module drifts from its native twin,
 * and the runtime check catches a missing export.
 */
import type * as PackStoreNative from './gym-pack-store';
import * as packStoreWeb from './gym-pack-store.web';
import type * as PushNative from './push';
import * as pushWeb from './push.web';
import type * as RemindersNative from './reminders';
import * as remindersWeb from './reminders.web';
import type * as PhotoTempNative from './photoTempFiles';
import * as photoTempWeb from './photoTempFiles.web';
import type * as RoutingNative from '@/hooks/useNotificationRouting';
import * as routingWeb from '@/hooks/useNotificationRouting.web';
import type * as HealthImportNative from '@/features/health/v2/HealthImportV2';
import * as healthImportWeb from '@/features/health/v2/HealthImportV2.web';
import type * as TelemetryNative from './telemetry';
import * as telemetryWeb from './telemetry.web';
import type * as HapticsNative from './haptics';
import * as hapticsWeb from './haptics.web';
import type * as ShareExportNative from '@/features/account/shareExport';
import * as shareExportWeb from '@/features/account/shareExport.web';
import type * as MealPhotoFilesNative from '@/features/meals/mealPhotoFiles';
import * as mealPhotoFilesWeb from '@/features/meals/mealPhotoFiles.web';
import type * as SmallPhotoNative from '@/features/meals/smallPhoto';
import * as smallPhotoWeb from '@/features/meals/smallPhoto.web';
import type * as FoodStoreNative from '@/features/meals/food-store';
import * as foodStoreWeb from '@/features/meals/food-store.web';

jest.mock('@react-native-async-storage/async-storage', () => ({ __esModule: true, default: {} }));
jest.mock('expo-notifications', () => ({ setNotificationHandler: () => undefined }));
jest.mock('./supabase', () => ({ supabase: {} }));
jest.mock('expo-device', () => ({}));
jest.mock('expo-file-system', () => ({}));
jest.mock('expo-sharing', () => ({}));
jest.mock('@sentry/react-native', () => ({}));

const pairs = {
  'gym-pack-store': [packStoreWeb, () => jest.requireActual('./gym-pack-store')],
  push: [pushWeb, () => jest.requireActual('./push')],
  reminders: [remindersWeb, () => jest.requireActual('./reminders')],
  photoTempFiles: [photoTempWeb, () => jest.requireActual('./photoTempFiles')],
  useNotificationRouting: [routingWeb, () => jest.requireActual('@/hooks/useNotificationRouting')],
  shareExport: [shareExportWeb, () => jest.requireActual('@/features/account/shareExport')],
  haptics: [hapticsWeb, () => jest.requireActual('./haptics')],
  HealthImportV2: [healthImportWeb, () => jest.requireActual('@/features/health/v2/HealthImportV2')],
  telemetry: [telemetryWeb, () => jest.requireActual('./telemetry')],
  mealPhotoFiles: [mealPhotoFilesWeb, () => jest.requireActual('@/features/meals/mealPhotoFiles')],
  smallPhoto: [smallPhotoWeb, () => jest.requireActual('@/features/meals/smallPhoto')],
  'food-store': [foodStoreWeb, () => jest.requireActual('@/features/meals/food-store')],
} as const;

// Compile-time: each web module can stand in for the native one (extra web-only exports are allowed).
const typed: [
  Pick<typeof packStoreWeb, keyof typeof PackStoreNative & keyof typeof packStoreWeb>,
  Omit<typeof PushNative, never>, Omit<typeof RemindersNative, never>, Omit<typeof PhotoTempNative, never>,
  Omit<typeof RoutingNative, never>, Omit<typeof ShareExportNative, never>, Omit<typeof HapticsNative, never>,
  // A component may render nothing on web: compare what it accepts.
  { HealthImportV2: (props: Parameters<typeof HealthImportNative.HealthImportV2>[0]) => unknown }, Omit<typeof TelemetryNative, never>, Omit<typeof MealPhotoFilesNative, never>,
  Omit<typeof SmallPhotoNative, never>, Omit<typeof FoodStoreNative, never>,
] = [packStoreWeb, pushWeb, remindersWeb, photoTempWeb, routingWeb, shareExportWeb, hapticsWeb, healthImportWeb, telemetryWeb, mealPhotoFilesWeb, smallPhotoWeb, foodStoreWeb];

test.each(Object.entries(pairs))('%s.web exports everything the native module does', (_name, [web, native]) => {
  const missing = Object.keys(native() as object).filter((key) => !(key in web) && key !== 'packFile' && key !== 'PACK_FILE_NAME');
  expect(missing).toEqual([]);
  expect(typed).toHaveLength(12);
});
