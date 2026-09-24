import { View } from 'react-native';

import { useOptionalTheme } from '../../theme/ThemeProvider';
import { Banner, Button, Chip, FixedFooter, Heading, Input, Text } from '../ui';
import { REVIEW_RESOLUTIONS, reviewNeedsConfirmation, type ReviewFlowState, type ReviewResolution } from './reportFlow';
import { statusBadge } from './reportPresentation';

export type ReviewPanelProps = {
  /** Never called with `{ status: 'idle' }` -- the screen only mounts this while a report is selected. */
  flow: Exclude<ReviewFlowState, { status: 'idle' }>;
  noteError: string | null;
  onChangeResolution: (resolution: ReviewResolution) => void;
  onChangeNote: (note: string) => void;
  onSubmit: () => void;
  onConfirm: () => void;
  onCancel: () => void;
};

/**
 * The review action's confirmation flow, as a `FixedFooter` sheet (same
 * pattern as `src/components/coaching/ConfirmPanel.tsx`): pick a resolution and
 * an optional note, then -- for `reviewed`/`actioned`, which write a `warn`
 * audit row against the member -- confirm before the RPC fires. `dismissed`
 * submits straight from the edit step; see `reviewNeedsConfirmation`.
 */
export function ReviewPanel({ flow, noteError, onChangeResolution, onChangeNote, onSubmit, onConfirm, onCancel }: ReviewPanelProps) {
  const { tokens } = useOptionalTheme();
  const saving = flow.status === 'saving';

  if (flow.status === 'done') {
    return (
      <FixedFooter testID="review-panel-done">
        <Banner
          tone="success"
          title={`${statusBadge(flow.resolution).label} -- ${flow.reportedName}'s report is closed.`}
        />
      </FixedFooter>
    );
  }

  if (flow.status === 'confirming') {
    const label = statusBadge(flow.resolution).label;
    return (
      <FixedFooter testID="review-panel-confirm">
        <View accessibilityViewIsModal style={{ gap: 12 }}>
          <Heading level={3}>{`Mark ${label.toLowerCase()} for ${flow.reportedName}?`}</Heading>
          <Text role="bodySm" tone="secondary">
            This records a warning on {flow.reportedName}&apos;s account in the moderation audit.
          </Text>
          <Button
            testID="review-confirm"
            label={`Confirm: ${label}`}
            onPress={onConfirm}
            disabled={saving}
            loading={saving}
            fullWidth
          />
          <Button testID="review-cancel" label="Cancel" variant="ghost" onPress={onCancel} disabled={saving} fullWidth />
        </View>
      </FixedFooter>
    );
  }

  // 'editing' or 'error'
  const errorMessage = flow.status === 'error' ? flow.message : null;
  const needsConfirm = reviewNeedsConfirmation(flow.resolution);

  return (
    <FixedFooter testID="review-panel">
      <View accessibilityViewIsModal style={{ gap: 12 }}>
        <Heading level={3}>{`Review report about ${flow.reportedName}`}</Heading>

        <View
          testID="review-resolution-group"
          accessibilityRole="radiogroup"
          accessibilityLabel="Resolution"
          style={{ flexDirection: 'row', flexWrap: 'wrap', gap: tokens.space.sm }}
        >
          {REVIEW_RESOLUTIONS.map((resolution) => {
            const badge = statusBadge(resolution);
            return (
              <Chip
                key={resolution}
                testID={`review-resolution-${resolution}`}
                label={badge.label}
                selectionRole="radio"
                selected={flow.resolution === resolution}
                onPress={() => onChangeResolution(resolution)}
              />
            );
          })}
        </View>

        <Input
          testID="review-note"
          label="Note"
          value={flow.note}
          onChangeText={onChangeNote}
          placeholder="Optional -- visible in the moderation audit"
          error={noteError ?? undefined}
          multiline
        />

        {errorMessage ? <Banner tone="danger" title={errorMessage} /> : null}

        <Button
          testID="review-submit"
          label={needsConfirm ? 'Continue' : 'Dismiss report'}
          onPress={onSubmit}
          disabled={saving}
          loading={saving}
          fullWidth
        />
        <Button testID="review-cancel" label="Cancel" variant="ghost" onPress={onCancel} disabled={saving} fullWidth />
      </View>
    </FixedFooter>
  );
}
