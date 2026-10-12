/**
 * `app/admin/moderation.tsx` — the review action and the remove-from-group
 * action. Gate/queue/filter/pagination states live in `moderationScreen.test.tsx`.
 */

import { fireEvent, screen, waitFor } from '@testing-library/react-native';

import AdminModerationScreen from '../../../app/admin/moderation';
import { listReports, removeFromGroup, reviewReport } from '../../features/admin/api';
import type { AdminReportRow } from '../../features/admin/types';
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

const listReportsMock = listReports as jest.Mock;
const reviewReportMock = reviewReport as jest.Mock;
const removeFromGroupMock = removeFromGroup as jest.Mock;
const authGetSession = supabase.auth.getSession as jest.Mock;
const from = supabase.from as jest.Mock;
const mfa = supabase.auth.mfa as unknown as { listFactors: jest.Mock; challengeAndVerify: jest.Mock };
const MFA_REQUIRED = { code: '42501', message: 'mfa_required' };

function setVerifiedFactor() {
  mfa.listFactors.mockResolvedValue({
    data: { all: [{ id: 'factor-1', factor_type: 'totp', status: 'verified' }] },
    error: null,
  });
  mfa.challengeAndVerify.mockResolvedValue({ data: {}, error: null });
}

let groups: { id: string; name: string }[] = [];

/** Signs in as an admin and stubs `groups` for `RemoveFromGroupPanel`'s picker (see its doc comment: no admin RPC lists groups, so it reads the plain, authenticated-read `groups` table directly). */
function setAdmin() {
  authGetSession.mockResolvedValue({ data: { session: { user: { id: 'admin-1' } } } });
  from.mockImplementation((table: string) => {
    if (table === 'profiles') {
      return { select: () => ({ eq: () => ({ maybeSingle: () => Promise.resolve({ data: { role: 'admin' }, error: null }) }) }) };
    }
    if (table === 'groups') {
      return { select: () => ({ order: () => Promise.resolve({ data: groups, error: null }) }) };
    }
    throw new Error(`moderationActions.test.tsx: unexpected table "${table}"`);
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
  groups = [];
  listReportsMock.mockResolvedValue([report()]);
  setAdmin();
});
afterEach(() => jest.restoreAllMocks());

describe('review action', () => {
  it('dismissing needs no extra confirmation step and calls reviewReport straight away', async () => {
    reviewReportMock.mockResolvedValue({ reportId: 'r1', actionId: 'a1', status: 'dismissed' });
    await renderScreen(<AdminModerationScreen />);
    await screen.findByTestId('admin-report-r1');

    await fireEvent.press(screen.getByLabelText('Review report about Sam'));
    expect(await screen.findByTestId('review-panel')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('review-resolution-dismissed'));
    await fireEvent.press(screen.getByTestId('review-submit'));

    expect(screen.queryByTestId('review-panel-confirm')).toBeNull();
    await waitFor(() => expect(reviewReportMock).toHaveBeenCalledWith('r1', 'dismissed', null));
    expect(await screen.findByTestId('review-panel-done')).toBeTruthy();
  });

  it('marking a report reviewed or actioned requires pressing an explicit confirm', async () => {
    reviewReportMock.mockResolvedValue({ reportId: 'r1', actionId: 'a1', status: 'actioned' });
    await renderScreen(<AdminModerationScreen />);
    await screen.findByTestId('admin-report-r1');

    await fireEvent.press(screen.getByLabelText('Review report about Sam'));
    await fireEvent.press(screen.getByTestId('review-resolution-actioned'));
    await fireEvent.press(screen.getByTestId('review-submit'));

    expect(reviewReportMock).not.toHaveBeenCalled();
    expect(await screen.findByTestId('review-panel-confirm')).toBeTruthy();
    expect(screen.getByText(/records a warning/)).toBeTruthy();

    await fireEvent.press(screen.getByTestId('review-confirm'));
    await waitFor(() => expect(reviewReportMock).toHaveBeenCalledWith('r1', 'actioned', null));
  });

  it('sends the trimmed note along with the resolution', async () => {
    reviewReportMock.mockResolvedValue({ reportId: 'r1', actionId: 'a1', status: 'dismissed' });
    await renderScreen(<AdminModerationScreen />);
    await screen.findByTestId('admin-report-r1');

    await fireEvent.press(screen.getByLabelText('Review report about Sam'));
    await fireEvent.press(screen.getByTestId('review-resolution-dismissed'));
    await fireEvent.changeText(screen.getByTestId('review-note'), '  not actionable  ');
    await fireEvent.press(screen.getByTestId('review-submit'));

    await waitFor(() => expect(reviewReportMock).toHaveBeenCalledWith('r1', 'dismissed', 'not actionable'));
  });

  it('a review failure surfaces adminErrorMessage copy, never the raw error', async () => {
    reviewReportMock.mockRejectedValue({ code: '42501', message: 'accused_cannot_review' });
    await renderScreen(<AdminModerationScreen />);
    await screen.findByTestId('admin-report-r1');

    await fireEvent.press(screen.getByLabelText('Review report about Sam'));
    await fireEvent.press(screen.getByTestId('review-resolution-dismissed'));
    await fireEvent.press(screen.getByTestId('review-submit'));

    expect(await screen.findByText('You cannot resolve a report that was filed about you.')).toBeTruthy();
    expect(screen.queryByText('accused_cannot_review')).toBeNull();
  });
});

describe('remove-from-group action', () => {
  it('requires choosing a group before it will continue', async () => {
    groups = [{ id: 'g1', name: 'Beginners' }];
    await renderScreen(<AdminModerationScreen />);
    await screen.findByTestId('admin-report-r1');

    await fireEvent.press(screen.getByLabelText('Remove Sam from a group'));
    await screen.findByTestId('remove-group-g1');
    await fireEvent.press(screen.getByTestId('remove-submit'));

    expect(screen.queryByTestId('remove-panel-confirm')).toBeNull();
    expect(await screen.findByText('Choose a group first.')).toBeTruthy();
    expect(removeFromGroupMock).not.toHaveBeenCalled();
  });

  it('requires an explicit confirm before calling removeFromGroup, then sends the right shape', async () => {
    groups = [{ id: 'g1', name: 'Beginners' }];
    removeFromGroupMock.mockResolvedValue({ removed: true, actionId: 'a2' });
    await renderScreen(<AdminModerationScreen />);
    await screen.findByTestId('admin-report-r1');

    await fireEvent.press(screen.getByLabelText('Remove Sam from a group'));
    await fireEvent.press(await screen.findByRole('button', { name: 'Beginners' }));
    await fireEvent.press(screen.getByTestId('remove-submit'));

    expect(removeFromGroupMock).not.toHaveBeenCalled();
    expect(await screen.findByTestId('remove-panel-confirm')).toBeTruthy();

    await fireEvent.press(screen.getByTestId('remove-confirm'));
    await waitFor(() =>
      expect(removeFromGroupMock).toHaveBeenCalledWith({ groupId: 'g1', memberId: 'u2', reportId: 'r1', note: null }),
    );
    expect(await screen.findByTestId('remove-panel-done')).toBeTruthy();
  });

  it('reports the already-gone case honestly instead of claiming a fresh removal', async () => {
    groups = [{ id: 'g1', name: 'Beginners' }];
    removeFromGroupMock.mockResolvedValue({ removed: false, actionId: 'a2' });
    await renderScreen(<AdminModerationScreen />);
    await screen.findByTestId('admin-report-r1');

    await fireEvent.press(screen.getByLabelText('Remove Sam from a group'));
    await fireEvent.press(await screen.findByRole('button', { name: 'Beginners' }));
    await fireEvent.press(screen.getByTestId('remove-submit'));
    await fireEvent.press(screen.getByTestId('remove-confirm'));

    expect(await screen.findByText(/already not in Beginners/)).toBeTruthy();
  });

  it('a remove failure surfaces adminErrorMessage copy, never the raw error', async () => {
    groups = [{ id: 'g1', name: 'Beginners' }];
    removeFromGroupMock.mockRejectedValue({ code: 'P0002', message: 'group_not_found' });
    await renderScreen(<AdminModerationScreen />);
    await screen.findByTestId('admin-report-r1');

    await fireEvent.press(screen.getByLabelText('Remove Sam from a group'));
    await fireEvent.press(await screen.findByRole('button', { name: 'Beginners' }));
    await fireEvent.press(screen.getByTestId('remove-submit'));
    await fireEvent.press(screen.getByTestId('remove-confirm'));

    expect(await screen.findByText('That group no longer exists.')).toBeTruthy();
    expect(screen.queryByText('group_not_found')).toBeNull();
  });

  it('is disabled on the row when the report carries no reported member id', async () => {
    listReportsMock.mockResolvedValue([report({ reportedUserId: null })]);
    await renderScreen(<AdminModerationScreen />);
    await screen.findByTestId('admin-report-r1');
    expect(screen.getByTestId('admin-report-r1-remove').props.accessibilityState.disabled).toBe(true);
  });
});

describe('mfa_required step-up', () => {
  it('a review answered mfa_required prompts for a code and retries the same review once', async () => {
    setVerifiedFactor();
    reviewReportMock
      .mockRejectedValueOnce(MFA_REQUIRED)
      .mockResolvedValueOnce({ reportId: 'r1', actionId: 'a1', status: 'dismissed' });
    await renderScreen(<AdminModerationScreen />);
    await screen.findByTestId('admin-report-r1');

    await fireEvent.press(screen.getByLabelText('Review report about Sam'));
    await fireEvent.press(screen.getByTestId('review-resolution-dismissed'));
    await fireEvent.press(screen.getByTestId('review-submit'));

    await fireEvent.changeText(await screen.findByTestId('mfa-challenge-code'), '246810');
    await fireEvent.press(screen.getByTestId('mfa-challenge-submit'));

    expect(await screen.findByTestId('review-panel-done')).toBeTruthy();
    expect(mfa.challengeAndVerify).toHaveBeenCalledWith({ factorId: 'factor-1', code: '246810' });
    expect(reviewReportMock).toHaveBeenCalledTimes(2);
    expect(reviewReportMock).toHaveBeenNthCalledWith(2, 'r1', 'dismissed', null);
  });

  it('a remove answered mfa_required prompts, and cancelling shows the step-up copy', async () => {
    groups = [{ id: 'g1', name: 'Beginners' }];
    removeFromGroupMock.mockRejectedValue(MFA_REQUIRED);
    await renderScreen(<AdminModerationScreen />);
    await screen.findByTestId('admin-report-r1');

    await fireEvent.press(screen.getByLabelText('Remove Sam from a group'));
    await fireEvent.press(await screen.findByRole('button', { name: 'Beginners' }));
    await fireEvent.press(screen.getByTestId('remove-submit'));
    await fireEvent.press(screen.getByTestId('remove-confirm'));

    await fireEvent.press(await screen.findByTestId('mfa-challenge-cancel'));

    expect(await screen.findByText('Confirm your authenticator code first, then try again.')).toBeTruthy();
    expect(removeFromGroupMock).toHaveBeenCalledTimes(1);
  });

  it('a queue load answered mfa_required prompts, and the queue loads after the code', async () => {
    setVerifiedFactor();
    listReportsMock.mockRejectedValueOnce(MFA_REQUIRED).mockResolvedValue([report()]);
    await renderScreen(<AdminModerationScreen />);

    await fireEvent.changeText(await screen.findByTestId('mfa-challenge-code'), '246810');
    await fireEvent.press(screen.getByTestId('mfa-challenge-submit'));

    expect(await screen.findByTestId('admin-report-r1')).toBeTruthy();
    expect(listReportsMock).toHaveBeenCalledTimes(2);
  });
});
