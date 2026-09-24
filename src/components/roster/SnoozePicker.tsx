import { View } from 'react-native';

import { useOptionalTheme } from '../../theme/ThemeProvider';
import { Chip, Text } from '../ui';
import { MAX_SNOOZE_DAYS, SNOOZE_OPTIONS } from './snoozeOptions';

export type SnoozePickerProps = {
  /** True while a snooze is in flight; every chip is disabled together. */
  disabled?: boolean;
  onSelect: (days: number) => void;
  testID?: string;
};

/**
 * Quick-pick snooze durations for `app/roster/[memberId].tsx`, all inside the
 * server's 14-day cap (`snoozeOptions.ts`) — so picking one can never hit the
 * `22023 snooze_too_long` error a free date picker would risk.
 */
export function SnoozePicker({ disabled = false, onSelect, testID = 'roster-snooze-picker' }: SnoozePickerProps) {
  const { tokens } = useOptionalTheme();

  return (
    <View testID={testID} style={{ gap: tokens.space.sm }}>
      <Text role="bodySm" tone="muted">
        {`Snoozing moves this member out of your attention list for up to ${MAX_SNOOZE_DAYS} days.`}
      </Text>
      <View
        accessibilityRole="radiogroup"
        accessibilityLabel="Snooze duration"
        style={{ flexDirection: 'row', flexWrap: 'wrap', gap: tokens.space.sm }}
      >
        {SNOOZE_OPTIONS.map((option) => (
          <Chip
            key={option.days}
            testID={`roster-snooze-${option.days}`}
            label={option.label}
            disabled={disabled}
            onPress={() => onSelect(option.days)}
          />
        ))}
      </View>
    </View>
  );
}
