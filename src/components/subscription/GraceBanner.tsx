import { View } from 'react-native';

import { graceReminderCopy, type SubscriptionInfo } from '../../features/subscriptions/state';
import { Banner } from '../ui';
import { SubscribeButton } from './SubscriptionActions';

/** Payment-overdue reminder for a member in the grace window. Access continues; this only nags. */
export function GraceBanner({ info }: { info: SubscriptionInfo }) {
  const copy = graceReminderCopy(info);

  return (
    <View style={{ gap: 8 }}>
      <Banner tone="warning" title={copy.title} message={copy.body} />
      <SubscribeButton label="Renew now" variant="secondary" />
    </View>
  );
}
