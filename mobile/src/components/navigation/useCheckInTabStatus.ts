import { useLatestCheckIn, useRecentCheckIns } from '@/hooks/useDashboardData';
import { useHomeDate } from '@/features/home/useHomeDate';

export function useCheckInTabStatus() {
  const recent = useRecentCheckIns();
  // Without signal the gym-ready pack's last check-in keeps the due dot honest.
  const latest = useLatestCheckIn();
  const today = useHomeDate();
  const isSuccess = recent.isSuccess || latest.data !== undefined;
  const synced = Boolean(recent.data?.some((entry) => entry.date === today) || latest.data?.date === today);
  return {
    needsCheckIn: Boolean(isSuccess && !synced),
    label: isSuccess ? `Check in for today, ${synced ? 'record synced' : 'no synced record yet'}` : 'Check in for today',
  };
}
