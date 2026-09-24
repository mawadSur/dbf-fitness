/**
 * `app/roster.tsx` — the coach/admin gate, the attention summary, the roster
 * list's status/priority presentation, pagination and its loading/empty/error
 * states. The member detail route has its own suite: `rosterMemberScreen.test.tsx`.
 */

import { act, fireEvent, screen, waitFor, within } from '@testing-library/react-native';

import RosterScreen from '../../../app/roster';
import { fetchAttentionCounts, fetchRoster } from '../../features/roster/api';
import type { AttentionCounts, RosterMember } from '../../features/roster/types';
import { supabase } from '../../services/supabase/client';
import { renderScreen } from '../progress/testHarness';

const mockRouter = { push: jest.fn(), back: jest.fn(), replace: jest.fn(), canGoBack: jest.fn(() => true) };
jest.mock('expo-router', () => ({ useRouter: () => mockRouter }));

jest.mock('../../services/supabase/client', () => ({
  supabase: { auth: { getSession: jest.fn() }, from: jest.fn() },
}));

// `nextRosterCursor` is a pure function the screen relies on for pagination --
// kept real. Only the network-backed calls are mocked.
jest.mock('../../features/roster/api', () => ({
  ...jest.requireActual('../../features/roster/api'),
  fetchRoster: jest.fn(),
  fetchAttentionCounts: jest.fn(),
}));

const fetchRosterMock = fetchRoster as jest.Mock;
const fetchAttentionCountsMock = fetchAttentionCounts as jest.Mock;
const authGetSession = supabase.auth.getSession as jest.Mock;
const from = supabase.from as jest.Mock;

/** `useRole()`'s `fetchRole()` reads `profiles.role` -- the only table this gate touches. */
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
    throw new Error(`rosterScreen.test.tsx: unexpected table "${table}"`);
  });
}

function member(overrides: Partial<RosterMember> = {}): RosterMember {
  return {
    memberId: 'm1',
    fullName: 'Riley Chen',
    subscriptionState: 'active',
    subscriptionPeriodEnd: '2026-10-21T00:00:00.000Z',
    coachAssignedAt: '2026-01-01T00:00:00.000Z',
    planSource: 'coach',
    needsTailoring: false,
    hasPlan: true,
    lastCompletedAt: '2026-09-18T10:00:00.000Z',
    completions7d: 2,
    completions30d: 8,
    streak: 3,
    unscoredCount: 0,
    daysInactive: 1,
    status: 'active',
    priority: 3,
    activityAt: '2026-09-18T10:00:00.000Z',
    snoozedUntil: null,
    ...overrides,
  };
}

function counts(overrides: Partial<AttentionCounts> = {}): AttentionCounts {
  return {
    noPlan: 0,
    starterNeedsTailoring: 0,
    unscoredSessions: 0,
    inactiveMembers: 0,
    pendingReports: 0,
    accessExpiring: 0,
    total: 0,
    ...overrides,
  };
}

beforeEach(() => {
  jest.clearAllMocks();
  fetchRosterMock.mockResolvedValue([]);
  fetchAttentionCountsMock.mockResolvedValue(counts());
});
afterEach(() => jest.restoreAllMocks());

describe('RosterScreen — gate', () => {
  it('a member is told this is coaches and admins only, and given somewhere to go', async () => {
    setRole('member');
    await renderScreen(<RosterScreen />);
    expect(await screen.findByText('Coaches and admins only')).toBeTruthy();
    expect(fetchRosterMock).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('button', { name: 'Go to your workouts' }));
    expect(mockRouter.replace).toHaveBeenCalledWith('/workout');
  });

  it('a coach gets the roster', async () => {
    setRole('coach');
    fetchRosterMock.mockResolvedValueOnce([member()]);
    await renderScreen(<RosterScreen />);
    expect(await screen.findByTestId('roster-row-m1')).toBeTruthy();
  });

  it('an admin ALSO gets the roster, not the member gate', async () => {
    setRole('admin');
    fetchRosterMock.mockResolvedValueOnce([member()]);
    await renderScreen(<RosterScreen />);
    expect(await screen.findByTestId('roster-row-m1')).toBeTruthy();
    expect(screen.queryByText('Coaches and admins only')).toBeNull();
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
    await renderScreen(<RosterScreen />);
    expect(await screen.findByText('Could not check your access.')).toBeTruthy();
    expect(screen.queryByText('profiles exploded')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Coaches and admins only')).toBeTruthy();
  });
});

describe('RosterScreen — attention summary', () => {
  it('renders the attention counts as tone-coded chips, worst-first', async () => {
    setRole('coach');
    fetchAttentionCountsMock.mockResolvedValueOnce(
      counts({ noPlan: 3, inactiveMembers: 5, unscoredSessions: 2, total: 10 }),
    );
    await renderScreen(<RosterScreen />);
    expect(await screen.findByTestId('roster-attention-chips')).toBeTruthy();
    expect(screen.getByLabelText('3 need a plan')).toBeTruthy();
    expect(screen.getByLabelText('5 inactive')).toBeTruthy();
    expect(screen.getByLabelText('2 unscored')).toBeTruthy();
    expect(screen.getByText('10 across your roster')).toBeTruthy();
  });

  it('a coach never sees the admin-only pending-reports chip, even nonzero', async () => {
    setRole('coach');
    fetchAttentionCountsMock.mockResolvedValueOnce(counts({ pendingReports: 4 }));
    await renderScreen(<RosterScreen />);
    await screen.findByTestId('roster-attention-chips');
    expect(screen.queryByTestId('roster-attention-pending_reports')).toBeNull();
  });

  it('an admin sees the pending-reports chip', async () => {
    setRole('admin');
    fetchAttentionCountsMock.mockResolvedValueOnce(counts({ pendingReports: 4 }));
    await renderScreen(<RosterScreen />);
    expect(await screen.findByLabelText('4 pending reports')).toBeTruthy();
  });

  it('a failed attention load is retryable without blocking the roster list underneath', async () => {
    setRole('coach');
    fetchAttentionCountsMock.mockRejectedValueOnce(new Error('boom'));
    fetchRosterMock.mockResolvedValueOnce([member()]);
    await renderScreen(<RosterScreen />);
    expect(await screen.findByText('Could not load what needs your attention.')).toBeTruthy();
    // The list itself is a separate query and still renders.
    expect(await screen.findByTestId('roster-row-m1')).toBeTruthy();

    fetchAttentionCountsMock.mockResolvedValueOnce(counts({ total: 1, noPlan: 1 }));
    await fireEvent.press(screen.getByTestId('roster-attention-retry'));
    expect(await screen.findByLabelText('1 needs a plan')).toBeTruthy();
  });
});

describe('RosterScreen — list', () => {
  it('shows each member with the tone-mapped status badge and the worst-first priority indicator', async () => {
    setRole('coach');
    fetchRosterMock.mockResolvedValueOnce([
      member({ memberId: 'm1', fullName: 'No Plan Nina', status: 'no_plan', priority: 0 }),
      member({ memberId: 'm2', fullName: 'Idle Ian', status: 'inactive', priority: 2, daysInactive: 9 }),
      member({ memberId: 'm3', fullName: 'Active Amy', status: 'active', priority: 3 }),
    ]);
    await renderScreen(<RosterScreen />);

    const worst = await screen.findByTestId('roster-row-m1');
    expect(within(worst).getByText('No Plan Nina')).toBeTruthy();
    expect(within(worst).getByLabelText('No plan')).toBeTruthy();
    expect(within(worst).getByText('Highest priority')).toBeTruthy();

    const inactiveRow = screen.getByTestId('roster-row-m2');
    expect(within(inactiveRow).getByLabelText('Inactive')).toBeTruthy();

    const calm = screen.getByTestId('roster-row-m3');
    expect(within(calm).getByLabelText('Active')).toBeTruthy();
    expect(within(calm).getByText('Low priority')).toBeTruthy();

    // The dot's colour actually differs between the worst and the calm row --
    // proof the tone mapping is wired, not just the label text.
    const worstDot = screen.getByTestId('roster-row-priority-m1');
    const calmDot = screen.getByTestId('roster-row-priority-m3');
    expect(worstDot.props.style.backgroundColor).not.toBe(calmDot.props.style.backgroundColor);
  });

  it('a snoozed member shows the snoozed badge', async () => {
    setRole('coach');
    const future = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString();
    fetchRosterMock.mockResolvedValueOnce([member({ memberId: 'm1', snoozedUntil: future })]);
    await renderScreen(<RosterScreen />);
    expect(await screen.findByTestId('roster-row-snoozed-m1')).toBeTruthy();
  });

  it('pressing a row navigates to that member, carrying the name for the header', async () => {
    setRole('coach');
    fetchRosterMock.mockResolvedValueOnce([member({ memberId: 'm1', fullName: 'Riley Chen' })]);
    await renderScreen(<RosterScreen />);
    await fireEvent.press(await screen.findByTestId('roster-row-m1'));
    expect(mockRouter.push).toHaveBeenCalledWith('/roster/m1?fullName=Riley%20Chen');
  });

  it('an empty roster explains why, not a blank screen', async () => {
    setRole('coach');
    fetchRosterMock.mockResolvedValue([]);
    await renderScreen(<RosterScreen />);
    expect(await screen.findByText('No members yet')).toBeTruthy();
  });

  it('a failed roster load surfaces the roster fallback copy, never the raw error', async () => {
    setRole('coach');
    fetchRosterMock.mockRejectedValueOnce(new Error('boom'));
    await renderScreen(<RosterScreen />);
    expect(await screen.findByText('Could not load your roster. Please try again.')).toBeTruthy();
    expect(screen.queryByText('boom')).toBeNull();

    fetchRosterMock.mockResolvedValueOnce([member()]);
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByTestId('roster-row-m1')).toBeTruthy();
  });

  it('the not_entitled RPC error maps to its own coach-facing sentence', async () => {
    setRole('coach');
    fetchRosterMock.mockRejectedValueOnce(new Error('not_entitled'));
    await renderScreen(<RosterScreen />);
    expect(await screen.findByText('Only this member’s coach or an admin can see this.')).toBeTruthy();
  });

  it('pull-to-refresh refetches both the roster and the attention counts', async () => {
    setRole('coach');
    let rosterCalls = 0;
    let countsCalls = 0;
    fetchRosterMock.mockImplementation(() => {
      rosterCalls += 1;
      return Promise.resolve([]);
    });
    fetchAttentionCountsMock.mockImplementation(() => {
      countsCalls += 1;
      return Promise.resolve(counts());
    });
    await renderScreen(<RosterScreen />);
    await screen.findByText('No members yet');

    await act(async () => {
      screen.getByTestId('roster-list').props.refreshControl.props.onRefresh();
    });
    await waitFor(() => expect(rosterCalls).toBe(2));
    expect(countsCalls).toBe(2);
  });

  it('reaching the end of a full page asks for the next one with the last row as the cursor', async () => {
    setRole('coach');
    const firstPage = Array.from({ length: 30 }, (_, i) =>
      member({ memberId: `m${i}`, fullName: `Member ${i}`, activityAt: `2026-09-${String(i + 1).padStart(2, '0')}T00:00:00.000Z` }),
    );
    fetchRosterMock.mockResolvedValueOnce(firstPage).mockResolvedValueOnce([]);
    await renderScreen(<RosterScreen />);
    await screen.findByTestId('roster-row-m0');

    await act(async () => {
      screen.getByTestId('roster-list').props.onEndReached();
    });
    await waitFor(() => expect(fetchRosterMock).toHaveBeenCalledTimes(2));
    const last = firstPage[firstPage.length - 1];
    expect(fetchRosterMock.mock.calls[1][0]).toEqual(
      expect.objectContaining({
        after: { priority: last.priority, activityAt: last.activityAt, memberId: last.memberId },
      }),
    );
  });

  it('a short page is the last one -- no further fetch on end-reached', async () => {
    setRole('coach');
    fetchRosterMock.mockResolvedValueOnce([member({ memberId: 'm1' })]);
    await renderScreen(<RosterScreen />);
    await screen.findByTestId('roster-row-m1');

    await act(async () => {
      screen.getByTestId('roster-list').props.onEndReached();
    });
    expect(fetchRosterMock).toHaveBeenCalledTimes(1);
  });
});
