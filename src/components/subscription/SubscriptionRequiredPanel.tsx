import { View } from 'react-native';

import { Banner, Button, Card } from '../ui';
import { SubscribeButton } from './SubscriptionActions';

type Props = {
  /** `expired`: had a subscription that lapsed past the grace window. `none`: never subscribed. */
  state: 'expired' | 'none';
  onRecheck?: () => void;
  checking?: boolean;
};

export const REQUIRED_COPY = {
  expired: {
    title: 'Your membership has lapsed',
    body: 'Renew your membership to read your workout notes again.',
    cta: 'Renew membership',
  },
  none: {
    title: 'Workout notes are for members',
    body: 'Become a member to read the workout notes from your classes.',
    cta: 'Subscribe',
  },
} as const;

/**
 * Shown in place of workout notes when the member has no access.
 *
 * The reason is a `Banner` (alert role, icon + words, so it is announced and never signalled by
 * colour alone) inside a card that carries the way out: the in-app paywall (`/subscribe`), which
 * sells through the App Store / Google Play. Access itself is still decided by the server.
 */
export function SubscriptionRequiredPanel({ state, onRecheck, checking = false }: Props) {
  const copy = REQUIRED_COPY[state];

  return (
    <Card padding={16} testID="subscription-required">
      <View style={{ gap: 12 }}>
        <Banner tone="warning" title={copy.title} message={copy.body} icon="lock" />
        <SubscribeButton label={copy.cta} />
        {onRecheck ? (
          <Button
            label="I’ve subscribed — check again"
            variant="secondary"
            onPress={onRecheck}
            loading={checking}
            fullWidth
          />
        ) : null}
      </View>
    </Card>
  );
}
