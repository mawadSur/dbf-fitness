/**
 * Sign-up with email confirmation ON (hosted production): signUp returns no session, so the
 * app shows "check your email" with a 6-digit code entry and resend, and the terms + 16+
 * attestation is recorded once verifyOtp produces a session — not silently lost at sign-up.
 */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import SignInScreen from '../../../app/(auth)/sign-in';
import SignUpScreen from '../../../app/(auth)/sign-up';
import VerifyEmailScreen from '../../../app/(auth)/verify-email';
import { TERMS_VERSION } from '../../config/legal';
import { isAuthRoutingHeld, releaseAuthRouting } from './authRoutingHold';
import { CODE_INVALID_MESSAGE, confirmationSentMessage } from './emailCode';

const mockReplace = jest.fn();
const mockPush = jest.fn();
const mockBack = jest.fn();
let mockParams: Record<string, string | undefined> = {};
const mockSignUp = jest.fn();
const mockSignIn = jest.fn();
const mockVerifyOtp = jest.fn();
const mockResend = jest.fn();
const mockUpsert = jest.fn();
const mockRpc = jest.fn();

jest.mock('expo-router', () => ({
  useRouter: () => ({
    replace: mockReplace,
    push: mockPush,
    back: mockBack,
    canGoBack: () => true,
    setParams: jest.fn(),
  }),
  useLocalSearchParams: () => mockParams,
}));

jest.mock('../../services/supabase/client', () => ({
  supabase: {
    auth: {
      signUp: (...args: unknown[]) => mockSignUp(...args),
      signInWithPassword: (...args: unknown[]) => mockSignIn(...args),
      verifyOtp: (...args: unknown[]) => mockVerifyOtp(...args),
      resend: (...args: unknown[]) => mockResend(...args),
    },
    from: () => ({ upsert: (...args: unknown[]) => mockUpsert(...args) }),
    rpc: (...args: unknown[]) => mockRpc(...args),
  },
}));

const metrics = {
  frame: { x: 0, y: 0, width: 360, height: 640 },
  insets: { top: 24, left: 0, right: 0, bottom: 16 },
};

async function renderScreen(ui: React.ReactElement) {
  return await render(<SafeAreaProvider initialMetrics={metrics}>{ui}</SafeAreaProvider>);
}

async function submitSignUp() {
  await fireEvent.changeText(screen.getByLabelText('Full name'), 'Dana Ali');
  await fireEvent.changeText(screen.getByLabelText('Email'), ' dana@example.test ');
  await fireEvent.changeText(screen.getByLabelText('Password'), 'longenoughpw');
  await fireEvent.press(screen.getByTestId('sign-up-terms'));
  await fireEvent.press(screen.getByTestId('sign-up-age'));
  await fireEvent.press(screen.getByTestId('sign-up-submit'));
}

const SESSION = { user: { id: 'user-1' } };

beforeEach(() => {
  jest.clearAllMocks();
  mockParams = {};
  releaseAuthRouting();
  mockUpsert.mockResolvedValue({ error: null });
  mockRpc.mockResolvedValue({ data: null, error: null });
  mockVerifyOtp.mockResolvedValue({ data: { session: SESSION, user: SESSION.user }, error: null });
  mockResend.mockResolvedValue({ data: {}, error: null });
});

afterEach(() => {
  jest.useRealTimers();
  releaseAuthRouting();
});

describe('sign-up when confirmation is required (no session)', () => {
  beforeEach(() => {
    mockSignUp.mockResolvedValue({ data: { user: { id: 'user-1' }, session: null }, error: null });
  });

  it('goes to the code screen instead of home, with the email and the attestation', async () => {
    await renderScreen(<SignUpScreen />);
    await submitSignUp();

    await waitFor(() =>
      expect(mockPush).toHaveBeenCalledWith({
        pathname: '/verify-email',
        params: { email: 'dana@example.test', sent: '1', attested: '1' },
      })
    );
    expect(mockReplace).not.toHaveBeenCalled();
    expect(isAuthRoutingHeld()).toBe(false);
  });

  it('does not fire accept_terms or the profile upsert without a session (they would be lost)', async () => {
    await renderScreen(<SignUpScreen />);
    await submitSignUp();
    await waitFor(() => expect(mockPush).toHaveBeenCalled());
    expect(mockRpc).not.toHaveBeenCalled();
    expect(mockUpsert).not.toHaveBeenCalled();
  });
});

describe('sign-up when confirmation is off (session returned)', () => {
  it('records the terms while routing is held, then routes home', async () => {
    const held: boolean[] = [];
    mockSignUp.mockResolvedValue({ data: { user: SESSION.user, session: SESSION }, error: null });
    mockRpc.mockImplementation(async () => {
      held.push(isAuthRoutingHeld());
      return { data: null, error: null };
    });
    await renderScreen(<SignUpScreen />);
    await submitSignUp();

    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/'));
    expect(mockRpc).toHaveBeenCalledWith('accept_terms', { p_version: TERMS_VERSION });
    // TermsGate cannot flash its re-prompt before the acceptance lands.
    expect(held).toEqual([true]);
    expect(isAuthRoutingHeld()).toBe(false);
  });

  it('releases the hold when sign-up fails', async () => {
    mockSignUp.mockResolvedValue({ data: { user: null, session: null }, error: new Error('nope') });
    await renderScreen(<SignUpScreen />);
    await submitSignUp();
    await screen.findByTestId('sign-up-error');
    expect(isAuthRoutingHeld()).toBe(false);
  });
});

describe('verify email: check your email + code', () => {
  beforeEach(() => {
    mockParams = { email: 'dana@example.test', sent: '1', attested: '1' };
  });

  it('shows the neutral "check your email" state and a one-time-code field', async () => {
    await renderScreen(<VerifyEmailScreen />);
    expect(screen.getByRole('header', { name: 'Confirm your email' })).toBeTruthy();
    expect(screen.getByText('Check your email')).toBeTruthy();
    expect(screen.getByText(confirmationSentMessage('dana@example.test'))).toBeTruthy();
    const code = screen.getByLabelText('6-digit code');
    expect(code.props.textContentType).toBe('oneTimeCode');
    expect(code.props.keyboardType).toBe('number-pad');
  });

  it('verifies the code, records the attestation under a hold, then routes home', async () => {
    const held: boolean[] = [];
    mockVerifyOtp.mockImplementation(async () => {
      held.push(isAuthRoutingHeld());
      return { data: { session: SESSION }, error: null };
    });
    mockRpc.mockImplementation(async () => {
      held.push(isAuthRoutingHeld());
      return { data: null, error: null };
    });
    await renderScreen(<VerifyEmailScreen />);
    await fireEvent.changeText(screen.getByLabelText('6-digit code'), '654 321');
    await fireEvent.press(screen.getByTestId('verify-email-submit'));

    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/'));
    expect(mockVerifyOtp).toHaveBeenCalledWith({
      email: 'dana@example.test',
      token: '654321',
      type: 'email',
    });
    expect(mockRpc).toHaveBeenCalledWith('accept_terms', { p_version: TERMS_VERSION });
    expect(held).toEqual([true, true]);
    expect(isAuthRoutingHeld()).toBe(false);
  });

  it('does not record terms the person did not tick in this flow (arrived from sign-in)', async () => {
    mockParams = { email: 'dana@example.test' };
    await renderScreen(<VerifyEmailScreen />);
    await fireEvent.changeText(screen.getByLabelText('6-digit code'), '654321');
    await fireEvent.press(screen.getByTestId('verify-email-submit'));
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/'));
    // TermsGate asks them instead, once routing opens.
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it('still routes home when recording the attestation fails (TermsGate re-asks)', async () => {
    mockRpc.mockRejectedValue(new Error('offline'));
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    await renderScreen(<VerifyEmailScreen />);
    await fireEvent.changeText(screen.getByLabelText('6-digit code'), '654321');
    await fireEvent.press(screen.getByTestId('verify-email-submit'));
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/'));
    expect(isAuthRoutingHeld()).toBe(false);
    warn.mockRestore();
  });

  it('explains an expired or wrong code and releases the hold', async () => {
    mockVerifyOtp.mockResolvedValue({
      data: { session: null },
      error: { code: 'otp_expired', message: 'Token has expired or is invalid' },
    });
    await renderScreen(<VerifyEmailScreen />);
    await fireEvent.changeText(screen.getByLabelText('6-digit code'), '000000');
    await fireEvent.press(screen.getByTestId('verify-email-submit'));
    expect(await screen.findByText(CODE_INVALID_MESSAGE)).toBeTruthy();
    expect(mockRpc).not.toHaveBeenCalled();
    expect(mockReplace).not.toHaveBeenCalled();
    expect(isAuthRoutingHeld()).toBe(false);
  });

  it('validates the code length before any request', async () => {
    await renderScreen(<VerifyEmailScreen />);
    await fireEvent.changeText(screen.getByLabelText('6-digit code'), '12');
    await fireEvent.press(screen.getByTestId('verify-email-submit'));
    expect(screen.getByTestId('verify-email-code-message')).toHaveTextContent('The code is 6 digits.');
    expect(mockVerifyOtp).not.toHaveBeenCalled();
  });

  it('starts on the 60s cooldown after sign-up sent the email, then resends a signup code', async () => {
    jest.useFakeTimers();
    await renderScreen(<VerifyEmailScreen />);
    const resend = () => screen.getByTestId('verify-email-resend');
    expect(resend()).toHaveTextContent('Resend code in 60s');
    expect(resend().props.accessibilityState).toMatchObject({ disabled: true });

    for (let second = 0; second < 60; second += 1) {
      await act(async () => {
        jest.advanceTimersByTime(1000);
      });
    }
    expect(resend()).toHaveTextContent('Resend code');
    await fireEvent.press(resend());
    await waitFor(() =>
      expect(mockResend).toHaveBeenCalledWith({ type: 'signup', email: 'dana@example.test' })
    );
    expect(await screen.findByText('We sent a new code')).toBeTruthy();
    expect(resend()).toHaveTextContent('Resend code in 60s');
  });

  it('offers resend immediately when nothing was just sent, and maps a rate limit', async () => {
    mockParams = { email: 'dana@example.test' };
    mockResend.mockResolvedValue({
      data: null,
      error: { status: 429, message: 'For security purposes, you can only request this after 42 seconds.' },
    });
    await renderScreen(<VerifyEmailScreen />);
    expect(screen.getByTestId('verify-email-resend')).toHaveTextContent('Resend code');
    await fireEvent.press(screen.getByTestId('verify-email-resend'));
    expect(await screen.findByText('Too many attempts. Wait 42 seconds and try again.')).toBeTruthy();
    expect(screen.getByTestId('verify-email-resend')).toHaveTextContent('Resend code in 42s');
  });

  it('without an email, points back to sign in instead of a dead form', async () => {
    mockParams = {};
    await renderScreen(<VerifyEmailScreen />);
    expect(screen.getByTestId('verify-email-missing')).toBeTruthy();
    expect(screen.queryByLabelText('6-digit code')).toBeNull();
    await fireEvent.press(screen.getByTestId('verify-email-back'));
    expect(mockBack).toHaveBeenCalled();
  });
});

describe('sign-in with an unconfirmed email', () => {
  it('offers the code screen for the typed email', async () => {
    mockSignIn.mockResolvedValue({ error: { code: 'email_not_confirmed', message: 'Email not confirmed' } });
    await renderScreen(<SignInScreen />);
    await fireEvent.changeText(screen.getByLabelText('Email'), 'dana@example.test');
    await fireEvent.changeText(screen.getByLabelText('Password'), 'longenoughpw');
    await fireEvent.press(screen.getByTestId('sign-in-submit'));

    await fireEvent.press(await screen.findByTestId('sign-in-confirm-email'));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/verify-email',
      params: { email: 'dana@example.test' },
    });
  });

  it('does not offer it for wrong credentials', async () => {
    mockSignIn.mockResolvedValue({ error: { message: 'Invalid login credentials' } });
    await renderScreen(<SignInScreen />);
    await fireEvent.changeText(screen.getByLabelText('Email'), 'dana@example.test');
    await fireEvent.changeText(screen.getByLabelText('Password'), 'longenoughpw');
    await fireEvent.press(screen.getByTestId('sign-in-submit'));
    await screen.findByTestId('sign-in-error');
    expect(screen.queryByTestId('sign-in-confirm-email')).toBeNull();
  });
});
