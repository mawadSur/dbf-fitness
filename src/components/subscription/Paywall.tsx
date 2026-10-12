import { useRouter } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { View } from 'react-native';

import { PAYWALL_COPY } from '../../features/subscriptions/paywallCopy';
import type { SubscriptionState } from '../../features/subscriptions/state';
import { useSubscriptionState } from '../../features/subscriptions/useSubscriptionState';
import { getPurchasesService, type PurchasesService } from '../../services/purchases';
import { ErrorBlock, LoadingBlock } from '../coaching/StateBlock';
import { isStaffRole, useAccount } from '../coaching/useAccount';
import { Banner, Button, EmptyState, ScreenHeader, ScreenShell } from '../ui';
import { PaywallBody } from './PaywallBody';
import { ManageSubscriptionButton } from './SubscriptionActions';

export type PaywallProps = {
  /** Test seam; defaults to the process-wide adapter. */
  service?: PurchasesService;
  /** Test seam for the post-purchase poll. */
  activation?: { intervalMs?: number; timeoutMs?: number };
  /** Test seam for the re-reads after a code redemption. */
  redeemCheck?: { delaysMs?: readonly number[] };
};

/**
 * The in-app paywall (route `app/subscribe.tsx`).
 *
 * Staff never see an offer: coaches and admins are turned away with a plain explanation. A member
 * whose membership is already active gets "Manage subscription" instead of a second purchase.
 * Everyone else gets {@link PaywallBody}.
 */
export function Paywall({ service, activation, redeemCheck }: PaywallProps) {
  const router = useRouter();
  const account = useAccount();
  const subscription = useSubscriptionState();
  // The gate is decided on ENTRY. Once a purchase activates, the shared query flips to `active`
  // under us; re-gating on it would swap the "activating" view for "already a member" and drop
  // the route-back.
  // A failed read freezes as 'unknown' for the same reason.
  // (Adjusting state while rendering, the React-documented alternative to an effect.)
  const [entryState, setEntryState] = useState<SubscriptionState | 'unknown' | null>(null);
  if (entryState === null && !subscription.isLoading) {
    setEntryState(subscription.data?.state ?? 'unknown');
  }

  const close = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/(tabs)/profile');
  };

  const shell = (children: ReactNode) => (
    <ScreenShell
      testID="paywall"
      header={<ScreenHeader eyebrow={PAYWALL_COPY.eyebrow} title={PAYWALL_COPY.title} onBack={close} />}
      contentStyle={{ gap: 16 }}
    >
      {children}
    </ScreenShell>
  );

  if (account.isLoading) return shell(<LoadingBlock label="Loading your account…" />);
  if (account.isError || !account.data) {
    return shell(<ErrorBlock message="Could not load your account." onRetry={() => account.refetch()} />);
  }

  if (isStaffRole(account.data.role) || entryState === 'staff') {
    return shell(
      <EmptyState
        icon="shield"
        title={PAYWALL_COPY.staffTitle}
        message={PAYWALL_COPY.staffBody}
        actionLabel="Go back"
        onAction={close}
        testID="paywall-staff"
      />,
    );
  }

  // A failed state read must not block a purchase; only a known-active member is redirected.
  if (entryState === null) return shell(<LoadingBlock label="Checking your membership…" />);

  if (entryState === 'active') {
    return shell(
      <View style={{ gap: 12 }} testID="paywall-already-member">
        <Banner tone="success" title={PAYWALL_COPY.alreadyMemberTitle} message={PAYWALL_COPY.alreadyMemberBody} />
        <ManageSubscriptionButton />
        <Button label={PAYWALL_COPY.done} variant="ghost" onPress={close} fullWidth />
      </View>,
    );
  }

  return shell(
    <PaywallBody
      service={service ?? getPurchasesService()}
      onActivated={close}
      onClose={close}
      activation={activation}
      redeemCheck={redeemCheck}
    />,
  );
}
