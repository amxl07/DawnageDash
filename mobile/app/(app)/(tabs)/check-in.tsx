import { useDesign } from '@/design/variant';
import { CheckInHub } from '@/features/checkin/CheckInHub';
import { CheckInHubV2 } from '@/features/checkin/v2/CheckInHubV2';

export default function CheckInRoute() {
  return useDesign('checkin') === 'v2' ? <CheckInHubV2 /> : <CheckInHub />;
}
