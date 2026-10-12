import { useState } from 'react';
import { View } from 'react-native';

import { PAYWALL_COPY } from '../../features/subscriptions/paywallCopy';
import type { RedeemMethod } from '../../services/purchases/types';
import { Button, Input, Text } from '../ui';

export type RedeemCodeProps = {
  method: RedeemMethod;
  busy: boolean;
  disabled: boolean;
  onRedeem: (code?: string) => void;
};

/**
 * "Redeem a code" on the paywall, for legacy buyers' free month. The code is checked by the store,
 * never by the app (Apple 3.1.1): iOS opens Apple's offer-code sheet, Android opens Google Play's
 * redeem page (prefilled when a code is typed). Hidden where there is no store (web, keyless builds).
 */
export function RedeemCode({ method, busy, disabled, onRedeem }: RedeemCodeProps) {
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState('');

  if (!method) return null;

  if (method === 'sheet') {
    return (
      <View style={{ gap: 4 }} testID="paywall-redeem-section">
        <Button
          label={PAYWALL_COPY.redeem}
          variant="ghost"
          onPress={() => onRedeem()}
          loading={busy}
          disabled={disabled}
          fullWidth
          testID="paywall-redeem"
        />
        <Text role="caption" tone="muted" style={{ textAlign: 'center' }}>
          {PAYWALL_COPY.redeemHintIos}
        </Text>
      </View>
    );
  }

  if (!open) {
    return (
      <Button
        label={PAYWALL_COPY.redeem}
        variant="ghost"
        onPress={() => setOpen(true)}
        disabled={disabled}
        fullWidth
        testID="paywall-redeem"
      />
    );
  }

  return (
    <View style={{ gap: 8 }} testID="paywall-redeem-section">
      <Input
        label={PAYWALL_COPY.redeemCodeLabel}
        value={code}
        onChangeText={setCode}
        helperText={PAYWALL_COPY.redeemHintAndroid}
        autoCapitalize="characters"
        autoComplete="off"
        returnKeyType="go"
        onSubmitEditing={() => onRedeem(code)}
        disabled={disabled}
        testID="paywall-redeem-input"
      />
      <Button
        label={PAYWALL_COPY.redeemOpenPlay}
        variant="secondary"
        onPress={() => onRedeem(code)}
        loading={busy}
        disabled={disabled}
        fullWidth
        testID="paywall-redeem-open"
      />
    </View>
  );
}
