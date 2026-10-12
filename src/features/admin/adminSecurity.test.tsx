/**
 * Admin security (app/admin/security.tsx) and the mfa_required step-up (useMfaStepUp).
 *
 * The policy is server-side and unchanged: an admin WITH a verified TOTP factor gets
 * `mfa_required` from every admin RPC until the session is aal2. What is pinned here is the
 * client half — that an admin can enrol a factor (QR + secret + 6-digit verify), see and remove
 * it, and that an `mfa_required` answer becomes a code prompt, a challengeAndVerify, and exactly
 * one retry instead of a dead end.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { useState, type ReactElement } from 'react';
import { Pressable, Text } from 'react-native';

import AdminSecurityScreen from '../../../app/admin/security';
import { supabase } from '../../services/supabase/client';
import { ThemeProvider } from '../../theme/ThemeProvider';
import { listSubscriptions } from './api';
import { useMfaStepUp, withoutStepUpRetry } from './useMfaStepUp';

const mockRouter = { push: jest.fn(), back: jest.fn(), replace: jest.fn(), canGoBack: jest.fn(() => true) };
jest.mock('expo-router', () => ({ useRouter: () => mockRouter }));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('../../services/supabase/client', () => ({
  supabase: {
    auth: {
      getSession: jest.fn(),
      mfa: {
        listFactors: jest.fn(),
        enroll: jest.fn(),
        unenroll: jest.fn(),
        challengeAndVerify: jest.fn(),
      },
    },
    from: jest.fn(),
    rpc: jest.fn(),
  },
}));

const auth = supabase.auth as unknown as { getSession: jest.Mock };
const mfa = supabase.auth.mfa as unknown as {
  listFactors: jest.Mock;
  enroll: jest.Mock;
  unenroll: jest.Mock;
  challengeAndVerify: jest.Mock;
};
const rpc = supabase.rpc as unknown as jest.Mock;
const from = supabase.from as unknown as jest.Mock;

const QR_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10" fill="#000"/></svg>';
const MFA_REQUIRED = { code: '42501', message: 'mfa_required', details: null, hint: null };

function setRole(role: 'member' | 'coach' | 'admin') {
  auth.getSession.mockResolvedValue({ data: { session: { user: { id: 'admin-1', email: 'a@example.com' } } } });
  from.mockReturnValue({
    select: () => ({
      eq: () => ({ maybeSingle: () => Promise.resolve({ data: { full_name: 'Ada Admin', role }, error: null }) }),
    }),
  });
}

const verifiedFactor = {
  id: 'factor-1',
  factor_type: 'totp',
  status: 'verified',
  friendly_name: 'DBF admin authenticator',
  created_at: '2026-10-12T00:00:00Z',
  updated_at: '2026-10-12T00:00:00Z',
};

function setFactors(all: unknown[]) {
  mfa.listFactors.mockResolvedValue({ data: { all, totp: [], phone: [] }, error: null });
}

async function renderUi(ui: ReactElement) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <ThemeProvider>{ui}</ThemeProvider>
    </QueryClientProvider>
  );
}

beforeEach(() => {
  jest.clearAllMocks();
  setRole('admin');
  setFactors([]);
  mfa.unenroll.mockResolvedValue({ data: {}, error: null });
  mfa.challengeAndVerify.mockResolvedValue({ data: {}, error: null });
  mfa.enroll.mockResolvedValue({
    data: { id: 'factor-new', type: 'totp', totp: { qr_code: QR_SVG, secret: 'JBSWY3DPEHPK3PXP', uri: 'otpauth://totp/x' } },
    error: null,
  });
});

describe('admin security screen', () => {
  it('is admins-only, and never asks GoTrue for factors otherwise', async () => {
    setRole('coach');
    await renderUi(<AdminSecurityScreen />);

    await screen.findByTestId('admin-security-forbidden');
    expect(mfa.listFactors).not.toHaveBeenCalled();
  });

  it('enrols a TOTP factor: QR code, secret text, then a 6-digit verify', async () => {
    await renderUi(<AdminSecurityScreen />);

    await screen.findByTestId('admin-security-none');
    await fireEvent.press(screen.getByTestId('admin-security-start'));

    await screen.findByTestId('admin-security-qr');
    expect(screen.getByTestId('admin-security-secret')).toHaveTextContent('JBSWY3DPEHPK3PXP');
    expect(mfa.enroll).toHaveBeenCalledWith({ factorType: 'totp', friendlyName: 'DBF admin authenticator' });

    // A short code is refused locally; nothing reaches GoTrue.
    await fireEvent.changeText(screen.getByTestId('admin-security-code'), '123');
    await fireEvent.press(screen.getByTestId('admin-security-verify'));
    expect(await screen.findByTestId('admin-security-error')).toBeTruthy();
    expect(mfa.challengeAndVerify).not.toHaveBeenCalled();

    setFactors([{ ...verifiedFactor, id: 'factor-new' }]);
    await fireEvent.changeText(screen.getByTestId('admin-security-code'), '123 456');
    await fireEvent.press(screen.getByTestId('admin-security-verify'));

    await waitFor(() =>
      expect(mfa.challengeAndVerify).toHaveBeenCalledWith({ factorId: 'factor-new', code: '123456' })
    );
    await screen.findByTestId('admin-security-notice');
    await screen.findByTestId('factor-factor-new');
    expect(screen.queryByTestId('admin-security-qr')).toBeNull();
  });

  it('shows a wrong code as a recoverable error and keeps the QR on screen', async () => {
    mfa.challengeAndVerify.mockResolvedValue({
      data: null,
      error: Object.assign(new Error('Invalid TOTP code entered'), { code: 'mfa_verification_failed' }),
    });
    await renderUi(<AdminSecurityScreen />);
    await fireEvent.press(await screen.findByTestId('admin-security-start'));
    await screen.findByTestId('admin-security-qr');

    await fireEvent.changeText(screen.getByTestId('admin-security-code'), '000000');
    await fireEvent.press(screen.getByTestId('admin-security-verify'));

    expect(await screen.findByText(/did not match/)).toBeTruthy();
    expect(screen.getByTestId('admin-security-qr')).toBeTruthy();
  });

  it('cancelling a half-made enrolment removes the unverified factor', async () => {
    await renderUi(<AdminSecurityScreen />);
    await fireEvent.press(await screen.findByTestId('admin-security-start'));
    await screen.findByTestId('admin-security-qr');

    await fireEvent.press(screen.getByTestId('admin-security-cancel'));

    await waitFor(() => expect(mfa.unenroll).toHaveBeenCalledWith({ factorId: 'factor-new' }));
    await waitFor(() => expect(screen.queryByTestId('admin-security-qr')).toBeNull());
  });

  it('lists verified factors and removes one', async () => {
    setFactors([verifiedFactor]);
    await renderUi(<AdminSecurityScreen />);

    await screen.findByTestId('factor-factor-1');
    setFactors([]);
    await fireEvent.press(screen.getByTestId('factor-remove-factor-1'));

    await waitFor(() => expect(mfa.unenroll).toHaveBeenCalledWith({ factorId: 'factor-1' }));
    await screen.findByTestId('admin-security-none');
  });

  it('removing a verified factor from an aal1 session prompts for a code, then retries', async () => {
    setFactors([verifiedFactor]);
    mfa.unenroll
      .mockResolvedValueOnce({ data: null, error: Object.assign(new Error('AAL2 required'), { code: 'insufficient_aal' }) })
      .mockResolvedValueOnce({ data: {}, error: null });
    await renderUi(<AdminSecurityScreen />);

    await fireEvent.press(await screen.findByTestId('factor-remove-factor-1'));
    await screen.findByTestId('mfa-challenge-code');

    await fireEvent.changeText(screen.getByTestId('mfa-challenge-code'), '246810');
    await fireEvent.press(screen.getByTestId('mfa-challenge-submit'));

    await waitFor(() =>
      expect(mfa.challengeAndVerify).toHaveBeenCalledWith({ factorId: 'factor-1', code: '246810' })
    );
    await waitFor(() => expect(mfa.unenroll).toHaveBeenCalledTimes(2));
    await screen.findByTestId('admin-security-notice');
  });
});

/** A minimal admin surface: one button that lists subscriptions through the step-up guard. */
function AdminHarness() {
  const guard = useMfaStepUp();
  const [result, setResult] = useState('idle');
  return (
    <>
      <Pressable
        testID="load"
        onPress={() => {
          guard
            .run(() => listSubscriptions())
            .then((rows) => setResult(`rows:${rows.length}`))
            .catch((error: { message?: string }) => setResult(`error:${error.message}`));
        }}
      >
        <Text>Load</Text>
      </Pressable>
      <Text testID="result">{result}</Text>
      {guard.prompt}
    </>
  );
}

describe('mfa_required step-up for admin RPCs', () => {
  beforeEach(() => setFactors([verifiedFactor]));

  it('prompts, verifies with challengeAndVerify, and retries the RPC exactly once', async () => {
    rpc
      .mockResolvedValueOnce({ data: null, error: MFA_REQUIRED })
      .mockResolvedValueOnce({ data: [{ member_id: 'm1', state: 'active' }], error: null });
    await renderUi(<AdminHarness />);

    await fireEvent.press(screen.getByTestId('load'));
    await screen.findByTestId('mfa-challenge-code');
    expect(rpc).toHaveBeenCalledTimes(1);

    await fireEvent.changeText(screen.getByTestId('mfa-challenge-code'), '135790');
    await fireEvent.press(screen.getByTestId('mfa-challenge-submit'));

    await waitFor(() => expect(screen.getByTestId('result')).toHaveTextContent('rows:1'));
    expect(mfa.challengeAndVerify).toHaveBeenCalledWith({ factorId: 'factor-1', code: '135790' });
    expect(rpc).toHaveBeenCalledTimes(2);
    expect(rpc).toHaveBeenNthCalledWith(2, 'admin_list_subscriptions', expect.any(Object));
  });

  it('keeps the prompt open on a wrong code and does NOT retry', async () => {
    rpc.mockResolvedValue({ data: null, error: MFA_REQUIRED });
    mfa.challengeAndVerify.mockResolvedValue({
      data: null,
      error: Object.assign(new Error('Invalid TOTP code entered'), { code: 'mfa_verification_failed' }),
    });
    await renderUi(<AdminHarness />);

    await fireEvent.press(screen.getByTestId('load'));
    await fireEvent.changeText(await screen.findByTestId('mfa-challenge-code'), '000000');
    await fireEvent.press(screen.getByTestId('mfa-challenge-submit'));

    await screen.findByTestId('mfa-challenge-error');
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it('cancelling surfaces the original mfa_required error', async () => {
    rpc.mockResolvedValue({ data: null, error: MFA_REQUIRED });
    await renderUi(<AdminHarness />);

    await fireEvent.press(screen.getByTestId('load'));
    await fireEvent.press(await screen.findByTestId('mfa-challenge-cancel'));

    await waitFor(() => expect(screen.getByTestId('result')).toHaveTextContent('error:mfa_required'));
    expect(mfa.challengeAndVerify).not.toHaveBeenCalled();
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it('passes every other admin error straight through without prompting', async () => {
    rpc.mockResolvedValue({ data: null, error: { code: '42501', message: 'admin_required' } });
    await renderUi(<AdminHarness />);

    await fireEvent.press(screen.getByTestId('load'));

    await waitFor(() => expect(screen.getByTestId('result')).toHaveTextContent('error:admin_required'));
    expect(screen.queryByTestId('mfa-challenge-code')).toBeNull();
  });
});

describe('withoutStepUpRetry', () => {
  it('never retries a step-up failure, and defers everything else to the inherited policy', () => {
    const inherited = jest.fn(() => true);
    const retry = withoutStepUpRetry(inherited);
    expect(retry(0, MFA_REQUIRED)).toBe(false);
    expect(inherited).not.toHaveBeenCalled();
    expect(retry(0, { message: 'admin_required' })).toBe(true);
    expect(inherited).toHaveBeenCalledWith(0, { message: 'admin_required' });

    expect(withoutStepUpRetry(false)(0, new Error('x'))).toBe(false);
    expect(withoutStepUpRetry(1)(0, new Error('x'))).toBe(true);
    expect(withoutStepUpRetry(1)(1, new Error('x'))).toBe(false);
  });
});
