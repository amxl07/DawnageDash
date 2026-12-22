import { useEffect, useState } from 'react';
import { onThisPage } from '@/lib/leave-guard';
import { publishRuns } from '@/lib/meal-plan-publisher';
import type { PublishRun } from '@/lib/publish-runs';

/** The publish on its way for this client, also one that started before this page was opened. */
export function usePublishRun(clientId: string): PublishRun | null {
  const [state, setState] = useState(() => ({ clientId, run: publishRuns.current(clientId) }));
  useEffect(() => {
    const read = () => setState({ clientId, run: publishRuns.current(clientId) });
    read();   // it may have ended between the first render and now
    return publishRuns.watch(clientId, read, onThisPage());
  }, [clientId]);
  return state.clientId === clientId ? state.run : publishRuns.current(clientId);
}
