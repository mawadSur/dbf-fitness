import { View } from 'react-native';

import { graceReminderCopy, type SubscriptionInfo } from '../../features/subscriptions/state';
import { ManageSubscriptionButton, SubscribeButton } from '../subscription/SubscriptionActions';
import { Badge, Text } from '../ui';
import { subscriptionChip } from './coachCardState';

/** When the current period ends, spelled out rather than an ISO string. */
export function renewalLine(info: SubscriptionInfo): string | null {
  if (!info.currentPeriodEnd || info.state === 'staff') return null;
  const date = new Date(info.currentPeriodEnd);
  if (Number.isNaN(date.getTime())) return null;
  const when = date.toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });
  return info.state === 'active' ? `Renews ${when}` : `Period ended ${when}`;
}

/**
 * The member's subscription on Profile. Members without access get Subscribe / Renew, which
 * opens the in-app paywall; an active (or grace) member gets "Manage subscription" (the store's
 * own page).
 * Staff never reach this card — Profile shows them the coaching section instead.
 */
export function SubscriptionCard({ info }: { info: SubscriptionInfo }) {
  const chip = subscriptionChip(info.state, info.graceDaysLeft);
  const copy = graceReminderCopy(info);
  const needsAction = info.state === 'grace' || info.state === 'expired' || info.state === 'none';
  const cta = info.state === 'none' ? 'Subscribe' : 'Renew';
  const renewal = renewalLine(info);

  return (
    <View style={{ gap: 10 }}>
      <View testID="subscription-chip">
        <Badge label={chip.label} tone={chip.tone} icon={chip.icon} />
      </View>
      {renewal ? (
        <Text role="bodySm" tone="muted">
          {renewal}
        </Text>
      ) : null}
      <Text role="label">{copy.title}</Text>
      <Text role="bodySm" tone="secondary">
        {copy.body}
      </Text>
      {needsAction ? <SubscribeButton label={cta} /> : null}
      {/* Grace too: a store subscription in billing retry is fixed on the store's page. */}
      {info.state === 'active' || info.state === 'grace' ? <ManageSubscriptionButton /> : null}
    </View>
  );
}
