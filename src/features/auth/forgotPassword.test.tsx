/**
 * Forgot password with an emailed 6-digit code: both steps, the error paths, the resend
 * cooldown, the no-enumeration copy, and the routing hold that keeps the recovery session from
 * bouncing the user into the app before the new password is saved.
 */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import ForgotPasswordScreen from '../../../app/(auth)/forgot-password';
import SignInScreen from '../../../app/(auth)/sign-in';
import { isAuthRoutingHeld, releaseAuthRouting } from './authRoutingHold';
import { CODE_INVALID_MESSAGE, codeSentMessage } from './emailCode';

const mockReplace = jest.fn();
const mockPush = jest.fn();
const mockBack = jest.fn();
let mockParams: Record<string, string | undefined> = {};
const mockReset = jest.fn();
const mockVerifyOtp = jest.fn();
const mockUpdateUser = jest.fn();
const mockSignOut = jest.fn();
const mockSignIn = jest.fn();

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
      resetPasswordForEmail: (...args: unknown[]) => mockReset(...args),
      verifyOtp: (...args: unknown[]) => mockVerifyOtp(...args),
      updateUser: (...args: unknown[]) => mockUpdateUser(...args),
      signOut: (...args: unknown[]) => mockSignOut(...args),
      signInWithPassword: (...args: unknown[]) => mockSignIn(...args),
    },
  },
}));

const metrics = {
  frame: { x: 0, y: 0, width: 360, height: 640 },
  insets: { top: 24, left: 0, right: 0, bottom: 16 },
};

async function renderScreen(ui: React.ReactElement) {
  return await render(<SafeAreaProvider initialMetrics={metrics}>{ui}</SafeAreaProvider>);
}

async function requestCode(email = 'jordan@example.test') {
  await fireEvent.changeText(screen.getByLabelText('Email'), email);
  await fireEvent.press(screen.getByTestId('forgot-password-send'));
  await screen.findByTestId('forgot-password-sent');
}

async function fillReset(code = '123456', password = 'newpass1234', confirmation = password) {
  await fireEvent.changeText(screen.getByLabelText('6-digit code'), code);
  await fireEvent.changeText(screen.getByLabelText('New password'), password);
  await fireEvent.changeText(screen.getByLabelText('Confirm new password'), confirmation);
}

beforeEach(() => {
  jest.clearAllMocks();
  mockParams = {};
  releaseAuthRouting();
  mockReset.mockResolvedValue({ data: {}, error: null });
  mockVerifyOtp.mockResolvedValue({ data: { session: { user: { id: 'u1' } } }, error: null });
  mockUpdateUser.mockResolvedValue({ data: { user: { id: 'u1' } }, error: null });
  mockSignOut.mockResolvedValue({ error: null });
});

afterEach(() => {
  jest.useRealTimers();
  releaseAuthRouting();
});

describe('sign-in: the way in', () => {
  it('links to forgot password, carrying a valid typed email', async () => {
    await renderScreen(<SignInScreen />);
    await fireEvent.press(screen.getByTestId('sign-in-forgot'));
    expect(mockPush).toHaveBeenLastCalledWith('/forgot-password');

    await fireEvent.changeText(screen.getByLabelText('Email'), ' jordan@example.test ');
    await fireEvent.press(screen.getByTestId('sign-in-forgot'));
    expect(mockPush).toHaveBeenLastCalledWith({
      pathname: '/forgot-password',
      params: { email: 'jordan@example.test' },
    });
  });
});

describe('forgot password: step 1 (email)', () => {
  it('starts on the email step, prefilled from sign-in', async () => {
    mockParams = { email: 'jordan@example.test' };
    await renderScreen(<ForgotPasswordScreen />);
    expect(screen.getByRole('header', { name: 'Reset password' })).toBeTruthy();
    expect(screen.getByLabelText('Email').props.value).toBe('jordan@example.test');
    expect(screen.queryByLabelText('6-digit code')).toBeNull();
  });

  it('validates the email before any request', async () => {
    await renderScreen(<ForgotPasswordScreen />);
    await fireEvent.changeText(screen.getByLabelText('Email'), 'nope');
    await fireEvent.press(screen.getByTestId('forgot-password-send'));
    expect(screen.getByTestId('forgot-password-email-message')).toHaveTextContent(
      'Enter a valid email address, like you@example.com.'
    );
    expect(mockReset).not.toHaveBeenCalled();
  });

  it('sends the code to the trimmed email and shows the neutral "if it has an account" copy', async () => {
    await renderScreen(<ForgotPasswordScreen />);
    await requestCode('  jordan@example.test ');
    expect(mockReset).toHaveBeenCalledWith('jordan@example.test');
    expect(screen.getByText(codeSentMessage('jordan@example.test'))).toBeTruthy();
  });

  it('does not reveal whether the email exists: a server refusal reads exactly like a send', async () => {
    mockReset.mockResolvedValue({ data: null, error: { status: 400, message: 'User not found' } });
    await renderScreen(<ForgotPasswordScreen />);
    await requestCode('nobody@example.test');
    expect(screen.getByText(codeSentMessage('nobody@example.test'))).toBeTruthy();
    expect(screen.queryByTestId('forgot-password-error')).toBeNull();
    expect(screen.queryByText(/not found/i)).toBeNull();
  });

  it('stays on step 1 for offline and rate-limit failures, with readable copy', async () => {
    mockReset.mockResolvedValueOnce({ error: new TypeError('Network request failed') });
    await renderScreen(<ForgotPasswordScreen />);
    await fireEvent.changeText(screen.getByLabelText('Email'), 'jordan@example.test');
    await fireEvent.press(screen.getByTestId('forgot-password-send'));
    expect(await screen.findByText('You appear to be offline')).toBeTruthy();
    expect(screen.queryByLabelText('6-digit code')).toBeNull();

    mockReset.mockResolvedValueOnce({
      error: { status: 429, message: 'For security purposes, you can only request this after 20 seconds.' },
    });
    await fireEvent.press(screen.getByTestId('forgot-password-send'));
    expect(await screen.findByText('Too many attempts. Wait 20 seconds and try again.')).toBeTruthy();
    expect(screen.queryByLabelText('6-digit code')).toBeNull();
  });
});

describe('forgot password: step 2 (code + new password)', () => {
  it('verifies the recovery code, saves the password, then routes home', async () => {
    await renderScreen(<ForgotPasswordScreen />);
    await requestCode();
    await fillReset('123 456', 'newpass1234');
    await fireEvent.press(screen.getByTestId('forgot-password-submit'));

    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/'));
    expect(mockVerifyOtp).toHaveBeenCalledWith({
      email: 'jordan@example.test',
      token: '123456',
      type: 'recovery',
    });
    expect(mockUpdateUser).toHaveBeenCalledWith({ password: 'newpass1234' });
    expect(isAuthRoutingHeld()).toBe(false);
  });

  it('holds routing from verifyOtp until the password is saved', async () => {
    const held: boolean[] = [];
    mockVerifyOtp.mockImplementation(async () => {
      held.push(isAuthRoutingHeld());
      return { data: { session: { user: { id: 'u1' } } }, error: null };
    });
    mockUpdateUser.mockImplementation(async () => {
      held.push(isAuthRoutingHeld());
      return { data: {}, error: null };
    });
    await renderScreen(<ForgotPasswordScreen />);
    await requestCode();
    await fillReset();
    await fireEvent.press(screen.getByTestId('forgot-password-submit'));

    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/'));
    expect(held).toEqual([true, true]);
    expect(isAuthRoutingHeld()).toBe(false);
  });

  it('applies the sign-up password rules and the confirm match before any request', async () => {
    await renderScreen(<ForgotPasswordScreen />);
    await requestCode();
    await fillReset('123', 'short', 'shorter');
    await fireEvent.press(screen.getByTestId('forgot-password-submit'));

    expect(screen.getByTestId('forgot-password-code-message')).toHaveTextContent('The code is 6 digits.');
    expect(screen.getByTestId('forgot-password-new-message')).toHaveTextContent(
      'Use at least 10 characters.'
    );
    expect(screen.getByTestId('forgot-password-confirm-message')).toHaveTextContent(
      'The two passwords do not match.'
    );
    expect(mockVerifyOtp).not.toHaveBeenCalled();
  });

  it('explains an expired or wrong code and releases the hold', async () => {
    mockVerifyOtp.mockResolvedValue({
      data: { session: null },
      error: { code: 'otp_expired', status: 403, message: 'Token has expired or is invalid' },
    });
    await renderScreen(<ForgotPasswordScreen />);
    await requestCode();
    await fillReset();
    await fireEvent.press(screen.getByTestId('forgot-password-submit'));

    expect(await screen.findByText(CODE_INVALID_MESSAGE)).toBeTruthy();
    expect(mockUpdateUser).not.toHaveBeenCalled();
    expect(mockReplace).not.toHaveBeenCalled();
    expect(isAuthRoutingHeld()).toBe(false);
  });

  it('keeps the hold on a rejected password and retries only the password (the code is spent)', async () => {
    mockUpdateUser.mockResolvedValueOnce({
      data: null,
      error: { code: 'weak_password', message: 'Password should be at least 12 characters.' },
    });
    await renderScreen(<ForgotPasswordScreen />);
    await requestCode();
    await fillReset('123456', 'tenchars10');
    await fireEvent.press(screen.getByTestId('forgot-password-submit'));

    expect(await screen.findByText('Password should be at least 12 characters.')).toBeTruthy();
    expect(isAuthRoutingHeld()).toBe(true);
    expect(mockReplace).not.toHaveBeenCalled();
    // Verified: the code field and resend are gone; only the password is asked for again.
    expect(screen.queryByLabelText('6-digit code')).toBeNull();
    expect(screen.queryByTestId('forgot-password-resend')).toBeNull();

    await fireEvent.changeText(screen.getByLabelText('New password'), 'muchlonger12');
    await fireEvent.changeText(screen.getByLabelText('Confirm new password'), 'muchlonger12');
    await fireEvent.press(screen.getByTestId('forgot-password-submit'));

    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/'));
    expect(mockVerifyOtp).toHaveBeenCalledTimes(1);
    expect(mockUpdateUser).toHaveBeenLastCalledWith({ password: 'muchlonger12' });
    expect(isAuthRoutingHeld()).toBe(false);
  });

  it('signs the half-made recovery session out when the screen is abandoned', async () => {
    mockUpdateUser.mockResolvedValue({ data: null, error: new TypeError('Network request failed') });
    const view = await renderScreen(<ForgotPasswordScreen />);
    await requestCode();
    await fillReset();
    await fireEvent.press(screen.getByTestId('forgot-password-submit'));
    await screen.findByText('You appear to be offline');
    expect(isAuthRoutingHeld()).toBe(true);

    await act(async () => {
      view.unmount();
    });
    expect(mockSignOut).toHaveBeenCalledWith({ scope: 'local' });
    await waitFor(() => expect(isAuthRoutingHeld()).toBe(false));
  });

  it('signs out and releases when the screen is swiped away while the code is being verified', async () => {
    let resolveVerify: (value: unknown) => void = () => undefined;
    mockVerifyOtp.mockImplementation(() => new Promise((resolve) => (resolveVerify = resolve)));
    const view = await renderScreen(<ForgotPasswordScreen />);
    await requestCode();
    await fillReset();
    // Not awaited: the request is deliberately left pending.
    void fireEvent.press(screen.getByTestId('forgot-password-submit'));
    await waitFor(() => expect(mockVerifyOtp).toHaveBeenCalled());
    expect(isAuthRoutingHeld()).toBe(true);

    await act(async () => {
      view.unmount();
    });
    // Nothing to sign out yet: the session only exists once verifyOtp resolves.
    expect(mockSignOut).not.toHaveBeenCalled();

    await act(async () => {
      resolveVerify({ data: { session: { user: { id: 'u1' } } }, error: null });
    });
    expect(mockSignOut).toHaveBeenCalledWith({ scope: 'local' });
    await waitFor(() => expect(isAuthRoutingHeld()).toBe(false));
    expect(mockUpdateUser).not.toHaveBeenCalled();
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it('releases the hold when a code verified after the screen left turns out wrong', async () => {
    let resolveVerify: (value: unknown) => void = () => undefined;
    mockVerifyOtp.mockImplementation(() => new Promise((resolve) => (resolveVerify = resolve)));
    const view = await renderScreen(<ForgotPasswordScreen />);
    await requestCode();
    await fillReset();
    // Not awaited: the request is deliberately left pending.
    void fireEvent.press(screen.getByTestId('forgot-password-submit'));
    await waitFor(() => expect(mockVerifyOtp).toHaveBeenCalled());

    await act(async () => {
      view.unmount();
    });
    await act(async () => {
      resolveVerify({ data: { session: null }, error: { code: 'otp_expired', status: 403, message: 'expired' } });
    });
    expect(isAuthRoutingHeld()).toBe(false);
    expect(mockSignOut).not.toHaveBeenCalled();
    expect(mockUpdateUser).not.toHaveBeenCalled();
  });

  it('stays released when the screen leaves while the new password is being saved', async () => {
    let resolveUpdate: (value: unknown) => void = () => undefined;
    mockUpdateUser.mockImplementation(() => new Promise((resolve) => (resolveUpdate = resolve)));
    const view = await renderScreen(<ForgotPasswordScreen />);
    await requestCode();
    await fillReset();
    // Not awaited: the request is deliberately left pending.
    void fireEvent.press(screen.getByTestId('forgot-password-submit'));
    await waitFor(() => expect(mockUpdateUser).toHaveBeenCalled());

    await act(async () => {
      view.unmount();
    });
    expect(mockSignOut).toHaveBeenCalledWith({ scope: 'local' });
    await waitFor(() => expect(isAuthRoutingHeld()).toBe(false));

    await act(async () => {
      resolveUpdate({ data: null, error: { code: 'weak_password', message: 'Too short.' } });
    });
    expect(isAuthRoutingHeld()).toBe(false);
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it('does not sign anyone out when the screen unmounts after a successful reset', async () => {
    const view = await renderScreen(<ForgotPasswordScreen />);
    await requestCode();
    await fillReset();
    await fireEvent.press(screen.getByTestId('forgot-password-submit'));
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/'));
    await act(async () => {
      view.unmount();
    });
    expect(mockSignOut).not.toHaveBeenCalled();
  });

  it('goes back (not a push) so an abandoned flow unmounts', async () => {
    await renderScreen(<ForgotPasswordScreen />);
    await fireEvent.press(screen.getByTestId('forgot-password-back'));
    expect(mockBack).toHaveBeenCalled();
    expect(mockPush).not.toHaveBeenCalled();
  });

  it('lets the person change the email and returns to step 1', async () => {
    await renderScreen(<ForgotPasswordScreen />);
    await requestCode();
    await fireEvent.press(screen.getByTestId('forgot-password-change-email'));
    expect(screen.getByTestId('forgot-password-send')).toBeTruthy();
    expect(screen.queryByLabelText('6-digit code')).toBeNull();
  });
});

describe('forgot password: resend cooldown', () => {
  it('offers resend only after 60 seconds, then sends again and restarts the wait', async () => {
    jest.useFakeTimers();
    await renderScreen(<ForgotPasswordScreen />);
    await requestCode();

    const resend = () => screen.getByTestId('forgot-password-resend');
    expect(resend()).toHaveTextContent('Resend code in 60s');
    expect(resend().props.accessibilityState).toMatchObject({ disabled: true });
    await fireEvent.press(resend());
    expect(mockReset).toHaveBeenCalledTimes(1);

    for (let second = 0; second < 60; second += 1) {
      await act(async () => {
        jest.advanceTimersByTime(1000);
      });
    }
    expect(resend()).toHaveTextContent('Resend code');
    expect(resend().props.accessibilityState).toMatchObject({ disabled: false });

    await fireEvent.press(resend());
    await waitFor(() => expect(mockReset).toHaveBeenCalledTimes(2));
    expect(mockReset).toHaveBeenLastCalledWith('jordan@example.test');
    expect(await screen.findByText('We sent a new code')).toBeTruthy();
    expect(resend()).toHaveTextContent('Resend code in 60s');
  });
});
