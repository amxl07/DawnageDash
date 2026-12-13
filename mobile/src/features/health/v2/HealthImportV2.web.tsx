import type { HealthImportProps } from '../useHealthImport';

/**
 * Browsers can't read Apple Health or Health Connect, so the web check-in has no "Import from health app"
 * link (no dead button) and the health readers never enter the web bundle. Same exports as HealthImportV2.tsx.
 */
export function HealthImportV2(_props: HealthImportProps): null {
  return null;
}

export function HealthReviewSheetV2(_props: unknown): null {
  return null;
}
