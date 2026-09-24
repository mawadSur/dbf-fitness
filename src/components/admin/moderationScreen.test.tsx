/**
 * `app/admin/moderation.tsx` — the gate, the queue's loading/empty/error states,
 * the status filter and pagination. Review/remove-from-group actions have their
 * own suite: `moderationActions.test.tsx`.
 */

import { act, fireEvent, screen, waitFor, within } from '@testing-library/react-native';

import AdminModerationScreen from '../../../app/admin/moderation';
import { listReports } from '../../features/admin/api';
import type { AdminReportRow } from '../../features/admin/types';
import { supabase } from '../../services/supabase/client';
import { renderScreen } from '../progress/testHarness';
import { SKELETON_DELAY_MS } from '../ui/useDelayedVisible';

const mockRouter = { push: jest.fn(), back: jest.fn(), replace: jest.fn(), canGoBack: jest.fn(() => true) };
jest.mock('expo-router', () => ({ useRouter: () => mockRouter }));

jest.mock('../../services/supabase/client', () => ({
  supabase: { auth: { getSession: jest.fn() }, from: jest.fn() },
}));

// Auto-mocked: the screen only ever needs these three functions, and their own
// mapping/shape is already covered by `src/features/admin/api.test.ts`.
jest.mock('../../features/admin/api');

const listReportsMock = listReports as jest.Mock;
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
    throw new Error(`moderationScreen.test.tsx: unexpected table "${table}"`);
  });
}

function report(overrides: Partial<AdminReportRow> = {}): AdminReportRow {
  return {
    id: 'r1',
    reporterId: 'u1',
    reporterName: 'Jordan',
    reportedUserId: 'u2',
    reportedName: 'Sam',
    reason: 'Abusive message',
    status: 'open',
    contentRef: null,
    resolvedBy: null,
    resolvedAt: null,
    resolutionNote: null,
    createdAt: '2026-09-20T00:00:00.000Z',
    ...overrides,
  };
}

beforeEach(() => {
  jest.clearAllMocks();
  listReportsMock.mockResolvedValue([]);
});
afterEach(() => jest.restoreAllMocks());

describe('AdminModerationScreen — gate', () => {
  it('waits 300ms before drawing the access skeleton', async () => {
    jest.useFakeTimers();
    try {
      authGetSession.mockReturnValue(new Promise(() => {}));
      from.mockReturnValue({ select: () => ({ eq: () => ({ maybeSingle: () => new Promise(() => {}) }) }) });
      await renderScreen(<AdminModerationScreen />);

      expect(screen.queryByTestId('moderation-list-skeleton')).toBeNull();
      await act(async () => {
        jest.advanceTimersByTime(SKELETON_DELAY_MS);
      });
      expect(screen.getByTestId('moderation-list-skeleton')).toBeTruthy();
    } finally {
      jest.useRealTimers();
    }
  });

  it('a member is told this is admins only', async () => {
    setRole('member');
    await renderScreen(<AdminModerationScreen />);
    expect(await screen.findByText('Admins only')).toBeTruthy();
    expect(listReportsMock).not.toHaveBeenCalled();
    // No second "Go back" action here (see effort-review.tsx): the header's own
    // back chevron is the only exit, so it must still work on the gate screen.
    await fireEvent.press(screen.getByTestId('screen-header-back'));
    expect(mockRouter.back).toHaveBeenCalled();
  });

  // The one refusal this build adds: moderation stopped being a coach screen
  // (20260921131000_moderation_admin.sql -- "coaches are no longer moderators"),
  // so a coach must land on the SAME refusal a member does, never the queue.
  it('a coach is ALSO refused, not let into the queue', async () => {
    setRole('coach');
    await renderScreen(<AdminModerationScreen />);
    expect(await screen.findByText('Admins only')).toBeTruthy();
    expect(listReportsMock).not.toHaveBeenCalled();
  });

  it('an admin gets the queue', async () => {
    setRole('admin');
    listReportsMock.mockResolvedValueOnce([report()]);
    await renderScreen(<AdminModerationScreen />);
    expect(await screen.findByTestId('admin-report-r1')).toBeTruthy();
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
    await renderScreen(<AdminModerationScreen />);
    expect(await screen.findByText('Could not check your access.')).toBeTruthy();
    expect(screen.queryByText('profiles exploded')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Admins only')).toBeTruthy();
  });
});

describe('AdminModerationScreen — queue', () => {
  it('renders reports with reporter, reason and a status badge each', async () => {
    setRole('admin');
    listReportsMock.mockResolvedValueOnce([
      report({ id: 'r1', status: 'open', reportedName: 'Sam' }),
      report({ id: 'r2', status: 'actioned', reportedName: 'Riley', reporterName: 'Casey', reason: 'Spam' }),
    ]);
    await renderScreen(<AdminModerationScreen />);

    expect(await screen.findByTestId('admin-report-r1')).toBeTruthy();
    // Status labels also appear as filter chips above the list, so scope the
    // query to each row's own card rather than the whole screen.
    expect(within(screen.getByTestId('admin-report-r1')).getByText('Open')).toBeTruthy();
    expect(within(screen.getByTestId('admin-report-r2')).getByText('Actioned')).toBeTruthy();
    expect(screen.getByText('Riley')).toBeTruthy();
    expect(screen.getByText('Reported by Casey')).toBeTruthy();
    expect(screen.getByText('Spam')).toBeTruthy();
  });

  it('an empty queue says why, not a blank screen', async () => {
    setRole('admin');
    listReportsMock.mockResolvedValueOnce([]);
    await renderScreen(<AdminModerationScreen />);
    expect(await screen.findByText('No reports')).toBeTruthy();
    expect(await screen.findByText(/the app is calm/i)).toBeTruthy();
  });

  it('a failed load surfaces adminErrorMessage copy, never the raw server text', async () => {
    setRole('admin');
    listReportsMock.mockRejectedValueOnce({ code: '42501', message: 'admin_required' });
    await renderScreen(<AdminModerationScreen />);
    expect(await screen.findByText('Only an admin can do this.')).toBeTruthy();
    expect(screen.queryByText('admin_required')).toBeNull();

    listReportsMock.mockResolvedValueOnce([]);
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('No reports')).toBeTruthy();
  });

  it('defaults to the open filter, and pressing a chip re-queries with the new status', async () => {
    setRole('admin');
    listReportsMock.mockResolvedValue([]);
    await renderScreen(<AdminModerationScreen />);

    await waitFor(() => expect(listReportsMock).toHaveBeenCalledWith(expect.objectContaining({ status: 'open' })));

    await fireEvent.press(screen.getByTestId('moderation-filter-all'));
    await waitFor(() => expect(listReportsMock).toHaveBeenCalledWith(expect.objectContaining({ status: 'all' })));

    await fireEvent.press(screen.getByTestId('moderation-filter-dismissed'));
    await waitFor(() =>
      expect(listReportsMock).toHaveBeenCalledWith(expect.objectContaining({ status: 'dismissed' })),
    );
  });

  it('pull-to-refresh refetches the queue', async () => {
    setRole('admin');
    let calls = 0;
    listReportsMock.mockImplementation(() => {
      calls += 1;
      return Promise.resolve([]);
    });
    await renderScreen(<AdminModerationScreen />);
    await screen.findByText('No reports');

    await act(async () => {
      screen.getByTestId('moderation-list').props.refreshControl.props.onRefresh();
    });
    await waitFor(() => expect(calls).toBe(2));
  });

  it('reaching the end of a full page asks for the next one with the last row as the cursor', async () => {
    setRole('admin');
    const firstPage = Array.from({ length: 30 }, (_, i) =>
      report({ id: `r${i}`, createdAt: `2026-09-01T00:00:${String(59 - i).padStart(2, '0')}.000Z` }),
    );
    listReportsMock.mockResolvedValueOnce(firstPage).mockResolvedValueOnce([]);
    await renderScreen(<AdminModerationScreen />);
    await screen.findByTestId('admin-report-r0');

    await act(async () => {
      screen.getByTestId('moderation-list').props.onEndReached();
    });
    await waitFor(() => expect(listReportsMock).toHaveBeenCalledTimes(2));
    const last = firstPage[firstPage.length - 1];
    expect(listReportsMock.mock.calls[1][0]).toEqual(
      expect.objectContaining({ after: { createdAt: last.createdAt, id: last.id } }),
    );
  });

  it('a short page is the last one -- no further fetch on end-reached', async () => {
    setRole('admin');
    listReportsMock.mockResolvedValueOnce([report({ id: 'r1' })]);
    await renderScreen(<AdminModerationScreen />);
    await screen.findByTestId('admin-report-r1');

    await act(async () => {
      screen.getByTestId('moderation-list').props.onEndReached();
    });
    expect(listReportsMock).toHaveBeenCalledTimes(1);
  });

  // The accused never being able to read a report about themselves is enforced
  // server-side (admin_list_reports excludes the caller's own reports; RLS does
  // the same). This screen must not "help" by reading the table directly --
  // it only ever goes through `listReports`, so it can never show something the
  // RPC decided to withhold.
  it('never reads moderation data outside the vetted RPC wrappers', async () => {
    setRole('admin');
    listReportsMock.mockResolvedValueOnce([report()]);
    await renderScreen(<AdminModerationScreen />);
    await screen.findByTestId('admin-report-r1');

    const tables = from.mock.calls.map(([table]) => table);
    expect(tables.length).toBeGreaterThan(0);
    expect(tables.every((table) => table === 'profiles')).toBe(true);
  });
});
