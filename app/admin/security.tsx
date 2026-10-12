import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Platform, View } from 'react-native';
import { SvgXml } from 'react-native-svg';

import { ErrorBlock, LoadingBlock } from '../../src/components/coaching/StateBlock';
import { useAccount } from '../../src/components/coaching/useAccount';
import {
  Badge,
  Banner,
  Button,
  Card,
  EmptyState,
  Input,
  ScreenHeader,
  ScreenShell,
  SectionHeader,
  Text,
} from '../../src/components/ui';
import {
  enrollTotp,
  listTotpFactors,
  mfaErrorMessage,
  normalizeTotpCode,
  TOTP_CODE_LENGTH,
  unenrollFactor,
  verifyTotpEnrollment,
  type TotpEnrollment,
} from '../../src/features/admin/mfa';
import { useMfaStepUp } from '../../src/features/admin/useMfaStepUp';

const MFA_FACTORS_QUERY_KEY = ['admin', 'mfa', 'factors'] as const;

const QR_SIZE = 200;

/**
 * Admin security: enrol, verify and remove the authenticator (TOTP) factor that the admin RPCs
 * step up to.
 *
 * Once an admin has a VERIFIED factor, every admin RPC demands an aal2 session
 * (public.admin_gate, 20260921130000) — so finishing enrolment here is what turns step-up on
 * for this account. The policy switch itself, public.admin_mfa_required(), is NOT touched.
 */
export default function AdminSecurityScreen() {
  const router = useRouter();
  const account = useAccount();

  const goBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/(tabs)');
  };

  const shell = (children: ReactNode) => (
    <ScreenShell
      keyboardAvoiding
      testID="admin-security"
      header={<ScreenHeader eyebrow="Admin" title="Admin security" onBack={goBack} />}
      contentStyle={{ gap: 16 }}
    >
      {children}
    </ScreenShell>
  );

  if (account.isLoading) return shell(<LoadingBlock label="Loading your account…" />);
  if (account.isError) {
    return shell(<ErrorBlock message="Could not load your account." onRetry={() => account.refetch()} />);
  }
  // UI shaping only: GoTrue lets any user manage their own factors, and the admin RPCs gate
  // themselves server-side. This just keeps a screen about admin step-up away from members.
  if (account.data?.role !== 'admin') {
    return shell(
      <EmptyState
        icon="lock"
        title="Admins only"
        message="Admin security is only for DBF admins."
        actionLabel="Go back"
        onAction={goBack}
        testID="admin-security-forbidden"
      />
    );
  }

  return shell(<FactorManager />);
}

function FactorManager() {
  const queryClient = useQueryClient();
  const mfa = useMfaStepUp();
  const factors = useQuery({ queryKey: MFA_FACTORS_QUERY_KEY, queryFn: listTotpFactors });
  const [enrollment, setEnrollment] = useState<TotpEnrollment | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const refresh = () => queryClient.invalidateQueries({ queryKey: MFA_FACTORS_QUERY_KEY });

  const attempt = async (key: string, task: () => Promise<void>, fallback: string) => {
    setBusy(key);
    setError(null);
    setNotice(null);
    try {
      await task();
    } catch (failure) {
      setError(mfaErrorMessage(failure, fallback));
    } finally {
      setBusy(null);
    }
  };

  const startEnrollment = () =>
    attempt(
      'enroll',
      async () => {
        setCode('');
        setEnrollment(await enrollTotp());
      },
      'Could not start the authenticator set-up.'
    );

  const confirmEnrollment = () => {
    if (!enrollment) return;
    if (!normalizeTotpCode(code)) {
      setError(`Enter the ${TOTP_CODE_LENGTH}-digit code from your authenticator app.`);
      return;
    }
    return attempt(
      'verify',
      async () => {
        await verifyTotpEnrollment(enrollment.factorId, code);
        setEnrollment(null);
        setCode('');
        setNotice('Authenticator added. Admin actions will now ask for a code when needed.');
        await refresh();
      },
      'Could not confirm that code.'
    );
  };

  const cancelEnrollment = () => {
    if (!enrollment) return;
    const { factorId } = enrollment;
    return attempt(
      'cancel',
      async () => {
        setEnrollment(null);
        setCode('');
        // The half-made factor is useless; remove it now rather than at the next attempt.
        await unenrollFactor(factorId).catch(() => undefined);
        await refresh();
      },
      'Could not cancel the set-up.'
    );
  };

  const remove = (factorId: string) =>
    attempt(
      factorId,
      async () => {
        // Removing a VERIFIED factor needs aal2; the step-up prompt covers an aal1 session.
        await mfa.run(() => unenrollFactor(factorId));
        setNotice('Authenticator removed.');
        await refresh();
      },
      'Could not remove that authenticator.'
    );

  const verified = (factors.data ?? []).filter((factor) => factor.verified);

  return (
    <>
      <Text tone="secondary">
        Protect member billing and moderation with a code from an authenticator app (1Password,
        Google Authenticator, Authy). Once one is added, admin actions ask for a code at the start
        of each session.
      </Text>

      {error ? <Banner tone="danger" title={error} testID="admin-security-error" /> : null}
      {notice ? <Banner tone="success" title={notice} testID="admin-security-notice" /> : null}

      <Card>
        <View style={{ gap: 12 }}>
          <SectionHeader title="Authenticators" />
          {factors.isLoading ? (
            <LoadingBlock label="Loading authenticators…" />
          ) : factors.isError ? (
            <ErrorBlock message="Could not load your authenticators." onRetry={() => factors.refetch()} />
          ) : verified.length === 0 ? (
            <Text tone="secondary" testID="admin-security-none">
              No authenticator yet. Admin actions run without a code until you add one.
            </Text>
          ) : (
            verified.map((factor) => (
              <View
                key={factor.id}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}
                testID={`factor-${factor.id}`}
              >
                <View style={{ flex: 1, gap: 4 }}>
                  <Text>{factor.friendlyName ?? 'Authenticator app'}</Text>
                  <Badge label="Verified" tone="success" icon="check-circle" />
                </View>
                <Button
                  label="Remove"
                  variant="danger-outline"
                  size="sm"
                  accessibilityLabel={`Remove ${factor.friendlyName ?? 'authenticator app'}`}
                  loading={busy === factor.id}
                  disabled={busy !== null}
                  onPress={() => void remove(factor.id)}
                  testID={`factor-remove-${factor.id}`}
                />
              </View>
            ))
          )}
        </View>
      </Card>

      {enrollment ? (
        <Card testID="admin-security-enroll">
          <View style={{ gap: 12 }}>
            <SectionHeader title="Add an authenticator" />
            <Text tone="secondary">
              Scan this code with your authenticator app, or type the key below into it. Then enter
              the {TOTP_CODE_LENGTH}-digit code it shows.
            </Text>
            <View
              style={{ alignSelf: 'center', padding: 12, backgroundColor: '#FFFFFF', borderRadius: 12 }}
              accessible
              accessibilityRole="image"
              accessibilityLabel="QR code for your authenticator app"
              testID="admin-security-qr"
            >
              <SvgXml xml={enrollment.qrCodeSvg} width={QR_SIZE} height={QR_SIZE} />
            </View>
            <Text role="caption" tone="muted">
              Set-up key
            </Text>
            <Text selectable style={{ fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace', letterSpacing: 1 }} testID="admin-security-secret">
              {enrollment.secret}
            </Text>
            <Input
              label="Code from the app"
              value={code}
              onChangeText={setCode}
              keyboardType="number-pad"
              autoComplete="one-time-code"
              textContentType="oneTimeCode"
              returnKeyType="done"
              onSubmitEditing={() => void confirmEnrollment()}
              testID="admin-security-code"
            />
            <Button
              label="Verify and turn on"
              onPress={() => void confirmEnrollment()}
              loading={busy === 'verify'}
              disabled={busy !== null}
              fullWidth
              testID="admin-security-verify"
            />
            <Button
              label="Cancel"
              variant="ghost"
              onPress={() => void cancelEnrollment()}
              disabled={busy !== null}
              fullWidth
              testID="admin-security-cancel"
            />
          </View>
        </Card>
      ) : (
        <Button
          label={verified.length === 0 ? 'Set up an authenticator' : 'Add another authenticator'}
          variant={verified.length === 0 ? 'primary' : 'secondary'}
          leadingIcon="shield"
          onPress={() => void startEnrollment()}
          loading={busy === 'enroll'}
          disabled={busy !== null || factors.isLoading}
          fullWidth
          testID="admin-security-start"
        />
      )}

      {mfa.prompt}
    </>
  );
}
