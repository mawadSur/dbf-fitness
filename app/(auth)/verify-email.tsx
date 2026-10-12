import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Keyboard, View } from 'react-native';

import { AuthAlert, AuthBrandHeader, AuthField } from '../../src/components/auth';
import { Button, ScreenShell } from '../../src/components/ui';
import { TERMS_VERSION } from '../../src/config/legal';
import { errorBannerTitle, validateEmail } from '../../src/features/auth/authForm';
import { holdAuthRouting, releaseAuthRouting } from '../../src/features/auth/authRoutingHold';
import {
  CONFIRM_FALLBACK,
  CONFIRM_RESEND_FALLBACK,
  EMAIL_CODE_LENGTH,
  confirmationSentMessage,
  describeEmailCodeError,
  normalizeEmailCode,
  retryAfterSeconds,
  validateEmailCode,
} from '../../src/features/auth/emailCode';
import { describeSignUpError } from '../../src/features/auth/signUpName';
import { resendLabel, useResendCooldown } from '../../src/features/auth/useResendCooldown';
import { acceptTerms } from '../../src/features/legal/api';
import { supabase } from '../../src/services/supabase/client';

type VerifyEmailParams = {
  email?: string;
  /** '1' when sign-up has just sent the email, so "Resend" starts on its cooldown. */
  sent?: string;
  /** '1' when the person ticked the terms + age boxes on sign-up in this run of the app. */
  attested?: string;
};

/**
 * "Check your email" after a sign-up that needs confirmation (hosted production has it on),
 * and the way back in for an unconfirmed account that tries to sign in.
 *
 * The person types the 6-digit code from the confirmation email, so finishing sign-up never
 * depends on a link opening the right app or a web page. A link in the same email still works
 * on the web, but nothing here waits for it.
 *
 * Terms: with confirmation on, `signUp` returns no session, so sign-up could not record the
 * terms + age attestation (the RPC is a silent no-op for a signed-out caller). It is recorded
 * here instead, once `verifyOtp` has produced a session — and routing is HELD until then, so
 * `TermsGate` does not flash a re-prompt over someone who ticked both boxes a minute ago.
 */
export default function VerifyEmailScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<VerifyEmailParams>();
  const email = typeof params.email === 'string' ? params.email.trim() : '';
  const hasEmail = validateEmail(email) == null;
  const attested = params.attested === '1';

  const [code, setCode] = useState('');
  const [touched, setTouched] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isResending, setIsResending] = useState(false);
  const [submitError, setSubmitError] = useState<unknown>(null);
  const [fallback, setFallback] = useState(CONFIRM_FALLBACK);
  const [resentNotice, setResentNotice] = useState(false);
  const cooldown = useResendCooldown(undefined, params.sent === '1');

  const codeError = validateEmailCode(code);

  const handleVerify = async () => {
    if (isSubmitting || !hasEmail) return;
    if (codeError) {
      setTouched(true);
      return;
    }
    Keyboard.dismiss();
    setSubmitError(null);
    setResentNotice(false);
    setFallback(CONFIRM_FALLBACK);
    setIsSubmitting(true);

    holdAuthRouting();
    // 'email' verifies a sign-up confirmation code (GoTrue checks the confirmation token for it).
    const { data, error } = await supabase.auth.verifyOtp({ email, token: code, type: 'email' });
    if (error || !data?.session) {
      releaseAuthRouting();
      setIsSubmitting(false);
      setSubmitError(error ?? new Error('otp_expired'));
      return;
    }

    if (attested) {
      // NON-FATAL, as on sign-up: the account is confirmed and the person HAS agreed. If this is
      // lost, `TermsGate` asks again on the next launch.
      try {
        await acceptTerms(TERMS_VERSION);
      } catch (acceptError) {
        console.warn('[auth] could not record terms acceptance', describeSignUpError(acceptError));
      }
    }

    releaseAuthRouting();
    setIsSubmitting(false);
    router.replace('/');
  };

  const handleResend = async () => {
    if (isResending || cooldown.remaining > 0 || !hasEmail) return;
    setSubmitError(null);
    setResentNotice(false);
    setIsResending(true);
    const { error } = await supabase.auth.resend({ type: 'signup', email });
    setIsResending(false);
    if (error) {
      const wait = retryAfterSeconds(error);
      if (wait != null) cooldown.start(wait);
      setFallback(CONFIRM_RESEND_FALLBACK);
      setSubmitError(error);
      return;
    }
    cooldown.start();
    setResentNotice(true);
  };

  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/sign-in'));

  if (!hasEmail) {
    return (
      <ScreenShell keyboardAvoiding testID="verify-email-screen">
        <View style={{ gap: 16, paddingTop: 8, paddingBottom: 24 }}>
          <AuthBrandHeader title="Confirm your email" />
          <AuthAlert
            testID="verify-email-missing"
            tone="info"
            title="Start from sign in"
            message="Sign in with your email and password, and we will take you to the code screen if your email still needs confirming."
          />
          <Button testID="verify-email-back" label="Back to sign in" onPress={goBack} fullWidth />
        </View>
      </ScreenShell>
    );
  }

  return (
    <ScreenShell keyboardAvoiding testID="verify-email-screen">
      <View style={{ gap: 16, paddingTop: 8, paddingBottom: 24 }}>
        <AuthBrandHeader title="Confirm your email" />

        <AuthAlert
          testID="verify-email-sent"
          tone="info"
          title={resentNotice ? 'We sent a new code' : 'Check your email'}
          message={confirmationSentMessage(email)}
        />

        {submitError ? (
          <AuthAlert
            testID="verify-email-error"
            tone="danger"
            title={errorBannerTitle(submitError)}
            message={describeEmailCodeError(submitError, fallback)}
          />
        ) : null}

        <AuthField
          testID="verify-email-code"
          label={`${EMAIL_CODE_LENGTH}-digit code`}
          value={code}
          onChangeText={(next) => setCode(normalizeEmailCode(next))}
          error={touched ? codeError : null}
          onBlur={() => setTouched(true)}
          keyboardType="number-pad"
          autoComplete="one-time-code"
          textContentType="oneTimeCode"
          maxLength={EMAIL_CODE_LENGTH}
          returnKeyType="done"
          onSubmitEditing={handleVerify}
        />

        <Button
          testID="verify-email-submit"
          label="Confirm email"
          onPress={handleVerify}
          fullWidth
          disabled={isSubmitting || !code}
          loading={isSubmitting}
        />

        <View style={{ gap: 4 }}>
          <Button
            testID="verify-email-resend"
            label={resendLabel(cooldown.remaining)}
            variant="ghost"
            onPress={handleResend}
            fullWidth
            disabled={cooldown.remaining > 0 || isResending || isSubmitting}
            loading={isResending}
          />
          <Button
            testID="verify-email-back"
            label="Back"
            variant="ghost"
            onPress={goBack}
            fullWidth
            disabled={isSubmitting}
          />
        </View>
      </View>
    </ScreenShell>
  );
}
