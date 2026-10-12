import { act, renderHook } from '@testing-library/react-native';

import { holdAuthRouting, isAuthRoutingHeld, releaseAuthRouting } from './authRoutingHold';
import { resendLabel, useResendCooldown } from './useResendCooldown';

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

describe('useResendCooldown', () => {
  it('is idle until started, then counts 60s down to zero', async () => {
    const { result } = await renderHook(() => useResendCooldown());
    expect(result.current.remaining).toBe(0);

    await act(async () => result.current.start());
    expect(result.current.remaining).toBe(60);

    await act(async () => {
      jest.advanceTimersByTime(1000);
    });
    expect(result.current.remaining).toBe(59);

    // One repaint per second: each tick is scheduled by the render the previous one caused.
    for (let second = 0; second < 59; second += 1) {
      await act(async () => {
        jest.advanceTimersByTime(1000);
      });
    }
    expect(result.current.remaining).toBe(0);
    await act(async () => {
      jest.advanceTimersByTime(5000);
    });
    expect(result.current.remaining).toBe(0);
  });

  it('can start active (sign-up just sent the email) and honour a server-named wait', async () => {
    const { result } = await renderHook(() => useResendCooldown(60, true));
    expect(result.current.remaining).toBe(60);

    await act(async () => result.current.start(15));
    expect(result.current.remaining).toBe(15);
  });

  it('follows the wall clock, so time spent in the mail app still counts', async () => {
    const { result } = await renderHook(() => useResendCooldown());
    await act(async () => result.current.start());
    // The JS timer did not run (backgrounded), but the clock moved on by 45s.
    jest.setSystemTime(Date.now() + 45_000);
    await act(async () => {
      jest.advanceTimersByTime(1000);
    });
    expect(result.current.remaining).toBe(14);
  });
});

describe('resendLabel', () => {
  it('names the wait while cooling down', () => {
    expect(resendLabel(42)).toBe('Resend code in 42s');
    expect(resendLabel(0)).toBe('Resend code');
  });
});

describe('authRoutingHold', () => {
  it('holds and releases idempotently', () => {
    expect(isAuthRoutingHeld()).toBe(false);
    holdAuthRouting();
    holdAuthRouting();
    expect(isAuthRoutingHeld()).toBe(true);
    releaseAuthRouting();
    expect(isAuthRoutingHeld()).toBe(false);
    releaseAuthRouting();
    expect(isAuthRoutingHeld()).toBe(false);
  });
});
