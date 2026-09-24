import { View } from 'react-native';

import type { RosterMember } from '../../features/roster/types';
import { useOptionalTheme } from '../../theme/ThemeProvider';
import { BADGE_TONES, Badge, Card, Text } from '../ui';
import {
  formatShortDate,
  isSnoozed,
  priorityLabel,
  priorityTone,
  rosterRecencyText,
  rosterRowAccessibilityLabel,
  rosterStatusBadge,
} from './statusPresentation';

export type RosterRowProps = {
  member: RosterMember;
  onPress: (member: RosterMember) => void;
};

/**
 * One roster member on `app/roster.tsx`: name, the worst-first priority dot,
 * the status badge (tone-mapped by `statusPresentation.ts`) and a recency
 * subtitle. Reuses `BADGE_TONES` for the dot's colour so it can never drift
 * from what the badge next to it already says.
 */
export function RosterRow({ member, onPress }: RosterRowProps) {
  const { colors, tokens } = useOptionalTheme();
  const name = member.fullName ?? 'Unnamed member';
  const statusBadge = rosterStatusBadge(member.status);
  const snoozed = isSnoozed(member.snoozedUntil);
  const snoozedUntilLabel = snoozed ? formatShortDate(member.snoozedUntil) : null;
  const dotColor = colors[BADGE_TONES[priorityTone(member.priority)].fg] as string;

  return (
    <Card
      testID={`roster-row-${member.memberId}`}
      tone="soft"
      onPress={() => onPress(member)}
      accessibilityLabel={rosterRowAccessibilityLabel(member)}
      style={{ gap: tokens.space.sm }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: tokens.space.md }}>
        <View
          testID={`roster-row-priority-${member.memberId}`}
          accessible={false}
          importantForAccessibility="no"
          style={{
            width: 10,
            height: 10,
            borderRadius: 5,
            marginTop: 6,
            backgroundColor: dotColor,
          }}
        />
        <View style={{ flex: 1, gap: 2 }}>
          <Text role="label" numberOfLines={1}>
            {name}
          </Text>
          <Text role="bodySm" tone="muted" numberOfLines={1}>
            {rosterRecencyText(member)}
          </Text>
          <Text role="caption" tone="muted">
            {priorityLabel(member.priority)}
          </Text>
        </View>
        <View style={{ gap: 4, alignItems: 'flex-end' }}>
          <Badge label={statusBadge.label} tone={statusBadge.tone} icon={statusBadge.icon} />
          {snoozed ? (
            <Badge
              testID={`roster-row-snoozed-${member.memberId}`}
              label={snoozedUntilLabel ? `Snoozed until ${snoozedUntilLabel}` : 'Snoozed'}
              tone="neutral"
              icon="moon"
            />
          ) : null}
        </View>
      </View>
    </Card>
  );
}
