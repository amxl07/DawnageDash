import { AlertCircle } from '@/components/icons/lucide';
import { View } from 'react-native';

import { useAppOffline } from '@/lib/offline-state';
import { iconSize, spacing, useTheme } from '@/theme';
import { Button } from './Button';
import { Text } from './Text';

type Props = {
  title?: string;
  /** Say what to do next, not the raw error code. */
  message?: string;
  onRetry?: () => void;
  /** Distinguishes independent retry actions visually and to assistive technology. */
  retryLabel?: string;
  /**
   * 'network' (default): server data. Offline it becomes the calm "Connect to see your history" state.
   * 'local': a problem with records on the phone, whose recovery message must always show.
   */
  kind?: 'network' | 'local';
};

export function ErrorState({
  title = "That didn't load",
  message = 'Check your connection and try again.',
  onRetry,
  retryLabel = 'Retry',
  kind = 'network',
}: Props) {
  const { colors } = useTheme();
  const offline = useAppOffline();
  if (offline && kind === 'network') {
    // Outside the gym-ready pack: nothing is wrong, the phone just needs a connection.
    return (
      <View style={{ alignItems: 'center', paddingVertical: spacing.xl, gap: spacing.md }}>
        <Text variant="h2" style={{ textAlign: 'center' }}>Connect to see your history</Text>
        {onRetry ? <Button label="Retry" variant="secondary" onPress={onRetry} /> : null}
      </View>
    );
  }
  return (
    <View style={{ alignItems: 'center', paddingVertical: spacing.xl, gap: spacing.md }}>
      <AlertCircle size={iconSize.xl} color={colors.primary} strokeWidth={2} accessible={false} />
      <Text variant="h2" style={{ textAlign: 'center' }}>
        {title}
      </Text>
      <Text variant="bodySm" tone="muted" style={{ textAlign: 'center' }}>
        {message}
      </Text>
      {onRetry ? (
        <Button
          label={retryLabel}
          variant="secondary"
          onPress={onRetry}
          style={{ marginTop: spacing.sm }}
        />
      ) : null}
    </View>
  );
}
