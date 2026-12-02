# Figma Redesign Phase 5b: Progress Photos Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Progress photos in the new design, with 512 px WebP thumbnails, one batched signing request per view (1 h TTL), and a memory-only path-keyed image cache.

**Architecture:** Same pattern as 4c/5a. The v1 capture sheet's logic moves into `usePhotoSetEditor`, with no visual change, and the v2 sheet renders from it. Thumbnails are written next to each original and fall back to the original when missing (web uploads, older photos). The v2 screen is behind `useDesign('photos')`.

**Tech Stack:** Expo SDK 57, expo-image (`cacheKey`, `cachePolicy="memory"`), expo-image-manipulator (WebP), supabase-js `createSignedUrls`, RN `PanResponder`, TanStack Query 5.

**Spec:** [Roadmap](2026-12-01-figma-redesign-roadmap.md) Phase 5 ("512 px thumbnails, WebP, batched signing with a 1 h TTL, path-keyed cache"); design inventory §1.12 Progress photos (`mobile/docs/research/2026-11-27-backend-architecture/research_notes/Figma design replication plan/design_inventory.md`, lines 790–818).

## Rulings

1. **The grid shows one set.** It's the newest set if its date is in the current Monday-first week, otherwise today's (empty) set, so a week's photos never split across dates. "View history" opens a sheet listing every set (Week N, Baseline for the oldest, date, four thumbnails). Choosing a set shows it in the grid with "Back to this week".
2. **Copy:** "Private to you and {coach first name}. Use the guides for consistent photos." When there is no coach: "Private to you. Use the guides for consistent photos." The tip card is the design's.
3. **Slots:**
   - An empty slot opens the capture sheet.
   - A filled slot opens the viewer at that pose, and its caption bar has a 44 pt "Replace" control that opens the capture sheet.
   - The capture sheet for a filled slot also offers "Remove photo", with v1's discard dialog copy on close.
4. **Capture sheet stages:**
   - choose: pose guide, or last set's same pose faintly behind; Take photo, Choose from library;
   - preview: Use this photo, Retake;
   - uploading: "Uploading…", with no invented percentage, since supabase-js reports no progress;
   - uploaded: "Uploaded", Done.
   
   Permission dialogs, the 10 MB limit, upload/save errors and "Retry save" keep v1's copy (`usePhotoSetEditor`).
5. **Viewer:** black full screen.
   - Single mode: the dates that have this pose, oldest first, starting at the tapped one. Arrows, a swipe over 60 px, and "n of N · Swipe between dates".
   - Compare: the baseline's same pose on the left, the viewed date on the right. A handle on a 10–90 % split (default 52) that drags, plus increment/decrement accessibility actions of 10. Compare only shows when a baseline exists that is not the viewed set.
   - The compare image filter is not replicated.
6. **Thumbnails:**
   - Width 512, WebP quality 0.7, at `<original path without extension>.thumb.webp`.
   - Uploaded after the original, best effort: a failed thumbnail never fails the save.
   - Removed with the original when a photo is replaced or removed.
   - No backfill: a missing thumbnail falls back to the original.
   - Account deletion already empties each date folder.
7. **Signing:**
   - One `createSignedUrls(paths, 3600)` per view and kind. For thumbnails, a second batch signs the originals of those that failed.
   - Every returned URL is checked like `signPhoto` does: origin, path and token.
   - Staleness: stale at 50 min, refetch every 55 min, `meta.persist: false`.
   - Images use `cacheKey` = object path with `cachePolicy="memory"`, so a re-sign never re-downloads within a session and nothing is written to disk (owner rule).
8. **Egress:** the grid and history mount thumbnails only; full images mount only in the viewer.

## Global Constraints

- Nothing outside `mobile/` and `docs/` changes. In particular, `shared/progress-photos.ts` and the web app are untouched.
- No DB or storage-policy change: policies are already folder-based, and the bucket allows `image/webp`.
- `verify:ui`: no `components/ui` and no hex literals in `/v2/`. The viewer's blacks use palette keys or `designPhoto` tokens.
- v1 behaviour and tests are unchanged, apart from the thumbnail upload and removal.

## Review Focus

- A web-uploaded photo (no thumbnail) shows in the grid via the fallback.
- A replaced photo's old thumbnail is removed.
- Signing failure shows "Photo unavailable" with Retry, never a broken image.
- Closing the capture sheet mid-upload keeps v1's "Saving photos" guard.
- A set from last week is not reused for this week.

---

### Task 1: Thumbnails

**Files:** `src/lib/photos.ts`, `src/hooks/useProgressPhotos.ts`, tests `src/lib/photos.test.ts` (extend or create).

- [ ] `thumbnailPath(path: string): string` (`a/b/front_1.jpg` → `a/b/front_1.thumb.webp`).
- [ ] `uploadPhoto` also uploads the thumbnail (`contentType: 'image/webp'`), best effort, and deletes its temp file.
- [ ] `usePhotoMutation` removes `replaced.flatMap(p => [p, thumbnailPath(p)])`.
- [ ] Tests:
  - the path mapping;
  - a thumbnail failure still resolves the upload;
  - replaced thumbnails are removed.
- [ ] Commit `feat(mobile): 512 px WebP thumbnails for progress photos`.

### Task 2: Batched signing and `PhotoImage`

**Files:** `src/features/photos/signPhotos.ts`, `src/features/photos/usePhotoUrls.ts`, `src/features/photos/v2/PhotoImage.tsx`, plus tests.

- [ ] `signPhotoBatch(storage, paths, kind: 'thumb' | 'full', projectUrl, ownerId, viewerId)` returns `Record<originalPath, { url; cacheKey }>`. It makes at most two `createSignedUrls` calls, validates the URLs, and throws the generic "Photo access unavailable. Try again." on failure.
- [ ] `usePhotoUrls(paths, kind)` returns `{ urls, loading, error, refetch }`.
- [ ] `PhotoImage({ path, urls, style, label })`: expo-image with `cacheKey`, memory cache, and an unavailable state.
- [ ] Tests:
  - one batch for thumbnails;
  - the fallback batch covers only the missing ones;
  - a bad URL is rejected;
  - the TTL is 3600.
- [ ] Commit `feat(mobile): batched photo signing with a path-keyed memory cache`.

### Task 3: `usePhotoSetEditor`

**Files:** `src/features/photos/usePhotoSetEditor.ts`, `src/components/media/PhotoCaptureSheet.tsx`.

- [ ] Move the sheet's state and handlers into `usePhotoSetEditor({ visible, date, existing, onClose, onSaved? })`. It returns `{ slots, dirty, saving, uploading, saveError, failedPersistence, pick, remove, save, retry, retryPersistence, requestClose, chooseSource }`. `onSaved` replaces the close-on-success when given.
- [ ] v1 renders from it; `PhotoCaptureSheet.test.tsx` passes unchanged.
- [ ] Commit `refactor(mobile): usePhotoSetEditor holds the photo sheet's logic`.

### Task 4: Photos in the new design

**Files:** `src/features/photos/photoSets.ts`, `src/features/photos/v2/{PhotosView,PhotoCaptureSheetV2,PhotoViewerV2,PhotosV2}.tsx`, `app/(app)/media.tsx`, the gallery fixtures, plus tests.

- [ ] `currentSet(rows, today)` (Ruling 1) and `weekNumber(rows, row)`.
- [ ] Views per Rulings 1–5 and 8; route switch; gallery entries `photos`, `photos-empty`, `photos-capture`, `photos-viewer`, `photos-compare`.
- [ ] Tests:
  - currentSet: this week vs last week;
  - the grid signs thumbnails only;
  - an empty slot opens capture, a filled slot opens the viewer;
  - Use this photo → uploaded → Done;
  - compare split ±10;
  - history selection.
- [ ] Commit `feat(mobile): progress photos in the new design`.

### Task 5: Docs and full verification

- [ ] DESIGN.md "Built in Phase 5b"; roadmap row.
- [ ] `npx tsc --noEmit`, the CI-like typecheck, `npm run lint`, `npm run verify:ui`, `npx jest --forceExit`.
- [ ] Commit `docs: Phase 5b progress photos`.
