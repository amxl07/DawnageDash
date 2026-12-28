import { View } from 'react-native';

import { Icon, Surface, Text, useDesignTheme, type IconName } from '@/design';
import { targetText, WEEKDAYS, type RunState } from '../../../../../shared/running-plan';
import { loggedText, type RunItem } from '../running-model';
import { CardTitle, LINE, RunButton, RunCardSurface, RunChip } from './parts';

export const STATE_WORDS: Record<RunState, { label: string; tone: 'muted' | 'brand' | 'success'; icon?: IconName }> = {
  done: { label: 'Done', tone: 'success', icon: 'check' },
  today: { label: 'Today', tone: 'brand' },
  planned: { label: 'To do', tone: 'muted' },
  missed: { label: 'Missed', tone: 'muted' },
  stopped: { label: 'Not done', tone: 'muted' },
};

/** `log`: how this run can be logged from here, if at all. */
export function RunCard({ item, number, log: logging, onOpen, onLog, onRetry }: {
  item: RunItem; number: number; log: 'large' | 'text' | null; onOpen: () => void; onLog: () => void; onRetry: () => void;
}) {
  const { colors } = useDesignTheme();
  const { run, log, state } = item;
  const day = WEEKDAYS[run.day - 1];
  const title = item.gone ? day : `Run ${number} · ${day}`;
  // Beside what was done stands what the client was asked to do, whatever the plan says now.
  const target = log ? `${log.planned.type} · ${targetText(log.planned)} planned` : [run.type, targetText(run), run.effort === null ? null : `Effort ${run.effort}`].filter(Boolean).join(' · ');
  return (
    <RunCardSurface>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flexShrink: 1 }}>
          <Surface variant="sunken" radius="pill" style={{ width: 34, height: 34, alignItems: 'center', justifyContent: 'center' }}><Icon name="run" size={18} color={colors.brandInk} /></Surface>
          <CardTitle>{title}</CardTitle>
        </View>
        <RunChip {...STATE_WORDS[state]} />
      </View>
      <Text tone="muted" style={{ ...LINE, marginTop: 7 }}>{target}</Text>
      {log ? <Text variant="bodyStrong" style={{ ...LINE, marginTop: 4 }}>{loggedText(log)}</Text> : null}
      {item.gone ? <Text tone="muted" style={{ marginTop: 4 }}>Not in the plan any more</Text> : null}
      {log?.delivery === 'queued' ? <Text tone="brandInk" style={{ marginTop: 6 }}>Saved on this phone. It will be sent when you’re online.</Text> : null}
      {log?.delivery === 'blocked' ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 }}>
          <Text tone="danger" style={{ flexShrink: 1 }}>This run couldn’t be sent.</Text>
          <RunButton label="Try again" about={title} onPress={onRetry} />
        </View>
      ) : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginTop: 6 }}>
        {logging ? <RunButton label={state === 'missed' || state === 'stopped' ? 'Log it anyway' : 'Log run'} about={title} large={logging === 'large'} testID={logging === 'large' ? 'log-run-large' : undefined} onPress={onLog} /> : null}
        {item.reply ? <RunChip label="Coach replied" tone="brand" /> : null}
        {log && log.pain !== 'none' ? <RunChip label="Pain reported" tone="danger" /> : null}
        <View style={{ marginLeft: 'auto' }}><RunButton label={log ? 'View run' : 'See details'} about={title} onPress={onOpen} /></View>
      </View>
    </RunCardSurface>
  );
}
