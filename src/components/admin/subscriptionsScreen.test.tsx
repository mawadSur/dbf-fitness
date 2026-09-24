/**
 * `app/admin/subscriptions.tsx` — the gate, the list's loading/empty/error
 * states, the state filter and keyset pagination. Mark-paid and cancel have
 * their own suite: `subscriptionsActions.test.tsx`.
 */

import { act, fireEvent, screen, waitFor, within } from '@testing-library/react-native';

import AdminSubscriptionsScreen from '../../../app/admin/subscriptions';
import { listSubscriptions } from '../../features/admin/api';
import type { AdminSubscriptionRow } from '../../features/admin/types';
import { supabase } from '../../services/supabase/client';
import { renderScreen } from '../progress/testHarness';

const mockRouter = { push: jest.fn(), back: jest.fn(), replace: jest.fn(), canGoBack: jest.fn(() => true) };
jest.mock('expo-router', () => ({ useRouter: () => mockRouter }));

jest.mock('../../services/supabase/client', () => ({
  supabase: { auth: { getSession: jest.fn() }, from: jest.fn() },
}));

// Auto-mocked: the screen only ever needs these three functions, and their own
// mapping/shape is already covered by `src/features/admin/api.test.ts`.
jest.mock('../../features/admin/api');

const listSubscriptionsMock = listSubscriptions as jest.Mock;
const authGetSession = supabase.auth.getSession as jest.Mock;
const from = supabase.from as jest.Mock;

/** `useRole()`'s `fetchRole()` reads `profiles.role` for the signed-in user -- this is the only table the gate itself touches. */
function setRole(role: 'member' | 'coach' | 'admin' | null) {
  authGetSession.mockResolvedValue({ data: { session: { user: { id: 'staff-1' } } } });
  from.mockImplementation((table: string) => {
    if (table === 'profiles') {
      return {
        select: () => ({
          eq: () => ({ maybeSingle: () => Promise.resolve({ data: role ? { role } : null, error: null }) }),
        }),
      };
    }
    throw new Error(`subscriptionsScreen.test.tsx: unexpected table "${table}"`);
  });
}

function row(overrides: Partial<AdminSubscriptionRow> = {}): AdminSubscriptionRow {
  return {
    memberId: 'm1',
    fullName: 'Riley Chen',
    coachId: 'c1',
    coachName: 'Dana',
    status: 'active',
    currentPeriodEnd: '2026-10-21T00:00:00.000Z',
    cancelAtPeriodEnd: false,
    provider: 'manual',
    state: 'active',
    daysOverdue: 0,
    graceDaysLeft: 0,
    updatedAt: '2026-09-01T00:00:00.000Z',
    ...overrides,
  };
}

beforeEach(() => {
  jest.clearAllMocks();
  listSubscriptionsMock.mockResolvedValue([]);
});
afterEach(() => jest.restoreAllMocks());

describe('AdminSubscriptionsScreen — gate', () => {
  it('a member is told this is admins only and given somewhere to go', async () => {
    setRole('member');
    await renderScreen(<AdminSubscriptionsScreen />);
    expect(await screen.findByText('Admins only')).toBeTruthy();
    expect(listSubscriptionsMock).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('button', { name: 'Go back' }));
    expect(mockRouter.back).toHaveBeenCalled();
  });

  // Payments are strictly admin, same as moderation: a coach must land on the
  // same refusal a member does, never the list.
  it('a coach is ALSO refused, not let into the list', async () => {
    setRole('coach');
    await renderScreen(<AdminSubscriptionsScreen />);
    expect(await screen.findByText('Admins only')).toBeTruthy();
    expect(listSubscriptionsMock).not.toHaveBeenCalled();
  });

  it('an admin gets the list', async () => {
    setRole('admin');
    listSubscriptionsMock.mockResolvedValueOnce([row()]);
    await renderScreen(<AdminSubscriptionsScreen />);
    expect(await screen.findByTestId('admin-sub-m1')).toBeTruthy();
  });

  it('an access check that fails is retryable and never shows the raw error', async () => {
    let attempts = 0;
    authGetSession.mockResolvedValue({ data: { session: { user: { id: 'staff-1' } } } });
    from.mockImplementation(() => ({
      select: () => ({
        eq: () => ({
          maybeSingle: () => {
            attempts += 1;
            return Promise.resolve(
              attempts === 1
                ? { data: null, error: new Error('profiles exploded') }
                : { data: { role: 'member' }, error: null },
            );
          },
        }),
      }),
    }));
    await renderScreen(<AdminSubscriptionsScreen />);
    expect(await screen.findByText('Could not check your access.')).toBeTruthy();
    expect(screen.queryByText('profiles exploded')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Admins only')).toBeTruthy();
  });
});

describe('AdminSubscriptionsScreen — list', () => {
  it('renders each member with the shared state-to-tone badge', async () => {
    setRole('admin');
    listSubscriptionsMock.mockResolvedValueOnce([
      row({ memberId: 'm1', fullName: 'Riley Chen', state: 'active' }),
      row({ memberId: 'm2', fullName: 'Casey Park', state: 'grace', graceDaysLeft: 3 }),
      row({ memberId: 'm3', fullName: 'Jordan Lee', state: 'expired' }),
    ]);
    await renderScreen(<AdminSubscriptionsScreen />);

    expect(await screen.findByTestId('admin-sub-m1')).toBeTruthy();
    // Scoped to each row: the filter chips share some of the same words
    // ("Active", "Expired") as the state badges, so an unscoped label lookup
    // is ambiguous.
    expect(within(screen.getByTestId('admin-sub-m1')).getByText('Riley Chen')).toBeTruthy();
    expect(within(screen.getByTestId('admin-sub-m1')).getByLabelText('Active')).toBeTruthy();
    expect(within(screen.getByTestId('admin-sub-m2')).getByText('Casey Park')).toBeTruthy();
    expect(within(screen.getByTestId('admin-sub-m2')).getByLabelText(/^Payment overdue/)).toBeTruthy();
    expect(within(screen.getByTestId('admin-sub-m3')).getByText('Jordan Lee')).toBeTruthy();
    expect(within(screen.getByTestId('admin-sub-m3')).getByLabelText('Expired')).toBeTruthy();
  });

  it('an empty list says why, not a blank screen, and differs when a filter is active', async () => {
    setRole('admin');
    listSubscriptionsMock.mockResolvedValue([]);
    await renderScreen(<AdminSubscriptionsScreen />);
    expect(await screen.findByText('No members match')).toBeTruthy();
    expect(screen.getByText('No members found yet.')).toBeTruthy();

    await fireEvent.press(screen.getByTestId('admin-subscriptions-filter-active'));
    expect(await screen.findByText('Try a different filter.')).toBeTruthy();
  });

  it('a failed load surfaces adminErrorMessage copy, never the raw server text', async () => {
    setRole('admin');
    listSubscriptionsMock.mockRejectedValueOnce({ code: '42501', message: 'admin_required' });
    await renderScreen(<AdminSubscriptionsScreen />);
    expect(await screen.findByText('Only an admin can do this.')).toBeTruthy();
    expect(screen.queryByText('admin_required')).toBeNull();

    listSubscriptionsMock.mockResolvedValueOnce([row()]);
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByTestId('admin-sub-m1')).toBeTruthy();
  });

  it('defaults to no filter, and pressing a chip re-queries with the new state', async () => {
    setRole('admin');
    listSubscriptionsMock.mockResolvedValue([]);
    await renderScreen(<AdminSubscriptionsScreen />);

    await waitFor(() =>
      expect(listSubscriptionsMock).toHaveBeenCalledWith(expect.objectContaining({ state: null })),
    );

    await fireEvent.press(screen.getByTestId('admin-subscriptions-filter-grace'));
    await waitFor(() =>
      expect(listSubscriptionsMock).toHaveBeenCalledWith(expect.objectContaining({ state: 'grace' })),
    );

    await fireEvent.press(screen.getByTestId('admin-subscriptions-filter-all'));
    await waitFor(() =>
      expect(listSubscriptionsMock).toHaveBeenCalledWith(expect.objectContaining({ state: null })),
    );
  });

  it('pull-to-refresh refetches the list', async () => {
    setRole('admin');
    let calls = 0;
    listSubscriptionsMock.mockImplementation(() => {
      calls += 1;
      return Promise.resolve([]);
    });
    await renderScreen(<AdminSubscriptionsScreen />);
    await screen.findByText('No members match');

    await act(async () => {
      screen.getByTestId('admin-subscriptions-list').props.refreshControl.props.onRefresh();
    });
    await waitFor(() => expect(calls).toBe(2));
  });

  it('reaching the end of a full page asks for the next one with the last row as the cursor', async () => {
    setRole('admin');
    const firstPage = Array.from({ length: 30 }, (_, i) => row({ memberId: `m${i}`, fullName: `Member ${i}` }));
    listSubscriptionsMock.mockResolvedValueOnce(firstPage).mockResolvedValueOnce([]);
    await renderScreen(<AdminSubscriptionsScreen />);
    await screen.findByTestId('admin-sub-m0');

    await act(async () => {
      screen.getByTestId('admin-subscriptions-list').props.onEndReached();
    });
    await waitFor(() => expect(listSubscriptionsMock).toHaveBeenCalledTimes(2));
    const last = firstPage[firstPage.length - 1];
    expect(listSubscriptionsMock.mock.calls[1][0]).toEqual(
      expect.objectContaining({ afterMemberId: last.memberId }),
    );
  });

  it('a short page is the last one -- no further fetch on end-reached', async () => {
    setRole('admin');
    listSubscriptionsMock.mockResolvedValueOnce([row({ memberId: 'm1' })]);
    await renderScreen(<AdminSubscriptionsScreen />);
    await screen.findByTestId('admin-sub-m1');

    await act(async () => {
      screen.getByTestId('admin-subscriptions-list').props.onEndReached();
    });
    expect(listSubscriptionsMock).toHaveBeenCalledTimes(1);
  });
});
