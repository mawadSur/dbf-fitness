import { isActivated, pollUntilActivated } from './activation';
import type { SubscriptionInfo } from './state';

const info = (state: SubscriptionInfo['state']) =>
  ({ state, currentPeriodEnd: null, daysOverdue: 0, graceDaysLeft: 0 }) as SubscriptionInfo;

/** A fake clock: `sleep` advances `now` instead of waiting. */
function fakeClock() {
  let t = 0;
  return { now: () => t, sleep: async (ms: number) => void (t += ms) };
}

describe('isActivated', () => {
  it('counts only a server-confirmed active (or staff) state', () => {
    expect(isActivated(info('active'))).toBe(true);
    expect(isActivated(info('staff'))).toBe(true);
    // A member renewing from grace already reads as grace — that must not short-circuit the wait.
    expect(isActivated(info('grace'))).toBe(false);
    expect(isActivated(info('expired'))).toBe(false);
    expect(isActivated(info('none'))).toBe(false);
    expect(isActivated(null)).toBe(false);
  });
});

describe('pollUntilActivated', () => {
  it('resolves as soon as the webhook has flipped the server state', async () => {
    const fetchState = jest
      .fn()
      .mockResolvedValueOnce(info('none'))
      .mockRejectedValueOnce(new Error('blip'))
      .mockResolvedValueOnce(info('active'));
    const result = await pollUntilActivated({ fetchState, intervalMs: 2000, timeoutMs: 30_000, ...fakeClock() });
    expect(result?.state).toBe('active');
    expect(fetchState).toHaveBeenCalledTimes(3);
  });

  it('gives up after the timeout (about 30 s by default) and resolves null', async () => {
    const fetchState = jest.fn().mockResolvedValue(info('none'));
    const result = await pollUntilActivated({ fetchState, intervalMs: 2000, timeoutMs: 30_000, ...fakeClock() });
    expect(result).toBeNull();
    // t = 0, 2, 4 … 30 s.
    expect(fetchState).toHaveBeenCalledTimes(16);
  });

  it('stops when cancelled (the screen went away)', async () => {
    const fetchState = jest.fn().mockResolvedValue(info('none'));
    let cancelled = false;
    const clock = fakeClock();
    const result = await pollUntilActivated({
      fetchState,
      ...clock,
      sleep: async (ms) => {
        await clock.sleep(ms);
        cancelled = true;
      },
      isCancelled: () => cancelled,
    });
    expect(result).toBeNull();
    expect(fetchState).toHaveBeenCalledTimes(1);
  });
});
