/**
 * `app/roster/[memberId].tsx` — the gate, the member-history list (loading,
 * empty, error, pagination) and the snooze action. The roster list itself has
 * its own suite: `rosterScreen.test.tsx`.
 */

import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';

import RosterMemberScreen from '../../../app/roster/[memberId]';
import { fetchMemberHistory, snoozeMember } from '../../features/roster/api';
import type { MemberHistoryEntry } from '../../features/roster/types';
import { supabase } from '../../services/supabase/client';
import { renderScreen } from '../progress/testHarness';

const mockRouter = { push: jest.fn(), back: jest.fn(), replace: jest.fn(), canGoBack: jest.fn(() => true) };
const mockSearchParams: { memberId: string; fullName?: string } = { memberId: 'm1', fullName: 'Riley Chen' };
jest.mock('expo-router', () => ({
  useRouter: () => mockRouter,
  useLocalSearchParams: () => mockSearchParams,
}));

jest.mock('../../services/supabase/client', () => ({
  supabase: { auth: { getSession: jest.fn() }, from: jest.fn() },
}));

jest.mock('../../features/roster/api', () => ({
  ...jest.requireActual('../../features/roster/api'),
  fetchMemberHistory: jest.fn(),
  snoozeMember: jest.fn(),
}));

const fetchMemberHistoryMock = fetchMemberHistory as jest.Mock;
const snoozeMemberMock = snoozeMember as jest.Mock;
const authGetSession = supabase.auth.getSession as jest.Mock;
const from = supabase.from as jest.Mock;

const DAY_MS = 24 * 60 * 60 * 1000;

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
    throw new Error(`rosterMemberScreen.test.tsx: unexpected table "${table}"`);
  });
}

function entry(overrides: Partial<MemberHistoryEntry> = {}): MemberHistoryEntry {
  return {
    completionId: 'c1',
    completedAt: '2026-09-18T10:00:00.000Z',
    completedLocalDate: '2026-09-18',
    dayNumber: 3,
    blockName: 'Legs',
    status: 'completed',
    effortScore: 7,
    exercisesLogged: 5,
    ...overrides,
  };
}

beforeEach(() => {
  jest.clearAllMocks();
  mockSearchParams.memberId = 'm1';
  mockSearchParams.fullName = 'Riley Chen';
  fetchMemberHistoryMock.mockResolvedValue([]);
});
afterEach(() => jest.restoreAllMocks());

describe('RosterMemberScreen — gate', () => {
  it('a member is told this is coaches and admins only', async () => {
    setRole('member');
    await renderScreen(<RosterMemberScreen />);
    expect(await screen.findByText('Coaches and admins only')).toBeTruthy();
    expect(fetchMemberHistoryMock).not.toHaveBeenCalled();
  });

  it('a coach reaches the member detail', async () => {
    setRole('coach');
    await renderScreen(<RosterMemberScreen />);
    expect(await screen.findByTestId('roster-member-history')).toBeTruthy();
  });

  it('an admin ALSO reaches the member detail', async () => {
    setRole('admin');
    await renderScreen(<RosterMemberScreen />);
    expect(await screen.findByTestId('roster-member-history')).toBeTruthy();
  });
});

describe('RosterMemberScreen — header', () => {
  it('titles the screen with the name carried from the roster row', async () => {
    setRole('coach');
    await renderScreen(<RosterMemberScreen />);
    expect(await screen.findByText('Riley Chen')).toBeTruthy();
  });

  it('a deep link with no name falls back to a generic title, and still works', async () => {
    setRole('coach');
    mockSearchParams.fullName = undefined;
    fetchMemberHistoryMock.mockResolvedValueOnce([entry()]);
    await renderScreen(<RosterMemberScreen />);
    expect(await screen.findByText('Member')).toBeTruthy();
    expect(await screen.findByTestId('roster-history-c1')).toBeTruthy();
  });
});

describe('RosterMemberScreen — history list', () => {
  it('renders each session with its day, effort and date', async () => {
    setRole('coach');
    fetchMemberHistoryMock.mockResolvedValueOnce([
      entry({ completionId: 'c1', dayNumber: 3, blockName: 'Legs', effortScore: 7 }),
      entry({ completionId: 'c2', dayNumber: null, blockName: null, effortScore: null }),
    ]);
    await renderScreen(<RosterMemberScreen />);

    const scored = await screen.findByTestId('roster-history-c1');
    expect(scored).toBeTruthy();
    expect(await screen.findByText('Day 3 · Legs')).toBeTruthy();
    expect(screen.getByText(/Effort 7\/10/)).toBeTruthy();

    expect(screen.getByTestId('roster-history-c2')).toBeTruthy();
    expect(screen.getByText(/Effort Not scored/)).toBeTruthy();
  });

  it('an empty history explains why, not a blank screen', async () => {
    setRole('coach');
    fetchMemberHistoryMock.mockResolvedValue([]);
    await renderScreen(<RosterMemberScreen />);
    expect(await screen.findByText('No sessions yet')).toBeTruthy();
  });

  it('a failed history load surfaces the member-history fallback copy, never the raw error', async () => {
    setRole('coach');
    fetchMemberHistoryMock.mockRejectedValueOnce(new Error('boom'));
    await renderScreen(<RosterMemberScreen />);
    expect(await screen.findByText('Could not load this member’s history. Please try again.')).toBeTruthy();
    expect(screen.queryByText('boom')).toBeNull();

    fetchMemberHistoryMock.mockResolvedValueOnce([entry()]);
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByTestId('roster-history-c1')).toBeTruthy();
  });

  it('the member_not_found RPC error maps to its own coach-facing sentence', async () => {
    setRole('coach');
    fetchMemberHistoryMock.mockRejectedValueOnce(new Error('member_not_found'));
    await renderScreen(<RosterMemberScreen />);
    expect(await screen.findByText('That member no longer exists.')).toBeTruthy();
  });

  it('pull-to-refresh refetches the history', async () => {
    setRole('coach');
    let calls = 0;
    fetchMemberHistoryMock.mockImplementation(() => {
      calls += 1;
      return Promise.resolve([]);
    });
    await renderScreen(<RosterMemberScreen />);
    await screen.findByText('No sessions yet');

    await act(async () => {
      screen.getByTestId('roster-member-history').props.refreshControl.props.onRefresh();
    });
    await waitFor(() => expect(calls).toBe(2));
  });

  it('reaching the end of a full page asks for the next one with the last entry as the cursor', async () => {
    setRole('coach');
    const firstPage = Array.from({ length: 30 }, (_, i) =>
      entry({ completionId: `c${i}`, completedAt: `2026-09-${String(i + 1).padStart(2, '0')}T00:00:00.000Z` }),
    );
    fetchMemberHistoryMock.mockResolvedValueOnce(firstPage).mockResolvedValueOnce([]);
    await renderScreen(<RosterMemberScreen />);
    await screen.findByTestId('roster-history-c0');

    await act(async () => {
      screen.getByTestId('roster-member-history').props.onEndReached();
    });
    await waitFor(() => expect(fetchMemberHistoryMock).toHaveBeenCalledTimes(2));
    const last = firstPage[firstPage.length - 1];
    expect(fetchMemberHistoryMock.mock.calls[1][1]).toEqual(
      expect.objectContaining({
        after: { completedAt: last.completedAt, completionId: last.completionId },
      }),
    );
  });

  it('a short page is the last one -- no further fetch on end-reached', async () => {
    setRole('coach');
    fetchMemberHistoryMock.mockResolvedValueOnce([entry({ completionId: 'c1' })]);
    await renderScreen(<RosterMemberScreen />);
    await screen.findByTestId('roster-history-c1');

    await act(async () => {
      screen.getByTestId('roster-member-history').props.onEndReached();
    });
    expect(fetchMemberHistoryMock).toHaveBeenCalledTimes(1);
  });
});

describe('RosterMemberScreen — snooze', () => {
  it('picking a duration snoozes THIS member for a date within the 14-day cap', async () => {
    setRole('coach');
    snoozeMemberMock.mockResolvedValueOnce('2026-09-27T10:00:00.000Z');
    await renderScreen(<RosterMemberScreen />);
    const before = Date.now();

    await fireEvent.press(await screen.findByTestId('roster-snooze-3'));
    await waitFor(() => expect(snoozeMemberMock).toHaveBeenCalledTimes(1));

    const [calledMemberId, calledUntil] = snoozeMemberMock.mock.calls[0];
    expect(calledMemberId).toBe('m1');
    const untilMs = (calledUntil as Date).getTime();
    // ~3 days out, with slack for the test's own execution time.
    expect(untilMs - before).toBeGreaterThan(2.9 * DAY_MS);
    expect(untilMs - before).toBeLessThan(3.1 * DAY_MS);
    expect(untilMs - before).toBeLessThanOrEqual(14 * DAY_MS);
  });

  it('the longest quick-pick (2 weeks) never exceeds the server’s 14-day cap', async () => {
    setRole('coach');
    snoozeMemberMock.mockResolvedValueOnce('2026-10-08T10:00:00.000Z');
    await renderScreen(<RosterMemberScreen />);
    const before = Date.now();

    await fireEvent.press(await screen.findByTestId('roster-snooze-14'));
    await waitFor(() => expect(snoozeMemberMock).toHaveBeenCalledTimes(1));

    const untilMs = (snoozeMemberMock.mock.calls[0][1] as Date).getTime();
    expect(untilMs - before).toBeLessThanOrEqual(14 * DAY_MS + 5000);
    expect(untilMs - before).toBeGreaterThan(13.9 * DAY_MS);
  });

  it('a successful snooze shows the deadline the server actually stored', async () => {
    setRole('coach');
    snoozeMemberMock.mockResolvedValueOnce('2026-09-27T10:00:00.000Z');
    await renderScreen(<RosterMemberScreen />);
    await fireEvent.press(await screen.findByTestId('roster-snooze-3'));
    expect(await screen.findByTestId('roster-snooze-success')).toBeTruthy();
  });

  it('all snooze chips disable while one save is in flight', async () => {
    let release: (() => void) | undefined;
    setRole('coach');
    snoozeMemberMock.mockReturnValue(
      new Promise((resolve) => {
        release = () => resolve('2026-09-27T10:00:00.000Z');
      }),
    );
    await renderScreen(<RosterMemberScreen />);
    await fireEvent.press(await screen.findByTestId('roster-snooze-3'));

    await waitFor(() =>
      expect(screen.getByTestId('roster-snooze-1').props.accessibilityState.disabled).toBe(true),
    );
    expect(screen.getByTestId('roster-snooze-7').props.accessibilityState.disabled).toBe(true);

    await act(async () => {
      release?.();
    });
    await waitFor(() => expect(screen.getByTestId('roster-snooze-1').props.accessibilityState.disabled).toBe(false));
  });

  it('the snooze_too_long RPC error maps to its own coach-facing sentence, and the raw error is hidden', async () => {
    setRole('coach');
    snoozeMemberMock.mockRejectedValueOnce(new Error('snooze_too_long'));
    await renderScreen(<RosterMemberScreen />);
    await fireEvent.press(await screen.findByTestId('roster-snooze-14'));
    expect(await screen.findByTestId('roster-snooze-error')).toBeTruthy();
    expect(await screen.findByText('You can snooze a member for at most 14 days.')).toBeTruthy();
    expect(screen.queryByText('snooze_too_long')).toBeNull();
  });
});
