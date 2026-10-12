import { View } from 'react-native';

import { graceBannerText, graceNoticeFacts } from '../../features/liveClasses/graceCopy';
import { graceReminderCopy, type SubscriptionInfo } from '../../features/subscriptions/state';
import { useOptionalTheme } from '../../theme/ThemeProvider';
import { SubscribeButton } from '../subscription/SubscriptionActions';
import { Banner, Button, Card, Icon, Text } from '../ui';

/** Pre-join payment reminder for a member in the grace window. Shown on EVERY join. */
export function GraceNotice({
  info,
  onJoinAnyway,
  onDismiss,
  joining = false,
}: {
  info: SubscriptionInfo;
  onJoinAnyway: () => void;
  /** Back out to the Join button without joining. */
  onDismiss?: () => void;
  joining?: boolean;
}) {
  const { colors, tokens } = useOptionalTheme();
  const copy = graceReminderCopy(info);
  const facts = graceNoticeFacts(info);

  return (
    <Card testID="grace-notice" tone="raised" style={{ gap: tokens.space.md }}>
      <Banner tone="warning" title={copy.title} message={copy.body} />

      <View style={{ gap: tokens.space.xs }}>
        {facts.map((fact) => (
          <View key={fact} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Icon name="clock" size={16} color={colors.warning} />
            <Text role="labelSm" tone="warning">
              {fact}
            </Text>
          </View>
        ))}
      </View>

      <SubscribeButton label="Renew now" fullWidth={false} testID="grace-renew" />
      <Button
        label={joining ? 'Joining…' : 'Join anyway'}
        variant="secondary"
        onPress={onJoinAnyway}
        loading={joining}
      />
      {onDismiss ? (
        <Button label="Not now" variant="ghost" onPress={onDismiss} disabled={joining} />
      ) : null}
    </Card>
  );
}

/** Persistent in-call banner. Sits in normal flow above the video so it never pushes controls off screen. */
export function GraceBanner({ info }: { info: SubscriptionInfo }) {
  const { tokens } = useOptionalTheme();

  return (
    <View testID="grace-banner" style={{ gap: tokens.space.sm }}>
      <Banner tone="warning" title={graceBannerText(info)} />
      <SubscribeButton
        label="Renew"
        variant="ghost"
        size="sm"
        fullWidth={false}
        accessibilityLabel="Renew subscription"
        testID="grace-banner-renew"
      />
    </View>
  );
}
