/**
 * Pure state machines for the two moderation actions on `app/admin/moderation.tsx`
 * (review a report, remove a member from a group), plus the report queue's keyset
 * cursor helper. Kept side-effect free so every transition is unit-testable without
 * mounting the screen -- same shape as `src/components/coaching/confirmFlow.ts`.
 */

import type { AdminReportRow, ReportCursor, ReportStatus } from '../../features/admin/types';

/** A report can only be resolved TO one of these -- `open` is where it starts, not a target. */
export type ReviewResolution = Exclude<ReportStatus, 'open'>;

export const REVIEW_RESOLUTIONS: readonly ReviewResolution[] = ['reviewed', 'actioned', 'dismissed'];

export const NOTE_MAX_LENGTH = 2000;

/** Matches the `resolution_note` / `moderation_actions.note` check constraints (<= 2000 chars). */
export function validateNote(note: string): string | null {
  return note.length > NOTE_MAX_LENGTH ? `Keep the note under ${NOTE_MAX_LENGTH} characters.` : null;
}

/**
 * Only `dismissed` leaves the accused with no mark: `review_report()` writes a
 * `warn` moderation_actions row for BOTH `reviewed` and `actioned`
 * (20260921131000_moderation_admin.sql), so those two get an extra confirmation
 * step before the RPC fires and `dismissed` does not.
 */
export function reviewNeedsConfirmation(resolution: ReviewResolution): boolean {
  return resolution !== 'dismissed';
}

// ---------------------------------------------------------------------------
// Review flow
// ---------------------------------------------------------------------------

/** Fields carried by every non-idle, non-done step of the review flow. */
type ReviewFlowFields = { reportId: string; reportedName: string; resolution: ReviewResolution; note: string };

export type ReviewFlowState =
  | { status: 'idle' }
  | ({ status: 'editing' } & ReviewFlowFields)
  | ({ status: 'confirming' } & ReviewFlowFields)
  | ({ status: 'saving' } & ReviewFlowFields)
  | ({ status: 'error'; message: string } & ReviewFlowFields)
  | { status: 'done'; reportedName: string; resolution: ReviewResolution };

export type ReviewFlowAction =
  | { type: 'open'; reportId: string; reportedName: string }
  | { type: 'setResolution'; resolution: ReviewResolution }
  | { type: 'setNote'; note: string }
  | { type: 'submit' }
  | { type: 'confirm' }
  | { type: 'cancel' }
  | { type: 'fail'; message: string }
  | { type: 'succeed' };

export const initialReviewFlow: ReviewFlowState = { status: 'idle' };

function reviewFields(state: ReviewFlowFields): ReviewFlowFields {
  return { reportId: state.reportId, reportedName: state.reportedName, resolution: state.resolution, note: state.note };
}

export function reviewFlowReducer(state: ReviewFlowState, action: ReviewFlowAction): ReviewFlowState {
  switch (action.type) {
    case 'open':
      if (state.status === 'saving') return state;
      return { status: 'editing', reportId: action.reportId, reportedName: action.reportedName, resolution: 'reviewed', note: '' };
    case 'setResolution':
      return state.status === 'editing' || state.status === 'error'
        ? { status: 'editing', ...reviewFields(state), resolution: action.resolution }
        : state;
    case 'setNote':
      return state.status === 'editing' || state.status === 'error'
        ? { status: 'editing', ...reviewFields(state), note: action.note }
        : state;
    case 'submit':
      if (state.status !== 'editing' && state.status !== 'error') return state;
      return {
        status: reviewNeedsConfirmation(state.resolution) ? 'confirming' : 'saving',
        ...reviewFields(state),
      };
    case 'confirm':
      return state.status === 'confirming' ? { status: 'saving', ...reviewFields(state) } : state;
    case 'cancel':
      return state.status === 'saving' ? state : { status: 'idle' };
    case 'fail':
      return state.status === 'saving' ? { status: 'error', ...reviewFields(state), message: action.message } : state;
    case 'succeed':
      return state.status === 'saving'
        ? { status: 'done', reportedName: state.reportedName, resolution: state.resolution }
        : state;
    default:
      return state;
  }
}

// ---------------------------------------------------------------------------
// Remove-from-group flow
// ---------------------------------------------------------------------------

/** Fields carried by every non-idle, non-done step of the remove-from-group flow. */
type RemoveFlowFields = {
  reportId: string | null;
  memberId: string;
  memberName: string;
  groupId: string;
  groupName: string;
  note: string;
};

export type RemoveFlowState =
  | { status: 'idle' }
  | ({ status: 'editing' } & RemoveFlowFields)
  | ({ status: 'confirming' } & RemoveFlowFields)
  | ({ status: 'saving' } & RemoveFlowFields)
  | ({ status: 'error'; message: string } & RemoveFlowFields)
  | { status: 'done'; memberName: string; groupName: string; removed: boolean };

export type RemoveFlowAction =
  | { type: 'open'; reportId: string | null; memberId: string; memberName: string }
  | { type: 'setGroup'; groupId: string; groupName: string }
  | { type: 'setNote'; note: string }
  | { type: 'submit' }
  | { type: 'confirm' }
  | { type: 'cancel' }
  | { type: 'fail'; message: string }
  | { type: 'succeed'; removed: boolean };

export const initialRemoveFlow: RemoveFlowState = { status: 'idle' };

function removeFields(state: RemoveFlowFields): RemoveFlowFields {
  return {
    reportId: state.reportId,
    memberId: state.memberId,
    memberName: state.memberName,
    groupId: state.groupId,
    groupName: state.groupName,
    note: state.note,
  };
}

export function removeFlowReducer(state: RemoveFlowState, action: RemoveFlowAction): RemoveFlowState {
  switch (action.type) {
    case 'open':
      if (state.status === 'saving') return state;
      return {
        status: 'editing',
        reportId: action.reportId,
        memberId: action.memberId,
        memberName: action.memberName,
        groupId: '',
        groupName: '',
        note: '',
      };
    case 'setGroup':
      return state.status === 'editing' || state.status === 'error'
        ? { status: 'editing', ...removeFields(state), groupId: action.groupId, groupName: action.groupName }
        : state;
    case 'setNote':
      return state.status === 'editing' || state.status === 'error'
        ? { status: 'editing', ...removeFields(state), note: action.note }
        : state;
    case 'submit':
      // Always a confirmation step -- removal is a real consequence for a real
      // member and there is no "safe" resolution the way `dismissed` is for a review.
      return state.status === 'editing' || state.status === 'error'
        ? { status: 'confirming', ...removeFields(state) }
        : state;
    case 'confirm':
      return state.status === 'confirming' ? { status: 'saving', ...removeFields(state) } : state;
    case 'cancel':
      return state.status === 'saving' ? state : { status: 'idle' };
    case 'fail':
      return state.status === 'saving' ? { status: 'error', ...removeFields(state), message: action.message } : state;
    case 'succeed':
      return state.status === 'saving'
        ? { status: 'done', memberName: state.memberName, groupName: state.groupName, removed: action.removed }
        : state;
    default:
      return state;
  }
}

// ---------------------------------------------------------------------------
// Pagination
// ---------------------------------------------------------------------------

/** The cursor to pass as `after` for the next page, or null when the page was the last one. */
export function nextReportCursor(page: readonly AdminReportRow[], limit: number): ReportCursor | null {
  if (page.length < limit || page.length === 0) return null;
  const last = page[page.length - 1];
  return { createdAt: last.createdAt, id: last.id };
}
