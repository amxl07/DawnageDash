import type { QueryClient } from '@tanstack/react-query';

/** After a workout was saved: the logs are read again, and once it has reached the server the profile too, as it may have started the program. */
export function rereadAfterWorkout(queryClient: Pick<QueryClient, 'invalidateQueries'>, userId: string, delivered: boolean): void {
  void queryClient.invalidateQueries({ queryKey: ['workoutLogs'] });
  if (delivered) void queryClient.invalidateQueries({ queryKey: ['userProfile', userId] });
}
