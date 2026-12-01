import { View } from 'react-native';

import { useAppOffline } from '@/lib/offline-state';
import { designRadius } from '@/theme/tokens';
import { Icon, type IconName } from './Icon';
import { PillButton } from './PillButton';
import { Surface } from './Surface';
import { Text } from './Text';

/**
 * Empty and error states. A 'network' state (the default) becomes the calm "Connect to see your history"
 * while offline; a 'local' state (records on the phone) always keeps its own words.
 */
export function StateCard({ icon, title, message, actionLabel, onAction, kind = 'network' }: {
  icon: IconName; title: string; message?: string; actionLabel?: string; onAction?: () => void; kind?: 'network' | 'local';
}) {
  const offline = useAppOffline();
  const calm = offline && kind === 'network' && Boolean(onAction);
  return (
    <Surface variant="raised" style={{ padding: 20, gap: 12, alignItems: 'center', marginBottom: 12 }}>
      <Surface variant="sunken" radius="pill" style={{ width: 56, height: 56, alignItems: 'center', justifyContent: 'center', borderRadius: designRadius.pill }}>
        <Icon name={calm ? 'clock' : icon} size={24} />
      </Surface>
      <Text variant="section" accessibilityRole="header" style={{ textAlign: 'center' }}>{calm ? 'Connect to see your history' : title}</Text>
      {message && !calm ? <Text variant="body" tone="muted" style={{ textAlign: 'center' }}>{message}</Text> : null}
      {calm && onAction ? <View style={{ alignSelf: 'stretch' }}><PillButton label="Retry" onPress={onAction} /></View>
        : actionLabel && onAction ? <View style={{ alignSelf: 'stretch' }}><PillButton label={actionLabel} onPress={onAction} /></View> : null}
    </Surface>
  );
}
