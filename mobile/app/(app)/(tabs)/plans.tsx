import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback } from 'react';

import { useDesign } from '@/design/variant';
import { TrainingScreen } from '@/features/training/training-screen';
import { resolveTrainingView, type TrainingView } from '@/features/training/training-navigation';
import { HistoryList } from '@/features/training/v2/HistoryList';
import { TrainingScreenV2 } from '@/features/training/v2/TrainingScreenV2';

const history = (header: React.ReactNode) => <HistoryList header={header} />;

export default function PlansScreen() {
  const params = useLocalSearchParams<{ view?: string | string[] }>();
  const router = useRouter();
  const design = useDesign('training');
  const view = resolveTrainingView(params.view);
  const handleViewChange = useCallback((next: TrainingView) => {
    router.setParams({ view: next });
  }, [router]);

  return design === 'v2'
    ? <TrainingScreenV2 initialView={view} onViewChange={handleViewChange} history={history} />
    : <TrainingScreen initialView={view === 'running' ? 'plan' : view} onViewChange={handleViewChange} />;
}
