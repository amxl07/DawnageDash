import { useDesign } from '@/design/variant';
import { CheckInEditorScreen } from '@/features/checkin/CheckInEditorScreen';
import { CheckInFlowV2 } from '@/features/checkin/v2/CheckInFlowV2';

export default function DailyCheckInRoute() {
  return useDesign('checkin') === 'v2' ? <CheckInFlowV2 /> : <CheckInEditorScreen />;
}
