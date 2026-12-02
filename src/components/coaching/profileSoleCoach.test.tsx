/**
 * Profile tab x single-coach setting: the TIMING of the "Change coach" button and of the
 * sole-coach refetch. Split out of coachingScreens.test.tsx (which pins the steady states) to
 * keep that file under the 500-line limit.
 *
 * Every assertion here is synchronous on purpose (`getBy`, never `findBy` for the button): a
 * `findByLabelText('Change coach')` waits until the button appears EVENTUALLY, which is exactly
 * how a late pop-in, or a blink off-and-on during a refetch, slipped past the earlier tests.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react-native';

import ProfileScreen from '../../../app/(tabs)/profile';
import * as coachingApi from '../../features/coaching/api';
import * as subApi from '../../features/subscriptions/api';
import { supabase } from '../../services/supabase/client';
import { ThemeProvider } from '../../theme/ThemeProvider';

const mockRouter = { push: jest.fn(), back: jest.fn(), replace: jest.fn(), canGoBack: jest.fn(() => true) };
jest.mock('expo-router', () => ({ useRouter: () => mockRouter }));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('../../services/supabase/client', () => ({
  supabase: { auth: { signOut: jest.fn(), getSession: jest.fn() }, rpc: jest.fn(), from: jest.fn() },
}));
jest.mock('../../features/coaching/api', () => ({
  ...jest.requireActual('../../features/coaching/api'),
  fetchMyCoach: jest.fn(),
  fetchSoleCoachId: jest.fn(),
}));
jest.mock('../../features/subscriptions/api', () => ({ fetchSubscriptionState: jest.fn() }));

const api = coachingApi as jest.Mocked<typeof coachingApi>;
const subs = subApi as jest.Mocked<typeof subApi>;

function setAccount(a: { id: string; email: string; fullName: string; role: 'member' | 'coach' }) {
  (supabase.auth.getSession as jest.Mock).mockResolvedValue({ data: { session: { user: { id: a.id, email: a.email } } } });
  (supabase.from as jest.Mock).mockReturnValue({
    select: () => ({
      eq: () => ({ maybeSingle: () => Promise.resolve({ data: { full_name: a.fullName, role: a.role }, error: null }) }),
    }),
  });
}

/** A promise the test settles by hand, to hold a query in `pending` for as long as it needs. */
function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

async function renderProfile() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  return render(
    <QueryClientProvider client={client}>
      <ThemeProvider>
        <ProfileScreen />
      </ThemeProvider>
    </QueryClientProvider>,
  );
}

const DANA = { coachId: 'c1', fullName: 'Dana Reyes', bio: null, specialties: [], acceptingMembers: true };
const HALEEM = { coachId: 'haleem', fullName: 'Coach Haleem', bio: null, specialties: [], acceptingMembers: true };

beforeEach(() => {
  jest.clearAllMocks();
  setAccount({ id: 'u1', email: 'jordan@example.com', fullName: 'Jordan', role: 'member' });
  subs.fetchSubscriptionState.mockResolvedValue({ state: 'active', currentPeriodEnd: '2026-10-01T00:00:00Z', daysOverdue: 0, graceDaysLeft: 0 } as never);
  api.fetchSoleCoachId.mockResolvedValue(null);
});

describe('profile tab: Change coach timing', () => {
  it('multi-coach mode: the coach card never renders without its button while the setting loads', async () => {
    const sole = deferred<string | null>();
    api.fetchSoleCoachId.mockReturnValue(sole.promise);
    api.fetchMyCoach.mockResolvedValue(DANA);
    await renderProfile();
    await screen.findByText('Jordan');
    await waitFor(() => expect(api.fetchMyCoach).toHaveBeenCalled());
    // Setting still pending: the card waits behind the skeleton instead of showing button-less.
    expect(screen.getByLabelText('Loading coach')).toBeTruthy();
    expect(screen.queryByText('Dana Reyes')).toBeNull();

    await act(async () => sole.resolve(null));
    // Card and button arrive in the same render: the first render that has the card has the button.
    await waitFor(() => expect(screen.getByText('Dana Reyes')).toBeTruthy());
    expect(screen.getByLabelText('Change coach')).toBeTruthy();
  });

  it('single-coach mode: the button never flashes in for a member who has the sole coach', async () => {
    const sole = deferred<string | null>();
    api.fetchSoleCoachId.mockReturnValue(sole.promise);
    api.fetchMyCoach.mockResolvedValue(HALEEM);
    await renderProfile();
    await screen.findByText('Jordan');
    await waitFor(() => expect(api.fetchMyCoach).toHaveBeenCalled());
    expect(screen.queryByLabelText('Change coach')).toBeNull();

    await act(async () => sole.resolve('haleem'));
    await waitFor(() => expect(screen.getByText('Coach Haleem')).toBeTruthy());
    expect(screen.queryByLabelText('Change coach')).toBeNull();
  });

  it('an errored setting keeps the button visible through a pull-to-refresh refetch', async () => {
    api.fetchSoleCoachId.mockRejectedValue(new Error('PGRST202'));
    api.fetchMyCoach.mockResolvedValue(HALEEM);
    await renderProfile();
    expect(await screen.findByLabelText('Change coach')).toBeTruthy();

    // The refetch hangs: TanStack puts the data-less, errored query back to `pending`.
    const sole = deferred<string | null>();
    api.fetchSoleCoachId.mockReturnValue(sole.promise);
    const calls = api.fetchSoleCoachId.mock.calls.length;
    await act(async () => {
      void screen.getByTestId('profile-scroll').props.refreshControl.props.onRefresh();
    });
    expect(api.fetchSoleCoachId.mock.calls.length).toBeGreaterThan(calls);
    expect(screen.getByLabelText('Change coach')).toBeTruthy();

    await act(async () => sole.reject(new Error('PGRST202')));
    expect(screen.getByLabelText('Change coach')).toBeTruthy();
  });
});

describe('profile tab: pull-to-refresh and the sole-coach id', () => {
  it('a coach account refetches the sole-coach id too, so a failed first load can recover his photo', async () => {
    setAccount({ id: 'haleem', email: 'haleem@example.com', fullName: 'Coach Haleem', role: 'coach' });
    api.fetchSoleCoachId.mockRejectedValueOnce(new Error('offline'));
    await renderProfile();
    expect(await screen.findByTestId('identity-header')).toBeTruthy();
    await waitFor(() => expect(api.fetchSoleCoachId).toHaveBeenCalledTimes(1));
    expect(screen.queryByTestId('avatar-photo', { includeHiddenElements: true })).toBeNull();

    api.fetchSoleCoachId.mockResolvedValue('haleem');
    await act(async () => {
      await screen.getByTestId('profile-scroll').props.refreshControl.props.onRefresh();
    });
    expect(api.fetchSoleCoachId).toHaveBeenCalledTimes(2);
    await waitFor(() =>
      expect(screen.getAllByTestId('avatar-photo', { includeHiddenElements: true })).toHaveLength(1),
    );
  });
});
