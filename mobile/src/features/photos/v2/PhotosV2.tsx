import { format } from '@/lib/date-fns';
import { useRouter } from 'expo-router';
import { useState } from 'react';

import { DesignScreen } from '@/design';
import { useCoach } from '@/hooks/useCoach';
import { useProgressPhotos } from '@/hooks/useProgressPhotos';
import { localDateString, parseLocalDate } from '@/lib/dates';
import type { AngleKey } from '@/lib/photos';
import { allReferences, currentSet, poseHistory, referenceOf, weekNumber } from '../photoSets';
import { usePhotoUrls } from '../usePhotoUrls';
import { PhotoCaptureSheetV2 } from './PhotoCaptureSheetV2';
import { PhotoViewerV2 } from './PhotoViewerV2';
import { PhotoHistorySheet, POSES, PhotosView } from './PhotosView';

const nameOf = (angle: AngleKey) => POSES.find((pose) => pose.angle === angle)!.name;

/** Progress photos in the new design over the v1 data and save logic (Phase 5b). */
export function PhotosV2() {
  const router = useRouter();
  const { data: rows, isLoading, isError, refetch } = useProgressPhotos();
  const { data: coach } = useCoach();
  const coachName = coach?.kind === 'assigned' ? coach.coach.full_name?.trim().split(/\s+/)[0] || null : null;
  const [shownDate, setShownDate] = useState<string | null>(null);
  const [history, setHistory] = useState(false);
  const [capture, setCapture] = useState<AngleKey | null>(null);
  const [viewer, setViewer] = useState<AngleKey | null>(null);
  const list = rows ?? [];
  // One signing request covers the grid, the history and the guide (Ruling 7); grids mount thumbnails only (Ruling 8).
  const thumbs = usePhotoUrls(allReferences(list), 'thumb');
  const current = currentSet(list, localDateString());
  const shown = shownDate ? { date: shownDate, row: list.find((row) => row.date === shownDate) ?? null } : current;
  const ghostRow = list.find((row) => row.date < shown.date) ?? null;
  const retry = () => void refetch();
  const state = isLoading ? { kind: 'loading' as const } : isError && rows === undefined ? { kind: 'error' as const, onRetry: retry } : { kind: 'ready' as const };
  const poses = viewer ? poseHistory(list, viewer) : [];
  const shownReference = viewer ? referenceOf(shown.row, viewer) : null;

  return (
    <DesignScreen testID="photos-v2">
      <PhotosView
        state={state}
        refreshError={isError && rows !== undefined ? retry : null}
        coachName={coachName}
        dateLabel={format(parseLocalDate(shown.date), 'd MMMM yyyy')}
        shortDate={format(parseLocalDate(shown.date), 'd MMM')}
        isCurrent={!shownDate || shownDate === current.date}
        slots={POSES.map(({ angle, name }) => {
          const reference = referenceOf(shown.row, angle);
          return { angle, name, filled: Boolean(reference), photo: reference ? thumbs.urls[reference] : undefined };
        })}
        photosLoading={thumbs.loading}
        onRetryPhotos={thumbs.refetch}
        onSlot={(angle) => (referenceOf(shown.row, angle) ? setViewer(angle) : setCapture(angle))}
        onReplace={setCapture}
        onHistory={list.length ? () => setHistory(true) : null}
        onThisWeek={() => setShownDate(null)}
        onBack={() => router.back()}
      />
      <PhotoHistorySheet visible={history} loading={thumbs.loading} onRetry={thumbs.refetch} onClose={() => setHistory(false)}
        onSelect={(date) => { setShownDate(date); setHistory(false); }}
        sets={list.map((row) => {
          const week = weekNumber(list, row.date);
          return {
            date: row.date, week: `Week ${week}`, baseline: week === 0, dateLabel: format(parseLocalDate(row.date), 'd MMM yyyy'),
            thumbs: POSES.map(({ angle, name }) => {
              const reference = referenceOf(row, angle);
              return { name, filled: Boolean(reference), photo: reference ? thumbs.urls[reference] : undefined };
            }),
          };
        })} />
      <PhotoCaptureSheetV2 target={capture ? { date: shown.date, angle: capture, name: nameOf(capture) } : null} existing={shown.row}
        ghost={capture && referenceOf(ghostRow, capture) ? thumbs.urls[referenceOf(ghostRow, capture)!] : undefined} onClose={() => setCapture(null)} />
      {viewer ? <ViewerForPose name={nameOf(viewer)} entries={poses} start={Math.max(0, poses.findIndex((entry) => entry.reference === shownReference))} onClose={() => setViewer(null)} /> : null}
    </DesignScreen>
  );
}

/** Full-size photos are signed only while the viewer is open. */
function ViewerForPose({ name, entries, start, onClose }: { name: string; entries: ReturnType<typeof poseHistory>; start: number; onClose: () => void }) {
  const full = usePhotoUrls(entries.map((entry) => entry.reference), 'full');
  return <PhotoViewerV2 name={name} entries={entries} start={start} baseline={entries[0] ?? null} urls={full.urls} loading={full.loading} onRetry={full.refetch} onClose={onClose} />;
}
