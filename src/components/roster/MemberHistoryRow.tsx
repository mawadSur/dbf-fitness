import { View } from 'react-native';

import type { MemberHistoryEntry } from '../../features/roster/types';
import { useOptionalTheme } from '../../theme/ThemeProvider';
import { Card, Text } from '../ui';
import { formatHistoryDate, historyDayLabel, historyEffortLabel } from './memberHistory';

export type MemberHistoryRowProps = {
  entry: MemberHistoryEntry;
};

/** One completed session on `app/roster/[memberId].tsx`'s history list. */
export function MemberHistoryRow({ entry }: MemberHistoryRowProps) {
  const { tokens } = useOptionalTheme();
  const exerciseLabel = `${entry.exercisesLogged} ${entry.exercisesLogged === 1 ? 'exercise' : 'exercises'} logged`;

  return (
    <Card testID={`roster-history-${entry.completionId}`} tone="soft" style={{ gap: 4 }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: tokens.space.sm }}>
        <Text role="label" numberOfLines={1} style={{ flex: 1 }}>
          {historyDayLabel(entry)}
        </Text>
        <Text role="bodySm" tone="muted">
          {formatHistoryDate(entry.completedAt)}
        </Text>
      </View>
      <Text role="bodySm" tone="secondary">
        {`Effort ${historyEffortLabel(entry.effortScore)} · ${exerciseLabel}`}
      </Text>
    </Card>
  );
}
