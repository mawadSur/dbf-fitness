// Confirm-before-destructive state machine for "cancel this member's subscription",
// mirroring src/components/coaching/confirmFlow.ts one-to-one: a cancel is a real
// behaviour change for a real member, so it always passes through an explicit
// confirm step, never a bare single-tap action.

export type CancelFlowState =
  | { status: 'idle' }
  | { status: 'confirming'; memberId: string; memberName: string }
  | { status: 'saving'; memberId: string; memberName: string }
  | { status: 'error'; memberId: string; memberName: string; message: string }
  | { status: 'done'; memberName: string };

export type CancelFlowAction =
  | { type: 'select'; memberId: string; memberName: string }
  | { type: 'cancel' }
  | { type: 'submit' }
  | { type: 'fail'; message: string }
  | { type: 'succeed' };

export const initialCancelFlow: CancelFlowState = { status: 'idle' };

export function cancelFlowReducer(state: CancelFlowState, action: CancelFlowAction): CancelFlowState {
  switch (action.type) {
    case 'select':
      if (state.status === 'saving') return state;
      return { status: 'confirming', memberId: action.memberId, memberName: action.memberName };
    case 'cancel':
      return state.status === 'saving' ? state : { status: 'idle' };
    case 'submit':
      return state.status === 'confirming' || state.status === 'error'
        ? { status: 'saving', memberId: state.memberId, memberName: state.memberName }
        : state;
    case 'fail':
      return state.status === 'saving'
        ? { status: 'error', memberId: state.memberId, memberName: state.memberName, message: action.message }
        : state;
    case 'succeed':
      return state.status === 'saving' ? { status: 'done', memberName: state.memberName } : state;
    default:
      return state;
  }
}
