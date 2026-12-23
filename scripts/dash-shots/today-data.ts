/** The roster of the "Coach · Today" design, with alerts of the three kinds a coach gets, loaded over the harness's sample data. */
import {
  BODY_MEASUREMENTS, COACH_NOTES, DAILY_CHECK_INS, PROGRESS_PHOTOS, USERS, WEEKLY_CHECK_INS, WEEKLY_REVIEWS,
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
