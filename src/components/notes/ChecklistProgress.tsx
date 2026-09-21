import { View } from 'react-native';

import { useOptionalTheme } from '../../theme/ThemeProvider';
import { progressFraction, Text } from '../ui';

export const PROGRESS_BAR_HEIGHT = 8;

export type ChecklistProgressProps = {
  done: number;
  total: number;
  /** Already-built copy ("3 of 8 done"), announced as the bar's label. */
  label: string;
};

/**
 * How far through a published checklist the member is.
 *
 * A horizontal bar rather than the design system's `ProgressRing`: a checklist is a list, and the
 * bar sits over it at the same width, so the eye reads position rather than an abstract dial. It
 * uses `progressArc`/`progressTrack` — the two tokens kept at >= 3:1 against each other, because
 * the fill is the only thing that says how far along you are (design system §9). The number is
 * always spelled out next to it, so the bar is never the sole signal.
 *
 * Local to this stream; a shared linear progress primitive is a `uiRequests` candidate.
 */
export function ChecklistProgress({ done, total, label }: ChecklistProgressProps) {
  const { colors, tokens } = useOptionalTheme();
  const fraction = progressFraction(done, total);

  return (
    <View style={{ gap: 6 }}>
      <Text role="labelSm" tone="secondary" tabularNums>
        {label}
      </Text>
      <View
        accessibilityRole="progressbar"
        accessibilityLabel={label}
        accessibilityValue={{ min: 0, max: total, now: done }}
        style={{
          height: PROGRESS_BAR_HEIGHT,
          borderRadius: tokens.radii.pill,
          backgroundColor: colors.progressTrack,
          overflow: 'hidden',
        }}
      >
        <View
          testID="checklist-progress-fill"
          style={{
            height: PROGRESS_BAR_HEIGHT,
            width: `${Math.round(fraction * 100)}%`,
            backgroundColor: colors.progressArc,
          }}
        />
      </View>
    </View>
  );
}
