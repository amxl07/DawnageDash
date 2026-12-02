import type { CheckInHubViewProps } from './CheckInHubView';

const noop = () => {};

/** The prototype's check-in hub and history (inventory §1.4 and §1.5), for the gallery and the tests. */
export const hubFixture: CheckInHubViewProps = {
  dateLabel: 'Friday, 14 June',
  state: { kind: 'start' },
  earlierDraft: null,
  localError: null,
  historyUnavailable: false,
  week: ['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((letter, index) => ({ letter, date: 10 + index, done: index < 4, today: index === 4 })),
  calendar: { month: '2025-06', today: '2025-06-14', minMonth: '2025-05', marked: Object.fromEntries([2, 3, 5, 6, 9, 10, 11, 12].map((day) => [`2025-06-${String(day).padStart(2, '0')}`, 'done' as const])), onMonth: noop, onSelect: noop },
  pastDays: [
    { date: '2025-06-12', title: 'Wednesday, 12 June', detail: 'Steady energy · 72.6 kg', status: 'synced' },
    { date: '2025-06-11', title: 'Tuesday, 11 June', detail: 'Low energy · 72.8 kg', status: 'queued' },
    { date: '2025-06-10', title: 'Monday, 10 June', detail: 'Good energy · 72.7 kg', status: 'synced' },
  ],
  onStart: noop,
  onEdit: noop,
  onSession: noop,
  onOpen: noop,
};
