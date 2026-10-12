import { View } from 'react-native';

import { subscriptionChip } from '../coaching/coachCardState';
import type { AdminSubscriptionRow } from '../../features/admin/types';
import { useOptionalTheme } from '../../theme/ThemeProvider';
import { Badge, Button, Card, Text } from '../ui';

export type SubscriptionRowProps = {
  row: AdminSubscriptionRow;
  /** True while another row's action is in flight; both quick actions are disabled. */
  disabled?: boolean;
  onMarkPaid: (row: AdminSubscriptionRow) => void;
  onCancel: (row: AdminSubscriptionRow) => void;
};

/** "Paid through <date>", or a plain word for a member who has never paid. */
export function formatPeriodEnd(iso: string | null): string {
  if (!iso) return 'No payment on file';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'No payment on file';
  const when = date.toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });
  return `Paid through ${when}`;
}

/**
 * One member's billing row on the admin subscriptions screen: name, state
 * (the SAME state-to-tone mapping `SubscriptionCard` uses, so an admin and a
 * member read the same colours for the same state), period end, and the two
 * quick actions.
 *
 * `Cancel subscription` is disabled when there is nothing to cancel (no
 * subscription row yet, or already canceled) — `admin_cancel_subscription`
 * would only fail with `subscription_not_found` for the first case, and the
 * second is already a no-op the admin does not need reminding of. It is also disabled for an
 * in-app (`provider = 'revenuecat'`) subscription: Apple / Google own that billing, so a database
 * cancel would not stop the charge and the next store renewal webhook would reactivate the row.
 * The member cancels in their store settings instead.
 */
export function SubscriptionRow({ row, disabled = false, onMarkPaid, onCancel }: SubscriptionRowProps) {
  const { tokens } = useOptionalTheme();
  const chip = subscriptionChip(row.state, row.graceDaysLeft);
  const name = row.fullName ?? 'Unknown member';
  const isStoreBilled = row.provider === 'revenuecat';
  const canCancel = !!row.status && row.status !== 'canceled' && !isStoreBilled;

  return (
    <Card testID={`admin-sub-${row.memberId}`} tone="soft" style={{ gap: tokens.space.sm }}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'flex-start',
          justifyContent: 'space-between',
          gap: tokens.space.md,
        }}
      >
        <View style={{ flex: 1, gap: 2 }}>
          <Text role="label" numberOfLines={1}>
            {name}
          </Text>
          {row.coachName ? (
            <Text role="bodySm" tone="muted" numberOfLines={1}>
              {`Coach: ${row.coachName}`}
            </Text>
          ) : null}
        </View>
        <Badge label={chip.label} tone={chip.tone} icon={chip.icon} />
      </View>

      <Text role="bodySm" tone="secondary">
        {formatPeriodEnd(row.currentPeriodEnd)}
      </Text>
      {row.cancelAtPeriodEnd ? (
        <Text role="caption" tone="muted">
          Cancels at period end
        </Text>
      ) : null}
      {isStoreBilled ? (
        <Text role="caption" tone="muted" testID={`admin-sub-store-${row.memberId}`}>
          Billed in-app (App Store / Google Play). The member cancels in their store settings.
        </Text>
      ) : null}

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: tokens.space.sm }}>
        <Button
          testID={`admin-sub-mark-paid-${row.memberId}`}
          label="Mark paid"
          variant="secondary"
          size="sm"
          disabled={disabled}
          accessibilityLabel={`Mark ${name} paid`}
          onPress={() => onMarkPaid(row)}
        />
        <Button
          testID={`admin-sub-cancel-${row.memberId}`}
          label="Cancel subscription"
          variant="danger-outline"
          size="sm"
          disabled={disabled || !canCancel}
          accessibilityLabel={
            canCancel
              ? `Cancel ${name}'s subscription`
              : isStoreBilled
                ? `${name}'s subscription is billed in-app and is canceled in their store settings`
                : `${name} has no active subscription to cancel`
          }
          onPress={() => onCancel(row)}
        />
      </View>
    </Card>
  );
}
