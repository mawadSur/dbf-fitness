/**
 * `app/admin/subscriptions.tsx` — the mark-paid action and the cancel action.
 * Gate/list/filter/pagination states live in `subscriptionsScreen.test.tsx`.
 */

import { fireEvent, screen, waitFor } from '@testing-library/react-native';

import AdminSubscriptionsScreen from '../../../app/admin/subscriptions';
import { cancelSubscription, listSubscriptions, markPaid } from '../../features/admin/api';
import type { AdminSubscriptionRow, MarkPaidResult } from '../../features/admin/types';
import { supabase } from '../../services/supabase/client';
import { renderScreen } from '../progress/testHarness';

const mockRouter = { push: jest.fn(), back: jest.fn(), replace: jest.fn(), canGoBack: jest.fn(() => true) };
jest.mock('expo-router', () => ({ useRouter: () => mockRouter }));

jest.mock('../../services/supabase/client', () => ({
  supabase: {
    auth: { getSession: jest.fn(), mfa: { listFactors: jest.fn(), challengeAndVerify: jest.fn() } },
    from: jest.fn(),
  },
}));
jest.mock('../../features/admin/api');

const listSubscriptionsMock = listSubscriptions as jest.Mock;
const markPaidMock = markPaid as jest.Mock;
const cancelSubscriptionMock = cancelSubscription as jest.Mock;
const authGetSession = supabase.auth.getSession as jest.Mock;
const from = supabase.from as jest.Mock;
const mfa = supabase.auth.mfa as unknown as { listFactors: jest.Mock; challengeAndVerify: jest.Mock };
const MFA_REQUIRED = { code: '42501', message: 'mfa_required' };

function setAdmin() {
  authGetSession.mockResolvedValue({ data: { session: { user: { id: 'admin-1' } } } });
  from.mockImplementation((table: string) => {
    if (table === 'profiles') {
      return {
        select: () => ({
          eq: () => ({ maybeSingle: () => Promise.resolve({ data: { role: 'admin' }, error: null }) }),
        }),
      };
    }
    throw new Error(`subscriptionsActions.test.tsx: unexpected table "${table}"`);
  });
}

function row(overrides: Partial<AdminSubscriptionRow> = {}): AdminSubscriptionRow {
  return {
    memberId: 'm1',
    fullName: 'Riley Chen',
    coachId: 'c1',
    coachName: 'Dana',
    status: 'active',
    currentPeriodEnd: '2026-09-01T00:00:00.000Z',
    cancelAtPeriodEnd: false,
    provider: 'manual',
    state: 'active',
    daysOverdue: 0,
    graceDaysLeft: 0,
    updatedAt: '2026-08-01T00:00:00.000Z',
    ...overrides,
  };
}

const SUCCESS_RESULT: MarkPaidResult = { subscriptionId: 's1', eventId: 'e1', applied: true };

beforeEach(() => {
  jest.clearAllMocks();
  listSubscriptionsMock.mockResolvedValue([row()]);
  markPaidMock.mockResolvedValue(SUCCESS_RESULT);
  cancelSubscriptionMock.mockResolvedValue(SUCCESS_RESULT);
  setAdmin();
});
afterEach(() => jest.restoreAllMocks());

describe('mark paid', () => {
  it('opens the form on "Mark paid"', async () => {
    await renderScreen(<AdminSubscriptionsScreen />);
    await screen.findByTestId('admin-sub-m1');
    await fireEvent.press(screen.getByTestId('admin-sub-mark-paid-m1'));
    expect(await screen.findByTestId('mark-paid-form-m1')).toBeTruthy();
  });

  it('blocks submit on an invalid period end and never calls markPaid', async () => {
    await renderScreen(<AdminSubscriptionsScreen />);
    await screen.findByTestId('admin-sub-m1');
    await fireEvent.press(screen.getByTestId('admin-sub-mark-paid-m1'));
    await screen.findByTestId('mark-paid-form-m1');

    await fireEvent.changeText(screen.getByTestId('mark-paid-form-m1-period-end'), 'not-a-date');
    await fireEvent.press(screen.getByTestId('mark-paid-form-m1-submit'));

    expect(await screen.findByText('Use year-month-day, like 2026-10-21.')).toBeTruthy();
    expect(markPaidMock).not.toHaveBeenCalled();
  });

  it('submits the exact shape markPaid expects, keyed off the target row', async () => {
    await renderScreen(<AdminSubscriptionsScreen />);
    await screen.findByTestId('admin-sub-m1');
    await fireEvent.press(screen.getByTestId('admin-sub-mark-paid-m1'));
    await screen.findByTestId('mark-paid-form-m1');

    await fireEvent.changeText(screen.getByTestId('mark-paid-form-m1-period-end'), '2026-10-21');
    await fireEvent.changeText(screen.getByTestId('mark-paid-form-m1-amount'), '49.90');
    await fireEvent.changeText(screen.getByTestId('mark-paid-form-m1-currency'), 'usd');
    await fireEvent.changeText(screen.getByTestId('mark-paid-form-m1-note'), '  cash  ');
    await fireEvent.press(screen.getByTestId('mark-paid-form-m1-submit'));

    const expectedPeriodEnd = new Date(2026, 9, 21, 23, 59, 59, 999).toISOString();
    await waitFor(() => expect(markPaidMock).toHaveBeenCalled());
    // `mutationFn: markPaid` is passed straight through to `useMutation`, so
    // the mock also records the library's own internal context as a second
    // argument -- only the first (what the screen actually built) matters here.
    expect(markPaidMock.mock.calls[0][0]).toEqual({
      memberId: 'm1',
      periodEnd: expectedPeriodEnd,
      note: 'cash',
      amountCents: 4990,
      currency: 'USD',
      expectedPreviousEnd: '2026-09-01T00:00:00.000Z',
      allowBackwards: false,
    });
  });

  it('a period end earlier than the current one needs "allow an earlier date" ticked', async () => {
    await renderScreen(<AdminSubscriptionsScreen />);
    await screen.findByTestId('admin-sub-m1');
    await fireEvent.press(screen.getByTestId('admin-sub-mark-paid-m1'));
    await screen.findByTestId('mark-paid-form-m1');

    // The fixture row's currentPeriodEnd is 2026-09-01; this date is earlier.
    await fireEvent.changeText(screen.getByTestId('mark-paid-form-m1-period-end'), '2026-08-01');
    await fireEvent.press(screen.getByTestId('mark-paid-form-m1-submit'));
    expect(await screen.findByText(/That date is earlier than the current period end/)).toBeTruthy();
    expect(markPaidMock).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByTestId('mark-paid-form-m1-allow-backwards'));
    await fireEvent.press(screen.getByTestId('mark-paid-form-m1-submit'));
    await waitFor(() => expect(markPaidMock).toHaveBeenCalled());
    expect(markPaidMock.mock.calls[0][0]).toEqual(expect.objectContaining({ allowBackwards: true }));
  });

  it('success shows a clear confirmation and triggers a refetch of the list', async () => {
    await renderScreen(<AdminSubscriptionsScreen />);
    await screen.findByTestId('admin-sub-m1');
    await fireEvent.press(screen.getByTestId('admin-sub-mark-paid-m1'));
    await screen.findByTestId('mark-paid-form-m1');

    await fireEvent.changeText(screen.getByTestId('mark-paid-form-m1-period-end'), '2026-10-21');
    await fireEvent.press(screen.getByTestId('mark-paid-form-m1-submit'));

    expect(await screen.findByText('Payment recorded for Riley Chen.')).toBeTruthy();
    expect(screen.getByText('The ledger and subscription were updated.')).toBeTruthy();
    await waitFor(() => expect(listSubscriptionsMock.mock.calls.length).toBeGreaterThanOrEqual(2));
  });

  it('a replay (applied=false) is reported honestly, not as a fresh payment', async () => {
    markPaidMock.mockResolvedValue({ subscriptionId: 's1', eventId: 'e1', applied: false });
    await renderScreen(<AdminSubscriptionsScreen />);
    await screen.findByTestId('admin-sub-m1');
    await fireEvent.press(screen.getByTestId('admin-sub-mark-paid-m1'));
    await screen.findByTestId('mark-paid-form-m1');

    await fireEvent.changeText(screen.getByTestId('mark-paid-form-m1-period-end'), '2026-10-21');
    await fireEvent.press(screen.getByTestId('mark-paid-form-m1-submit'));

    expect(await screen.findByText('Already recorded')).toBeTruthy();
  });

  it('a mark-paid failure surfaces adminErrorMessage copy, never the raw error', async () => {
    markPaidMock.mockRejectedValue({ code: '42501', message: 'stale_subscription' });
    await renderScreen(<AdminSubscriptionsScreen />);
    await screen.findByTestId('admin-sub-m1');
    await fireEvent.press(screen.getByTestId('admin-sub-mark-paid-m1'));
    await screen.findByTestId('mark-paid-form-m1');

    await fireEvent.changeText(screen.getByTestId('mark-paid-form-m1-period-end'), '2026-10-21');
    await fireEvent.press(screen.getByTestId('mark-paid-form-m1-submit'));

    expect(await screen.findByText(/Someone else changed this subscription/)).toBeTruthy();
    expect(screen.queryByText('stale_subscription')).toBeNull();
    expect(screen.queryByTestId('mfa-challenge-code')).toBeNull();
  });

  it('mfa_required prompts for an authenticator code, then retries the same mark-paid once', async () => {
    mfa.listFactors.mockResolvedValue({
      data: { all: [{ id: 'factor-1', factor_type: 'totp', status: 'verified' }] },
      error: null,
    });
    mfa.challengeAndVerify.mockResolvedValue({ data: {}, error: null });
    markPaidMock.mockRejectedValueOnce(MFA_REQUIRED).mockResolvedValueOnce(SUCCESS_RESULT);
    await renderScreen(<AdminSubscriptionsScreen />);
    await screen.findByTestId('admin-sub-m1');
    await fireEvent.press(screen.getByTestId('admin-sub-mark-paid-m1'));
    await screen.findByTestId('mark-paid-form-m1');
    await fireEvent.changeText(screen.getByTestId('mark-paid-form-m1-period-end'), '2026-10-21');
    await fireEvent.press(screen.getByTestId('mark-paid-form-m1-submit'));

    await fireEvent.changeText(await screen.findByTestId('mfa-challenge-code'), '135790');
    await fireEvent.press(screen.getByTestId('mfa-challenge-submit'));

    expect(await screen.findByText('Payment recorded for Riley Chen.')).toBeTruthy();
    expect(mfa.challengeAndVerify).toHaveBeenCalledWith({ factorId: 'factor-1', code: '135790' });
    expect(markPaidMock).toHaveBeenCalledTimes(2);
    expect(markPaidMock.mock.calls[1][0]).toEqual(markPaidMock.mock.calls[0][0]);
  });

  it('cancelling the code prompt shows the mfa_required copy, never the raw error', async () => {
    markPaidMock.mockRejectedValue(MFA_REQUIRED);
    await renderScreen(<AdminSubscriptionsScreen />);
    await screen.findByTestId('admin-sub-m1');
    await fireEvent.press(screen.getByTestId('admin-sub-mark-paid-m1'));
    await screen.findByTestId('mark-paid-form-m1');
    await fireEvent.changeText(screen.getByTestId('mark-paid-form-m1-period-end'), '2026-10-21');
    await fireEvent.press(screen.getByTestId('mark-paid-form-m1-submit'));

    await fireEvent.press(await screen.findByTestId('mfa-challenge-cancel'));

    expect(await screen.findByText('Confirm your authenticator code first, then try again.')).toBeTruthy();
    expect(screen.queryByText('mfa_required')).toBeNull();
    expect(markPaidMock).toHaveBeenCalledTimes(1);
  });

  it('a list load answered mfa_required prompts, and the list loads after the code', async () => {
    mfa.listFactors.mockResolvedValue({
      data: { all: [{ id: 'factor-1', factor_type: 'totp', status: 'verified' }] },
      error: null,
    });
    mfa.challengeAndVerify.mockResolvedValue({ data: {}, error: null });
    listSubscriptionsMock.mockRejectedValueOnce(MFA_REQUIRED).mockResolvedValue([row()]);
    await renderScreen(<AdminSubscriptionsScreen />);

    await fireEvent.changeText(await screen.findByTestId('mfa-challenge-code'), '135790');
    await fireEvent.press(screen.getByTestId('mfa-challenge-submit'));

    expect(await screen.findByTestId('admin-sub-m1')).toBeTruthy();
    expect(listSubscriptionsMock).toHaveBeenCalledTimes(2);
  });

  it('disables the OTHER row\'s quick actions while a mark-paid submission is in flight', async () => {
    listSubscriptionsMock.mockResolvedValue([row({ memberId: 'm1' }), row({ memberId: 'm2', fullName: 'Casey Park' })]);
    let resolveMarkPaid: (value: MarkPaidResult) => void = () => {};
    markPaidMock.mockImplementation(
      () =>
        new Promise<MarkPaidResult>((resolve) => {
          resolveMarkPaid = resolve;
        }),
    );
    await renderScreen(<AdminSubscriptionsScreen />);
    await screen.findByTestId('admin-sub-m1');

    await fireEvent.press(screen.getByTestId('admin-sub-mark-paid-m1'));
    await screen.findByTestId('mark-paid-form-m1');
    await fireEvent.changeText(screen.getByTestId('mark-paid-form-m1-period-end'), '2026-10-21');
    await fireEvent.press(screen.getByTestId('mark-paid-form-m1-submit'));

    try {
      await waitFor(() =>
        expect(screen.getByTestId('admin-sub-mark-paid-m2').props.accessibilityState.disabled).toBe(true),
      );
      expect(screen.getByTestId('admin-sub-cancel-m2').props.accessibilityState.disabled).toBe(true);
    } finally {
      // Always settle the pending mutation, even if an assertion above threw --
      // an unresolved mock promise would otherwise dangle past this test.
      resolveMarkPaid(SUCCESS_RESULT);
    }
    await waitFor(() =>
      expect(screen.getByTestId('admin-sub-mark-paid-m2').props.accessibilityState.disabled).toBe(false),
    );
  });
});

describe('cancel subscription', () => {
  it('requires an explicit confirm before calling cancelSubscription', async () => {
    await renderScreen(<AdminSubscriptionsScreen />);
    await screen.findByTestId('admin-sub-m1');

    await fireEvent.press(screen.getByTestId('admin-sub-cancel-m1'));
    expect(await screen.findByTestId('admin-sub-cancel-submit')).toBeTruthy();
    expect(cancelSubscriptionMock).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByTestId('admin-sub-cancel-submit'));
    await waitFor(() => expect(cancelSubscriptionMock).toHaveBeenCalledWith('m1'));
  });

  it('"Keep subscription" backs out without calling cancelSubscription', async () => {
    await renderScreen(<AdminSubscriptionsScreen />);
    await screen.findByTestId('admin-sub-m1');

    await fireEvent.press(screen.getByTestId('admin-sub-cancel-m1'));
    await screen.findByTestId('admin-sub-cancel-submit');
    await fireEvent.press(screen.getByTestId('admin-sub-cancel-keep'));

    expect(screen.queryByTestId('admin-sub-cancel-submit')).toBeNull();
    expect(cancelSubscriptionMock).not.toHaveBeenCalled();
  });

  it('success shows the outcome and triggers a refetch of the list', async () => {
    await renderScreen(<AdminSubscriptionsScreen />);
    await screen.findByTestId('admin-sub-m1');

    await fireEvent.press(screen.getByTestId('admin-sub-cancel-m1'));
    await fireEvent.press(screen.getByTestId('admin-sub-cancel-submit'));

    expect(await screen.findByText("Riley Chen's subscription was canceled.")).toBeTruthy();
    await waitFor(() => expect(listSubscriptionsMock.mock.calls.length).toBeGreaterThanOrEqual(2));

    await fireEvent.press(screen.getByTestId('admin-sub-cancel-done-button'));
    expect(screen.queryByTestId('admin-sub-cancel-done')).toBeNull();
  });

  it('a cancel failure surfaces adminErrorMessage copy and offers a retry, never the raw error', async () => {
    cancelSubscriptionMock.mockRejectedValueOnce({ code: 'P0002', message: 'subscription_not_found' });
    await renderScreen(<AdminSubscriptionsScreen />);
    await screen.findByTestId('admin-sub-m1');

    await fireEvent.press(screen.getByTestId('admin-sub-cancel-m1'));
    await fireEvent.press(screen.getByTestId('admin-sub-cancel-submit'));

    expect(
      await screen.findByText('That member has no subscription yet, so there is nothing to cancel.'),
    ).toBeTruthy();
    expect(screen.queryByText('subscription_not_found')).toBeNull();
    expect(cancelSubscriptionMock).toHaveBeenCalledTimes(1);

    await fireEvent.press(screen.getByTestId('admin-sub-cancel-submit'));
    await waitFor(() => expect(cancelSubscriptionMock).toHaveBeenCalledTimes(2));
    expect(await screen.findByText("Riley Chen's subscription was canceled.")).toBeTruthy();
  });

  it('cancel is disabled on a row with nothing to cancel, so it can never be opened', async () => {
    listSubscriptionsMock.mockResolvedValue([row({ status: null, state: 'none' })]);
    await renderScreen(<AdminSubscriptionsScreen />);
    await screen.findByTestId('admin-sub-m1');
    expect(screen.getByTestId('admin-sub-cancel-m1').props.accessibilityState.disabled).toBe(true);
  });
});
