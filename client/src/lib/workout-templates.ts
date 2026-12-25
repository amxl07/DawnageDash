/** Words and order for the workout template library. Pure; relative imports only, so tsx can test it. */
import { formatTypeLabel } from './workout-constants';

export interface TemplateLike {
  level: string;
  workoutType: string;
  subCategory: string | null;
  daysPerWeek: number;
  templateName: string;
}

const LEVELS = ['Beginner', 'Intermediate', 'Advanced'];

/** "Gym Workout, 0 Experience" */
export function typeLine(t: Pick<TemplateLike, 'workoutType' | 'subCategory'>): string {
  return [t.workoutType, t.subCategory].filter((part): part is string => Boolean(part)).map(formatTypeLabel).join(', ');
}

export const daysAWeek = (n: number) => `${n} ${n === 1 ? 'day' : 'days'} a week`;

export function templateTitle(t: Omit<TemplateLike, 'level'>): string {
  return t.templateName || `${typeLine(t)} (${t.daysPerWeek}-day)`;
}

export interface LevelGroup<T> { level: string; groups: { key: string; label: string; templates: T[] }[] }

/** The templates that match the search, by level, then by type and category. */
export function groupTemplates<T extends TemplateLike>(templates: T[], search: string): LevelGroup<T>[] {
  const query = search.trim().toLowerCase();
  const found = templates.filter((t) => !query || [templateTitle(t), formatTypeLabel(t.workoutType), t.subCategory ? formatTypeLabel(t.subCategory) : '']
    .some((text) => text.toLowerCase().includes(query)));
  return LEVELS.map((level) => {
    const groups = new Map<string, { key: string; label: string; templates: T[] }>();
    for (const t of found.filter((x) => x.level === level)) {
      const key = `${t.workoutType}|${t.subCategory ?? ''}`;
      if (!groups.has(key)) groups.set(key, { key, label: typeLine(t), templates: [] });
      groups.get(key)!.templates.push(t);
    }
    const sorted = Array.from(groups.values()).sort((a, b) => a.label.localeCompare(b.label));
    for (const group of sorted) group.templates.sort((a, b) => a.templateName.localeCompare(b.templateName) || a.daysPerWeek - b.daysPerWeek);
    return { level, groups: sorted };
  }).filter((l) => l.groups.length > 0);
}

/** What a client's `active_workout_plan` says, or "No active plan". */
export function activePlanLine(json: string | null | undefined): string {
  try {
    const plan = JSON.parse(json ?? '');
    const parts = [plan.level, plan.workoutType && formatTypeLabel(plan.workoutType), plan.daysPerWeek && daysAWeek(Number(plan.daysPerWeek))].filter(Boolean);
    return parts.length ? parts.join(' · ') : 'No active plan';
  } catch {
    return 'No active plan';
  }
}

/**
 * What deleting a template does. Assigning copies the days into the client's own plan, so those stay. A client with no rows of their own is
 * shown a shared template for their level, type and days (the app and the Training tab read it straight from the templates).
 */
export function deleteNote(t: Omit<TemplateLike, 'templateName'>, shared: boolean): string {
  if (!shared) return 'Clients you assigned it to keep their plan. This can’t be undone.';
  const plan = [t.level, ...[t.workoutType, t.subCategory].filter((p): p is string => Boolean(p)).map(formatTypeLabel), daysAWeek(t.daysPerWeek)].join(' · ');
  return `Clients it was assigned to keep their plan. Clients on ${plan} who have no plan of their own may see it in the app, and will stop seeing it. This can’t be undone.`;
}

export interface TemplateRow { id: string; template_name: string | null; day_number: number; created_at: string | null }

/**
 * The days of one template, out of the rows of every template for one level, type, category and number of days. Rows are grouped by
 * name (no name is a group of its own) and the group saved last is taken whole: saving writes its rows anew. Equal times: the first
 * by name. Inside it one row per day, the newest, then the higher id. `others` counts the templates left out.
 */
export function pickTemplate<T extends TemplateRow>(rows: T[]): { days: T[]; name: string | null; others: number } {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const name = row.template_name ?? '';
    groups.set(name, [...(groups.get(name) ?? []), row]);
  }
  // Times are the database's own text, all written alike, so they compare as text (and keep their microseconds).
  const at = (row: T) => row.created_at ?? '';
  const savedAt = (list: T[]) => list.reduce((last, row) => (at(row) > last ? at(row) : last), '');
  const [first] = Array.from(groups).sort(([a, x], [b, y]) => (savedAt(x) === savedAt(y) ? a.localeCompare(b) : savedAt(x) > savedAt(y) ? -1 : 1));
  if (!first) return { days: [], name: null, others: 0 };
  const days = new Map<number, T>();
  for (const row of first[1]) {
    const kept = days.get(row.day_number);
    if (!kept || at(row) > at(kept) || (at(row) === at(kept) && row.id > kept.id)) days.set(row.day_number, row);
  }
  return { days: Array.from(days.values()).sort((a, b) => a.day_number - b.day_number), name: first[0] || null, others: groups.size - 1 };
}

/** Which template the days shown come from, and that there are more for the same choice. */
export function templateLine({ name, others }: { name: string | null; others: number }, shared: boolean): string {
  const from = name ? `From ${shared ? 'the shared' : 'your'} template “${name}”.` : shared ? 'From a shared template.' : 'From one of your templates.';
  if (!others) return from;
  const more = `${others} ${others === 1 ? 'other' : 'others'} for this choice under Templates.`;
  return `${from} ${shared ? `There ${others === 1 ? 'is' : 'are'}` : 'You have'} ${more}`;
}
