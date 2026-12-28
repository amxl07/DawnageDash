/** Where a coach's pictures are kept, for both apps. The database accepts no other names (migration 25). */
export const COACH_MEDIA_BUCKET = 'coach_media';

/** `{coach}/photo-{id}.jpg`. The id is new for each picture, so what is shown once never changes under the same name. */
export function coachMediaPath(coachId: string, kind: 'photo' | 'small' | 'certificate', id: string): string {
  return `${coachId}/${kind}-${id}.jpg`;
}

export function isCoachMediaPath(path: string, coachId: string): boolean {
  return path.startsWith(`${coachId}/`)
    && /^(photo|small|certificate)-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$/.test(path.slice(coachId.length + 1));
}
