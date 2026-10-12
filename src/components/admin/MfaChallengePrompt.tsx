import { useState } from 'react';
import { Modal, View } from 'react-native';

import { mfaErrorMessage, normalizeTotpCode, stepUpWithTotp, TOTP_CODE_LENGTH } from '../../features/admin/mfa';
import { Banner, Button, Card, Heading, Input, Text } from '../ui';

export type MfaChallengePromptProps = {
  visible: boolean;
  /** The session is now aal2; the caller retries what failed. */
  onVerified: () => void;
  /** The admin backed out; the caller surfaces the original `mfa_required` error. */
  onCancel: () => void;
};

/**
 * "Enter your authenticator code" — shown when an admin RPC answered `mfa_required`.
 *
 * It upgrades the session with supabase.auth.mfa.challengeAndVerify (via stepUpWithTotp) and
 * hands control back; the RETRY belongs to useMfaStepUp, so this component knows nothing about
 * what was being attempted. A modal rather than a route: the admin keeps the form they were
 * filling in, and the retry runs with exactly the input they submitted.
 */
export function MfaChallengePrompt({ visible, onVerified, onCancel }: MfaChallengePromptProps) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reset = () => {
    setCode('');
    setError(null);
    setBusy(false);
  };

  const submit = async () => {
    if (busy) return;
    if (!normalizeTotpCode(code)) {
      setError(`Enter the ${TOTP_CODE_LENGTH}-digit code from your authenticator app.`);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await stepUpWithTotp(code);
      reset();
      onVerified();
    } catch (failure) {
      setBusy(false);
      setError(mfaErrorMessage(failure, 'Could not confirm that code. Try again.'));
    }
  };

  const cancel = () => {
    reset();
    onCancel();
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={cancel}>
      <View
        style={{
          flex: 1,
          justifyContent: 'center',
          padding: 16,
          backgroundColor: 'rgba(0,0,0,0.45)',
        }}
        accessibilityViewIsModal
        testID="mfa-challenge"
      >
        <Card tone="raised" padding={24} style={{ gap: 12, maxWidth: 480, width: '100%', alignSelf: 'center' }}>
          <Heading level={2}>Confirm it is you</Heading>
          <Text tone="secondary">
            This admin action needs a code from your authenticator app.
          </Text>

          {error ? <Banner tone="danger" title={error} testID="mfa-challenge-error" /> : null}

          <Input
            label="Authenticator code"
            value={code}
            onChangeText={setCode}
            keyboardType="number-pad"
            autoComplete="one-time-code"
            textContentType="oneTimeCode"
            returnKeyType="done"
            onSubmitEditing={submit}
            disabled={busy}
            testID="mfa-challenge-code"
          />

          <Button
            label="Confirm"
            onPress={submit}
            loading={busy}
            disabled={busy}
            fullWidth
            testID="mfa-challenge-submit"
          />
          <Button
            label="Cancel"
            variant="ghost"
            onPress={cancel}
            disabled={busy}
            fullWidth
            testID="mfa-challenge-cancel"
          />
        </Card>
      </View>
    </Modal>
  );
}
