import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Keyboard, View, type TextInput } from 'react-native';

import { AuthAlert, AuthBrandHeader, AuthField } from '../../src/components/auth';
import { Button, ScreenShell, Text } from '../../src/components/ui';
import {
  PASSWORD_MIN_LENGTH,
  errorBannerTitle,
  validateEmail,
  validateNewPassword,
} from '../../src/features/auth/authForm';
import { holdAuthRouting, releaseAuthRouting } from '../../src/features/auth/authRoutingHold';
import {
  EMAIL_CODE_LENGTH,
  RESET_FALLBACK,
  RESET_SEND_FALLBACK,
  codeSentMessage,
  describeEmailCodeError,
  isRateLimitedError,
  normalizeEmailCode,
  retryAfterSeconds,
  validateEmailCode,
  validatePasswordConfirmation,
} from '../../src/features/auth/emailCode';
import { resendLabel, useResendCooldown } from '../../src/features/auth/useResendCooldown';
import { classifyError } from '../../src/components/friendlyError';
import { supabase } from '../../src/services/supabase/client';

/** Failures worth showing on step 1; anything else is answered with the neutral "sent" copy. */
function blocksSending(error: unknown): boolean {
  return isRateLimitedError(error) || classifyError(error) === 'network';
}

/**
 * Forgot password, entirely inside the app: an emailed 6-digit code instead of a deep link.
 *
 * Step 1 asks GoTrue to email a recovery code. Step 2 takes the code and the new password,
 * verifies the code (which SIGNS THE USER IN with a recovery session), then saves the password.
 * The root layout would route into the app the moment that session appears, so routing is held
 * on the signed-out side from just before `verifyOtp` until `updateUser` succeeds; leaving the
 * screen in between signs the half-finished session out again.
 */
export default function ForgotPasswordScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ email?: string }>();
  const codeRef = useRef<TextInput>(null);
  const passwordRef = useRef<TextInput>(null);
  const confirmRef = useRef<TextInput>(null);

  const [step, setStep] = useState<'email' | 'code'>('email');
  const [email, setEmail] = useState(typeof params.email === 'string' ? params.email : '');
  const [sentTo, setSentTo] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [touched, setTouched] = useState({ email: false, code: false, password: false, confirmation: false });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isResending, setIsResending] = useState(false);
  const [submitError, setSubmitError] = useState<unknown>(null);
  const [fallback, setFallback] = useState(RESET_FALLBACK);
  const [resentNotice, setResentNotice] = useState(false);
  // True once `verifyOtp` has succeeded: a recovery session exists and routing is held for it.
  // A retry after a rejected password then skips straight to `updateUser` (the code is spent).
  const [verified, setVerified] = useState(false);
  const verifiedRef = useRef(false);
  const cooldown = useResendCooldown();

  // False once the screen has unmounted. A request still in flight then finishes the cleanup
  // itself: the unmount cannot sign out a session that `verifyOtp` has not created yet.
  const mountedRef = useRef(true);

  // Drop the recovery session locally and let routing go, so nobody ends up signed in (or stuck
  // behind the hold) without having chosen a password.
  const abandonRecovery = () => {
    verifiedRef.current = false;
    void supabase.auth
      .signOut({ scope: 'local' })
      .catch(() => undefined)
      .finally(releaseAuthRouting);
  };

  // Abandoned mid-flow (back button, swipe back, "Sign in" link).
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (verifiedRef.current) abandonRecovery();
    };
  }, []);

  const errors = {
    email: validateEmail(email),
    code: verified ? null : validateEmailCode(code),
    password: validateNewPassword(password),
    confirmation: validatePasswordConfirmation(password, confirmation),
  };

  const sendCode = async (target: string): Promise<boolean> => {
    const { error } = await supabase.auth.resetPasswordForEmail(target);
    if (error && blocksSending(error)) {
      const wait = retryAfterSeconds(error);
      if (wait != null) cooldown.start(wait);
      setFallback(RESET_SEND_FALLBACK);
      setSubmitError(error);
      return false;
    }
    cooldown.start();
    return true;
  };

  const handleSendCode = async () => {
    if (isSubmitting) return;
    if (errors.email) {
      setTouched((previous) => ({ ...previous, email: true }));
      return;
    }
    Keyboard.dismiss();
    setSubmitError(null);
    setIsSubmitting(true);
    const target = email.trim();
    const sent = await sendCode(target);
    setIsSubmitting(false);
    if (!sent) return;
    setSentTo(target);
    setStep('code');
  };

  const handleResend = async () => {
    if (isResending || cooldown.remaining > 0 || verified) return;
    setSubmitError(null);
    setResentNotice(false);
    setIsResending(true);
    const sent = await sendCode(sentTo);
    setIsResending(false);
    if (sent) setResentNotice(true);
  };

  const handleUseDifferentEmail = () => {
    setStep('email');
    setCode('');
    setSubmitError(null);
    setResentNotice(false);
    setTouched((previous) => ({ ...previous, code: false }));
  };

  const handleReset = async () => {
    if (isSubmitting) return;
    if (errors.code || errors.password || errors.confirmation) {
      setTouched({ email: true, code: true, password: true, confirmation: true });
      return;
    }
    Keyboard.dismiss();
    setSubmitError(null);
    setResentNotice(false);
    setFallback(RESET_FALLBACK);
    setIsSubmitting(true);

    if (!verifiedRef.current) {
      // Hold BEFORE the request: the session is announced to the root layout inside verifyOtp.
      holdAuthRouting();
      const { error } = await supabase.auth.verifyOtp({ email: sentTo, token: code, type: 'recovery' });
      if (!mountedRef.current) {
        // Left while verifying (swipe back / hardware back): undo whatever the request created.
        if (error) releaseAuthRouting();
        else abandonRecovery();
        return;
      }
      if (error) {
        releaseAuthRouting();
        setIsSubmitting(false);
        setSubmitError(error);
        return;
      }
      verifiedRef.current = true;
      setVerified(true);
    }

    const { error: updateError } = await supabase.auth.updateUser({ password });
    // Left while saving: the unmount already signed the recovery session out and released.
    if (!mountedRef.current) return;
    if (updateError) {
      // Still held: the recovery session stays, and the next tap only retries the password.
      setIsSubmitting(false);
      setSubmitError(updateError);
      return;
    }

    verifiedRef.current = false;
    releaseAuthRouting();
    setIsSubmitting(false);
    router.replace('/');
  };

  return (
    <ScreenShell keyboardAvoiding testID="forgot-password-screen">
      <View style={{ gap: 16, paddingTop: 8, paddingBottom: 24 }}>
        <AuthBrandHeader title="Reset password" />

        {step === 'code' ? (
          <AuthAlert
            testID="forgot-password-sent"
            tone="info"
            title={resentNotice ? 'We sent a new code' : 'Check your email'}
            message={codeSentMessage(sentTo)}
          />
        ) : (
          <Text role="bodySm" tone="secondary">
            Enter the email you use for DBF Fitness and we will send you a {EMAIL_CODE_LENGTH}-digit
            code to reset your password.
          </Text>
        )}

        {submitError ? (
          <AuthAlert
            testID="forgot-password-error"
            tone="danger"
            title={errorBannerTitle(submitError)}
            message={describeEmailCodeError(submitError, fallback)}
          />
        ) : null}

        {step === 'email' ? (
          <>
            <AuthField
              testID="forgot-password-email"
              label="Email"
              value={email}
              onChangeText={setEmail}
              error={touched.email ? errors.email : null}
              onBlur={() => setTouched((previous) => ({ ...previous, email: true }))}
              keyboardType="email-address"
              autoComplete="email"
              textContentType="emailAddress"
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType="send"
              onSubmitEditing={handleSendCode}
            />
            <Button
              testID="forgot-password-send"
              label="Send code"
              onPress={handleSendCode}
              fullWidth
              disabled={isSubmitting || !email}
              loading={isSubmitting}
            />
          </>
        ) : (
          <>
            <View style={{ gap: 12 }}>
              {verified ? null : (
                <AuthField
                  testID="forgot-password-code"
                  inputRef={codeRef}
                  label={`${EMAIL_CODE_LENGTH}-digit code`}
                  value={code}
                  onChangeText={(next) => setCode(normalizeEmailCode(next))}
                  error={touched.code ? errors.code : null}
                  onBlur={() => setTouched((previous) => ({ ...previous, code: true }))}
                  keyboardType="number-pad"
                  autoComplete="one-time-code"
                  textContentType="oneTimeCode"
                  maxLength={EMAIL_CODE_LENGTH}
                  returnKeyType="next"
                  blurOnSubmit={false}
                  onSubmitEditing={() => passwordRef.current?.focus()}
                />
              )}
              <AuthField
                testID="forgot-password-new"
                inputRef={passwordRef}
                label="New password"
                value={password}
                onChangeText={setPassword}
                error={touched.password ? errors.password : null}
                helperText={`At least ${PASSWORD_MIN_LENGTH} characters, with letters and numbers.`}
                onBlur={() => setTouched((previous) => ({ ...previous, password: true }))}
                secureTextEntry
                autoComplete="new-password"
                textContentType="newPassword"
                autoCapitalize="none"
                autoCorrect={false}
                returnKeyType="next"
                blurOnSubmit={false}
                onSubmitEditing={() => confirmRef.current?.focus()}
              />
              <AuthField
                testID="forgot-password-confirm"
                inputRef={confirmRef}
                label="Confirm new password"
                value={confirmation}
                onChangeText={setConfirmation}
                error={touched.confirmation ? errors.confirmation : null}
                onBlur={() => setTouched((previous) => ({ ...previous, confirmation: true }))}
                secureTextEntry
                autoComplete="new-password"
                textContentType="newPassword"
                autoCapitalize="none"
                autoCorrect={false}
                returnKeyType="done"
                onSubmitEditing={handleReset}
              />
            </View>

            <Button
              testID="forgot-password-submit"
              label="Reset password"
              onPress={handleReset}
              fullWidth
              disabled={isSubmitting || (!verified && !code) || !password || !confirmation}
              loading={isSubmitting}
            />

            {verified ? null : (
              <View style={{ gap: 4 }}>
                <Button
                  testID="forgot-password-resend"
                  label={resendLabel(cooldown.remaining)}
                  variant="ghost"
                  onPress={handleResend}
                  fullWidth
                  disabled={cooldown.remaining > 0 || isResending || isSubmitting}
                  loading={isResending}
                />
                <Button
                  testID="forgot-password-change-email"
                  label="Use a different email"
                  variant="ghost"
                  onPress={handleUseDifferentEmail}
                  fullWidth
                  disabled={isSubmitting}
                />
              </View>
            )}
          </>
        )}

        {/* Back, not a push to /sign-in: this screen has to UNMOUNT for an abandoned recovery
            session to be signed out (a pushed sign-in on top would leave routing held). */}
        <Button
          testID="forgot-password-back"
          label="Back to sign in"
          variant="ghost"
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/sign-in'))}
          fullWidth
          disabled={isSubmitting}
        />
      </View>
    </ScreenShell>
  );
}
