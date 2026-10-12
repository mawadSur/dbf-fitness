import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { canManageSubscription, openManageSubscription } from '../../services/purchases';
import { Button, Text, type ButtonVariant } from '../ui';

/** The in-app paywall route. Every Subscribe / Renew affordance in the app goes here. */
export const SUBSCRIBE_ROUTE = '/subscribe';

/**
 * "Subscribe" / "Renew" — opens the in-app paywall (app/subscribe.tsx), which sells through the
 * App Store / Google Play. Only rendered for members without access; staff state never reaches
 * a subscription surface, and the paywall itself turns staff away.
 */
export function SubscribeButton({
  label = 'Subscribe',
  variant = 'primary',
  size,
  fullWidth = true,
  accessibilityLabel,
  testID = 'subscribe-cta',
}: {
  label?: string;
  variant?: ButtonVariant;
  size?: 'sm' | 'md';
  fullWidth?: boolean;
  accessibilityLabel?: string;
  testID?: string;
}) {
  const router = useRouter();
  return (
    <Button
      label={label}
      variant={variant}
      size={size}
      onPress={() => router.push(SUBSCRIBE_ROUTE)}
      fullWidth={fullWidth}
      accessibilityLabel={accessibilityLabel}
      testID={testID}
    />
  );
}

export const MANAGE_SUBSCRIPTION_FAILED =
  'Could not open the store. Manage your subscription in your App Store or Google Play settings.';

/**
 * "Manage subscription" — RevenueCat's `managementURL` for this customer, falling back to the
 * platform's own subscriptions page. Renders nothing where there is no store (web).
 */
export function ManageSubscriptionButton({
  variant = 'secondary',
  testID = 'manage-subscription',
}: {
  variant?: ButtonVariant;
  testID?: string;
}) {
  const [failed, setFailed] = useState(false);
  if (!canManageSubscription()) return null;

  return (
    <View style={{ gap: 6 }}>
      <Button
        label="Manage subscription"
        variant={variant}
        trailingIcon="external-link"
        accessibilityHint="Opens your store subscription settings"
        onPress={() => {
          void (async () => setFailed(!(await openManageSubscription())))();
        }}
        fullWidth
        testID={testID}
      />
      {failed ? (
        <Text role="bodySm" tone="danger" testID={`${testID}-error`}>
          {MANAGE_SUBSCRIPTION_FAILED}
        </Text>
      ) : null}
    </View>
  );
}
