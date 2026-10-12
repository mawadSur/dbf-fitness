/**
 * Profile -> Blocked people (app/blocked-people.tsx).
 *
 * A block nobody can undo is a trap, and an unblock that hit the wrong row would silently
 * re-expose someone. So: names come from list_my_blocks, Unblock deletes exactly the caller's
 * own row for that person, the row disappears, and the community cache is invalidated so the
 * roster shows them again.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type { ReactElement } from 'react';

import BlockedPeopleScreen from '../../../app/blocked-people';
import * as communityApi from '../../features/community/api';
import { ThemeProvider } from '../../theme/ThemeProvider';

const mockRouter = { push: jest.fn(), back: jest.fn(), replace: jest.fn(), canGoBack: jest.fn(() => false) };
jest.mock('expo-router', () => ({ useRouter: () => mockRouter }));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('../../services/supabase/client', () => ({ supabase: {} }));
jest.mock('../../features/community/api', () => ({
  ...jest.requireActual('../../features/community/api'),
  fetchMyBlocks: jest.fn(),
  unblockUser: jest.fn(),
}));

const api = communityApi as jest.Mocked<typeof communityApi>;

const CASEY = { id: 'u2', fullName: 'Casey Lin', blockedAt: '2026-10-11T00:00:00Z' };
const DANA = { id: 'u3', fullName: 'Dana Ali', blockedAt: '2026-10-10T00:00:00Z' };

async function setup(ui: ReactElement) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } },
  });
  const invalidate = jest.spyOn(client, 'invalidateQueries');
  const view = await render(
    <QueryClientProvider client={client}>
      <ThemeProvider>{ui}</ThemeProvider>
    </QueryClientProvider>
  );
  return { view, invalidate };
}

beforeEach(() => {
  jest.clearAllMocks();
  api.fetchMyBlocks.mockResolvedValue([CASEY, DANA]);
  api.unblockUser.mockResolvedValue(undefined);
});

describe('Blocked people', () => {
  it('lists the people I blocked, by name', async () => {
    await setup(<BlockedPeopleScreen />);

    await screen.findByText('Casey Lin');
    expect(screen.getByText('Dana Ali')).toBeTruthy();
    expect(screen.getByTestId('unblock-u2').props.accessibilityLabel).toBe('Unblock Casey Lin');
  });

  it('unblocks exactly that person, drops the row and refreshes community data', async () => {
    // The server's view: once the row is deleted, the refetch no longer returns it.
    let blocked = [CASEY, DANA];
    api.fetchMyBlocks.mockImplementation(() => Promise.resolve(blocked));
    api.unblockUser.mockImplementation((id) => {
      blocked = blocked.filter((person) => person.id !== id);
      return Promise.resolve();
    });
    const { invalidate } = await setup(<BlockedPeopleScreen />);

    await fireEvent.press(await screen.findByTestId('unblock-u2'));

    await waitFor(() => expect(api.unblockUser).toHaveBeenCalledWith('u2'));
    expect(api.unblockUser).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.queryByText('Casey Lin')).toBeNull());
    expect(screen.getByText('Dana Ali')).toBeTruthy();
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['community'] });
  });

  it('keeps the row and explains when the unblock fails', async () => {
    api.unblockUser.mockRejectedValue(new Error('network request failed'));
    await setup(<BlockedPeopleScreen />);

    await fireEvent.press(await screen.findByTestId('unblock-u2'));

    await screen.findByTestId('blocked-people-unblock-error');
    expect(screen.getByText('Casey Lin')).toBeTruthy();
  });

  it('shows an empty state when nobody is blocked', async () => {
    api.fetchMyBlocks.mockResolvedValue([]);
    await setup(<BlockedPeopleScreen />);

    await screen.findByTestId('blocked-people-empty');
  });

  it('shows a retryable error when the list cannot load', async () => {
    api.fetchMyBlocks.mockRejectedValueOnce(new Error('boom')).mockResolvedValue([DANA]);
    await setup(<BlockedPeopleScreen />);

    await fireEvent.press(await screen.findByText('Retry'));
    await screen.findByText('Dana Ali');
  });

  it('goes back to Profile when there is no history', async () => {
    await setup(<BlockedPeopleScreen />);
    await screen.findByText('Casey Lin');

    await fireEvent.press(screen.getByLabelText(/back/i));
    expect(mockRouter.replace).toHaveBeenCalledWith('/(tabs)/profile');
  });
});
