import {
  initialRemoveFlow,
  initialReviewFlow,
  NOTE_MAX_LENGTH,
  nextReportCursor,
  removeFlowReducer,
  reviewFlowReducer,
  reviewNeedsConfirmation,
  validateNote,
  type ReviewFlowState,
  type RemoveFlowState,
} from './reportFlow';
import type { AdminReportRow } from '../../features/admin/types';

describe('reviewNeedsConfirmation', () => {
  it('is false only for dismissed', () => {
    expect(reviewNeedsConfirmation('dismissed')).toBe(false);
    expect(reviewNeedsConfirmation('reviewed')).toBe(true);
    expect(reviewNeedsConfirmation('actioned')).toBe(true);
  });
});

describe('validateNote', () => {
  it('accepts a note at the limit and rejects one over it', () => {
    expect(validateNote('x'.repeat(NOTE_MAX_LENGTH))).toBeNull();
    expect(validateNote('x'.repeat(NOTE_MAX_LENGTH + 1))).toMatch(/2000/);
  });
});

describe('reviewFlowReducer', () => {
  it('opens into editing with reviewed as the default resolution and an empty note', () => {
    const state = reviewFlowReducer(initialReviewFlow, { type: 'open', reportId: 'r1', reportedName: 'Sam' });
    expect(state).toEqual({ status: 'editing', reportId: 'r1', reportedName: 'Sam', resolution: 'reviewed', note: '' });
  });

  it('lets resolution and note change while editing', () => {
    let state = reviewFlowReducer(initialReviewFlow, { type: 'open', reportId: 'r1', reportedName: 'Sam' });
    state = reviewFlowReducer(state, { type: 'setResolution', resolution: 'actioned' });
    state = reviewFlowReducer(state, { type: 'setNote', note: 'warned' });
    expect(state).toMatchObject({ status: 'editing', resolution: 'actioned', note: 'warned' });
  });

  it('submitting dismissed skips confirmation and goes straight to saving', () => {
    let state: ReviewFlowState = reviewFlowReducer(initialReviewFlow, { type: 'open', reportId: 'r1', reportedName: 'Sam' });
    state = reviewFlowReducer(state, { type: 'setResolution', resolution: 'dismissed' });
    state = reviewFlowReducer(state, { type: 'submit' });
    expect(state.status).toBe('saving');
  });

  it.each(['reviewed', 'actioned'] as const)('submitting %s stops at confirming until confirm is dispatched', (resolution) => {
    let state: ReviewFlowState = reviewFlowReducer(initialReviewFlow, { type: 'open', reportId: 'r1', reportedName: 'Sam' });
    state = reviewFlowReducer(state, { type: 'setResolution', resolution });
    state = reviewFlowReducer(state, { type: 'submit' });
    expect(state.status).toBe('confirming');
    state = reviewFlowReducer(state, { type: 'confirm' });
    expect(state.status).toBe('saving');
  });

  it('cancel from any non-saving step returns to idle', () => {
    let state: ReviewFlowState = reviewFlowReducer(initialReviewFlow, { type: 'open', reportId: 'r1', reportedName: 'Sam' });
    state = reviewFlowReducer(state, { type: 'cancel' });
    expect(state).toEqual({ status: 'idle' });
  });

  it('cancel is ignored while saving', () => {
    let state: ReviewFlowState = reviewFlowReducer(initialReviewFlow, { type: 'open', reportId: 'r1', reportedName: 'Sam' });
    state = reviewFlowReducer(state, { type: 'setResolution', resolution: 'dismissed' });
    state = reviewFlowReducer(state, { type: 'submit' });
    const saving = state;
    state = reviewFlowReducer(state, { type: 'cancel' });
    expect(state).toBe(saving);
  });

  it('fail from saving carries the message; succeed from saving carries the outcome', () => {
    let state: ReviewFlowState = reviewFlowReducer(initialReviewFlow, { type: 'open', reportId: 'r1', reportedName: 'Sam' });
    state = reviewFlowReducer(state, { type: 'setResolution', resolution: 'dismissed' });
    state = reviewFlowReducer(state, { type: 'submit' });

    const failed = reviewFlowReducer(state, { type: 'fail', message: 'boom' });
    expect(failed).toMatchObject({ status: 'error', message: 'boom', resolution: 'dismissed' });

    const succeeded = reviewFlowReducer(state, { type: 'succeed' });
    expect(succeeded).toEqual({ status: 'done', reportedName: 'Sam', resolution: 'dismissed' });
  });

  it('fail/succeed outside saving are no-ops', () => {
    expect(reviewFlowReducer(initialReviewFlow, { type: 'fail', message: 'x' })).toBe(initialReviewFlow);
    expect(reviewFlowReducer(initialReviewFlow, { type: 'succeed' })).toBe(initialReviewFlow);
  });

  it('a report cannot be re-opened mid-save', () => {
    let state: ReviewFlowState = reviewFlowReducer(initialReviewFlow, { type: 'open', reportId: 'r1', reportedName: 'Sam' });
    state = reviewFlowReducer(state, { type: 'setResolution', resolution: 'dismissed' });
    state = reviewFlowReducer(state, { type: 'submit' });
    const saving = state;
    state = reviewFlowReducer(state, { type: 'open', reportId: 'r2', reportedName: 'Riley' });
    expect(state).toBe(saving);
  });
});

describe('removeFlowReducer', () => {
  it('opens into editing with no group chosen', () => {
    const state = removeFlowReducer(initialRemoveFlow, { type: 'open', reportId: 'r1', memberId: 'u2', memberName: 'Sam' });
    expect(state).toEqual({
      status: 'editing',
      reportId: 'r1',
      memberId: 'u2',
      memberName: 'Sam',
      groupId: '',
      groupName: '',
      note: '',
    });
  });

  it('always requires an explicit confirm, whatever group is chosen', () => {
    let state: RemoveFlowState = removeFlowReducer(initialRemoveFlow, {
      type: 'open',
      reportId: 'r1',
      memberId: 'u2',
      memberName: 'Sam',
    });
    state = removeFlowReducer(state, { type: 'setGroup', groupId: 'g1', groupName: 'Beginners' });
    state = removeFlowReducer(state, { type: 'submit' });
    expect(state.status).toBe('confirming');
    state = removeFlowReducer(state, { type: 'confirm' });
    expect(state.status).toBe('saving');
  });

  it('succeed carries whether the membership was actually removed', () => {
    let state: RemoveFlowState = removeFlowReducer(initialRemoveFlow, {
      type: 'open',
      reportId: null,
      memberId: 'u2',
      memberName: 'Sam',
    });
    state = removeFlowReducer(state, { type: 'setGroup', groupId: 'g1', groupName: 'Beginners' });
    state = removeFlowReducer(state, { type: 'submit' });
    state = removeFlowReducer(state, { type: 'confirm' });
    state = removeFlowReducer(state, { type: 'succeed', removed: false });
    expect(state).toEqual({ status: 'done', memberName: 'Sam', groupName: 'Beginners', removed: false });
  });

  it('cancel returns to idle from editing, confirming or error, but not while saving', () => {
    let state: RemoveFlowState = removeFlowReducer(initialRemoveFlow, {
      type: 'open',
      reportId: null,
      memberId: 'u2',
      memberName: 'Sam',
    });
    expect(removeFlowReducer(state, { type: 'cancel' })).toEqual({ status: 'idle' });

    state = removeFlowReducer(state, { type: 'setGroup', groupId: 'g1', groupName: 'Beginners' });
    state = removeFlowReducer(state, { type: 'submit' });
    state = removeFlowReducer(state, { type: 'confirm' });
    const saving = state;
    expect(removeFlowReducer(state, { type: 'cancel' })).toBe(saving);
  });
});

describe('nextReportCursor', () => {
  const row = (id: string, createdAt: string): AdminReportRow => ({
    id,
    reporterId: null,
    reporterName: null,
    reportedUserId: null,
    reportedName: null,
    reason: 'x',
    status: 'open',
    contentRef: null,
    resolvedBy: null,
    resolvedAt: null,
    resolutionNote: null,
    createdAt,
  });

  it('is null for an empty page', () => {
    expect(nextReportCursor([], 30)).toBeNull();
  });

  it('is null when the page is shorter than the limit -- the last page', () => {
    expect(nextReportCursor([row('r1', '2026-09-20T00:00:00.000Z')], 30)).toBeNull();
  });

  it('is the last row (created_at, id) when the page is full', () => {
    const rows = [row('r1', '2026-09-20T00:00:02.000Z'), row('r2', '2026-09-20T00:00:01.000Z')];
    expect(nextReportCursor(rows, 2)).toEqual({ createdAt: '2026-09-20T00:00:01.000Z', id: 'r2' });
  });
});
