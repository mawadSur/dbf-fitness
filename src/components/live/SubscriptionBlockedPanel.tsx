import { View } from 'react-native';

import type { BlockedReason } from '../../features/liveClasses/joinDecision';
import { useOptionalTheme } from '../../theme/ThemeProvider';
import { SubscribeButton } from '../subscription/SubscriptionActions';
import { Banner, Button } from '../ui';

type Props = {
  reason: BlockedReason;
  /** Class screen only: re-ask the server after the member renewed. */
  onRecheck?: () => void;
  checking?: boolean;
};

export const BLOCKED_COPY: Record<BlockedReason, { title: string; body: string; cta: string }> = {
  expired: {
    title: 'Subscription required',
    body: 'Your subscription has lapsed. Renew to join live classes again.',
    cta: 'Renew subscription',
  },
  required: {
    title: 'Subscription required',
    body: 'Live classes are for subscribed members. Subscribe to join your coach’s sessions.',
    cta: 'Subscribe',
  },
};

/**
 * Shown instead of Join when the member has no live-class access. The warning
 * `Banner` carries the icon and the words; the actions sit under it so the
 * message is never a dead end: the CTA opens the in-app paywall (`/subscribe`).
 */
export function SubscriptionBlockedPanel({ reason, onRecheck, checking = false }: Props) {
  const { tokens } = useOptionalTheme();
  const copy = BLOCKED_COPY[reason];

  return (
    <View testID="subscription-blocked" style={{ gap: tokens.space.md }}>
      <Banner tone="warning" icon="lock" title={copy.title} message={copy.body} />
      <SubscribeButton label={copy.cta} fullWidth={false} />
      {onRecheck ? (
        <Button
          label="I’ve subscribed — check again"
          variant="secondary"
          onPress={onRecheck}
          loading={checking}
        />
      ) : null}
    </View>
  );
}
