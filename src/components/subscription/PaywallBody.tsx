import { ActivityIndicator, Platform, View } from 'react-native';

import { PRIVACY_URL, TERMS_URL } from '../../config/legal';
import {
  introLine,
  MEMBERSHIP_BENEFITS,
  MEMBERSHIP_NAME,
  PAYWALL_COPY,
  planName,
  priceLine,
  subscriptionDisclosure,
} from '../../features/subscriptions/paywallCopy';
import { usePaywall } from '../../features/subscriptions/usePaywall';
import type { PaywallPackage, PurchasesService } from '../../services/purchases/types';
import { useOptionalTheme } from '../../theme/ThemeProvider';
import { ErrorBlock, LoadingBlock } from '../coaching/StateBlock';
import { LegalTextLink } from '../legal/LegalTextLink';
import { Banner, Button, Card, EmptyState, Heading, Icon, ListRow, Text } from '../ui';
import { RedeemCode } from './RedeemCode';

export type PaywallBodyProps = {
  service: PurchasesService;
  onActivated: () => void;
  onClose: () => void;
  activation?: { intervalMs?: number; timeoutMs?: number };
  redeemCheck?: { delaysMs?: readonly number[] };
};

function Benefit({ children }: { children: string }) {
  const { colors } = useOptionalTheme();
  return (
    <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start' }}>
      <View style={{ paddingTop: 2 }}>
        <Icon name="check" size={16} color={colors.brand} />
      </View>
      <Text role="bodySm" tone="secondary" style={{ flex: 1 }}>
        {children}
      </Text>
    </View>
  );
}

/** A selectable plan. The radio state is in the label as well as the icon (never colour alone). */
function PlanRow({
  pkg,
  selected,
  disabled,
  onSelect,
}: {
  pkg: PaywallPackage;
  selected: boolean;
  disabled: boolean;
  onSelect: () => void;
}) {
  const { colors } = useOptionalTheme();
  const name = planName(pkg);
  const price = priceLine(pkg);
  return (
    <ListRow
      title={name}
      subtitle={price}
      leading={
        selected ? (
          <Icon name="check-circle" size={24} color={colors.brand} />
        ) : (
          <View
            style={{ width: 24, height: 24, borderRadius: 12, borderWidth: 2, borderColor: colors.borderStrong }}
          />
        )
      }
      onPress={onSelect}
      disabled={disabled}
      showChevron={false}
      accessibilityLabel={`${name} plan, ${price}${selected ? ', selected' : ''}`}
      style={{ borderRadius: 12, borderWidth: selected ? 2 : 1, borderColor: selected ? colors.brand : colors.borderSoft }}
      testID={`plan-${pkg.identifier}`}
    />
  );
}

/** Apple 3.1.2: the renewal terms and working Terms / Privacy links, right above the buttons. */
function Disclosure({ selected }: { selected: PaywallPackage | null }) {
  return (
    <View style={{ gap: 6 }} testID="paywall-disclosure">
      {subscriptionDisclosure(Platform.OS, selected).map((line) => (
        <Text key={line} role="caption" tone="muted">
          {line}
        </Text>
      ))}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 16 }}>
        <LegalTextLink
          label="Terms of Use"
          url={TERMS_URL}
          target="the terms of use"
          testID="paywall-terms"
        />
        <LegalTextLink
          label="Privacy Policy"
          url={PRIVACY_URL}
          target="the privacy policy"
          testID="paywall-privacy"
        />
      </View>
    </View>
  );
}

/**
 * Everything below the paywall header for a member who may buy: plans, disclosures, Subscribe,
 * Restore, and the post-purchase "activating" wait while the webhook reaches the server.
 */
export function PaywallBody({ service, onActivated, onClose, activation, redeemCheck }: PaywallBodyProps) {
  const { colors } = useOptionalTheme();
  const paywall = usePaywall({ service, onActivated, activation, redeemCheck });
  const { phase, offering, selected, busy, notice } = paywall;
  const intro = selected ? introLine(selected) : null;

  if (phase === 'loading') return <LoadingBlock label="Loading membership plans…" />;

  if (phase === 'unavailable') {
    // Neutral on purpose: no external link, no "pay elsewhere" (Apple 3.1.1 / Play Payments).
    return (
      <EmptyState
        icon="lock"
        title={PAYWALL_COPY.unavailableTitle}
        message={PAYWALL_COPY.unavailableBody}
        actionLabel="Go back"
        onAction={onClose}
        testID="paywall-unavailable"
      />
    );
  }

  if (phase === 'error') {
    return <ErrorBlock message={PAYWALL_COPY.loadError} onRetry={() => void paywall.reload()} />;
  }

  if (phase === 'activating') {
    return (
      <Card testID="paywall-activating">
        <View style={{ gap: 12, alignItems: 'center', paddingVertical: 16 }}>
          <ActivityIndicator color={colors.brand} />
          <Heading level={3}>{PAYWALL_COPY.activatingTitle}</Heading>
          <Text role="bodySm" tone="secondary" style={{ textAlign: 'center' }}>
            {paywall.activationSource === 'redeem' ? PAYWALL_COPY.redeemActivatingBody : PAYWALL_COPY.activatingBody}
          </Text>
        </View>
      </Card>
    );
  }

  if (phase === 'pending') {
    return (
      <View style={{ gap: 12 }} testID="paywall-pending">
        <Banner tone="info" title={PAYWALL_COPY.pendingTitle} message={PAYWALL_COPY.pendingBody} />
        <Button label={PAYWALL_COPY.checkAgain} onPress={() => void paywall.checkAgain()} fullWidth />
        <Button label={PAYWALL_COPY.done} variant="ghost" onPress={onClose} fullWidth />
      </View>
    );
  }

  return (
    <View style={{ gap: 16 }} testID="paywall-ready">
      <Card>
        <View style={{ gap: 12 }}>
          <Heading level={2}>{MEMBERSHIP_NAME}</Heading>
          <View style={{ gap: 6 }}>
            {MEMBERSHIP_BENEFITS.map((line) => (
              <Benefit key={line}>{line}</Benefit>
            ))}
          </View>
        </View>
      </Card>

      <View style={{ gap: 8 }} accessibilityRole="radiogroup" accessibilityLabel="Membership plans">
        {offering?.packages.map((pkg) => (
          <PlanRow
            key={pkg.identifier}
            pkg={pkg}
            selected={pkg.identifier === selected?.identifier}
            disabled={busy !== null}
            onSelect={() => paywall.select(pkg.identifier)}
          />
        ))}
      </View>

      {/* The renewal price stays the prominent figure on the plan row (Apple 3.1.2); the offer is secondary. */}
      {intro ? (
        <Text role="bodySm" tone="secondary" testID="paywall-intro">
          {intro}
        </Text>
      ) : null}

      {notice ? <Banner tone={notice.tone} title={notice.text} testID="paywall-notice" /> : null}

      <Disclosure selected={selected} />

      <View style={{ gap: 8 }}>
        <Button
          label={PAYWALL_COPY.subscribe}
          accessibilityLabel={selected ? `Subscribe, ${priceLine(selected)}` : PAYWALL_COPY.subscribe}
          onPress={() => void paywall.subscribe()}
          loading={busy === 'purchase'}
          disabled={!selected || busy !== null}
          fullWidth
          testID="paywall-subscribe"
        />
        <Button
          label={PAYWALL_COPY.restore}
          variant="ghost"
          onPress={() => void paywall.restore()}
          loading={busy === 'restore'}
          disabled={busy !== null}
          fullWidth
          testID="paywall-restore"
        />
        <RedeemCode
          method={paywall.redeemMethod}
          busy={busy === 'redeem'}
          disabled={busy !== null}
          onRedeem={(code) => void paywall.redeem(code)}
        />
      </View>
    </View>
  );
}
