import { View } from 'react-native';

import type { AttentionCounts } from '../../features/roster/types';
import { useOptionalTheme } from '../../theme/ThemeProvider';
import { friendlyErrorMessage } from '../friendlyError';
import { Badge, Banner, Button, SectionHeader, Skeleton } from '../ui';
import { attentionChips } from './statusPresentation';

export type AttentionSummaryProps = {
  counts: AttentionCounts | undefined;
  isLoading: boolean;
  isAdmin: boolean;
  error: unknown;
  onRetry: () => void;
};

/**
 * The roster header's stat row: what needs a coach's attention right now, as
 * small tone-coded pills (design system §9 — every one carries an icon AND a
 * word, never colour alone). Owns its own loading/error state so a failed
 * `attention_counts()` does not block the roster list underneath it, which is
 * a separate query.
 */
export function AttentionSummary({ counts, isLoading, isAdmin, error, onRetry }: AttentionSummaryProps) {
  const { tokens } = useOptionalTheme();

  return (
    <View testID="roster-attention" style={{ gap: tokens.space.md, paddingBottom: tokens.space.md }}>
      <SectionHeader
        title="Needs your attention"
        subtitle={counts ? `${counts.total} across your roster` : undefined}
      />

      {error ? (
        <View style={{ gap: tokens.space.sm }}>
          <Banner
            tone="danger"
            title={friendlyErrorMessage(error, 'Could not load what needs your attention.')}
          />
          <Button
            testID="roster-attention-retry"
            label="Try again"
            variant="secondary"
            size="sm"
            onPress={onRetry}
          />
        </View>
      ) : isLoading ? (
        <AttentionSummarySkeleton />
      ) : counts ? (
        <View
          testID="roster-attention-chips"
          style={{ flexDirection: 'row', flexWrap: 'wrap', gap: tokens.space.sm }}
        >
          {attentionChips(counts, isAdmin).map((chip) => (
            <Badge key={chip.key} testID={`roster-attention-${chip.key}`} label={chip.label} tone={chip.tone} icon={chip.icon} />
          ))}
        </View>
      ) : null}
    </View>
  );
}

export function AttentionSummarySkeleton() {
  const { tokens } = useOptionalTheme();
  return (
    <View
      testID="roster-attention-skeleton"
      accessibilityRole="progressbar"
      accessibilityLabel="Loading what needs your attention"
      accessibilityState={{ busy: true }}
      style={{ flexDirection: 'row', flexWrap: 'wrap', gap: tokens.space.sm }}
    >
      {Array.from({ length: 4 }, (_, index) => (
        <Skeleton key={index} width={100} height={28} radius={tokens.radii.pill} />
      ))}
    </View>
  );
}
