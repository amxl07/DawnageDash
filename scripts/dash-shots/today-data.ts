/** The roster of the "Coach · Today" design, with alerts of the three kinds a coach gets, loaded over the harness's sample data. */
import {
  BODY_MEASUREMENTS, COACH_NOTES, DAILY_CHECK_INS, EMPTY_CLIENT, PROGRESS_PHOTOS, USERS, WEEKLY_CHECK_INS, WEEKLY_REVIEWS,
} from '../fixtures/roster';
import { COACH_ID, type Row } from './fixtures';

const rows = (list: object[]) => list.map((row) => ({ ...row }) as Row);
/** A client of the design by first name. */
export const designClient = (first: string) => USERS.find((u) => u.full_name!.startsWith(`${first} `))!;

const alert = (n: number, kind: string, title: string, data: Row, created_at: string): Row =>
  ({ id: `alert-${n}`, user_id: COACH_ID, kind, title, body: '', data: { ...data, url: '/coach/clients' }, created_at, read_at: null });

/** As the database's triggers and daily job write them. */
export const DESIGN_ALERTS = (): Row[] => [
  alert(1, 'weekly_check_in', 'Asha Rao sent their weekly check-in', { client_id: designClient('Asha').id }, '2026-12-17T18:10:00+05:30'),
  alert(2, 'clients_silent', '3 clients haven\'t checked in for 3+ days', { client_ids: ['Vikram', 'Karan', 'Sana'].map((n) => designClient(n).id) }, '2026-12-19T07:00:00+05:30'),
  alert(3, 'packages_ending', '1 client package ends within 7 days', { client_ids: [designClient('Neha').id] }, '2026-12-14T07:00:00+05:30'),
];

export function designRoster(tables: Record<string, Row[]>) {
  tables.users = [...tables.users.filter((u) => u.role !== 'client'), ...rows(USERS)];
  tables.daily_check_ins = rows(DAILY_CHECK_INS);
  tables.weekly_check_ins = rows(WEEKLY_CHECK_INS);
  tables.weekly_check_in_reviews = rows(WEEKLY_REVIEWS);
  tables.body_measurements = rows(BODY_MEASUREMENTS);
  tables.weekly_progress_photos = rows(PROGRESS_PHOTOS);
  tables.coach_notes = rows(COACH_NOTES);
  tables.notifications = DESIGN_ALERTS();
}

const assigned = (client: Row, created_at: string, coach_id: unknown = client.coach_id): Row =>
  ({ id: `assigned-${client.id}-${created_at}`, coach_id, client_id: client.id, event_type: 'assigned', package_type: null, package_duration: null, reason: null, created_at });

/** Finished in August: the package ran from March, and nothing was sent since. */
export const DHRUV: Row = {
  ...EMPTY_CLIENT, id: 'dhruv', full_name: 'Dhruv Pillai', email: 'dhruv.pillai@example.invalid', created_at: '2026-02-20T09:00:00+05:30',
  package_type: 'standard', package_duration: 6, package_start_date: '2026-03-01', profile_data: { goal: 'Strength' },
};
/** Signed up in the spring and never started. */
export const ISHAAN: Row = {
  ...EMPTY_CLIENT, id: 'ishaan', full_name: 'Ishaan Bhat', email: 'ishaan.bhat@example.invalid', created_at: '2026-04-04T09:00:00+05:30', package_type: 'beginner', package_duration: 3,
};
/** Signed up in November and never started. */
export const ZOYA: Row = { ...EMPTY_CLIENT };

/** Adds people who are on the coach's list but aren't coached now. The coach took each of them on when they joined. */
export function addNotCurrent(tables: Record<string, Row[]>, people: Row[] = [DHRUV, ISHAAN, ZOYA]) {
  tables.users = [...tables.users, ...rows(people)];
  tables.coach_client_history = [...tables.coach_client_history, ...people.map((p) => assigned(p, p.created_at as string))];
}
/** The coach's history says that they took this client on at that time. */
export function takeOn(tables: Record<string, Row[]>, client: Row, created_at: string, coachId?: string) {
  tables.coach_client_history = [...tables.coach_client_history, assigned(client, created_at, coachId ?? client.coach_id)];
}
