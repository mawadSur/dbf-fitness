import { cancelFlowReducer, initialCancelFlow, type CancelFlowState } from './cancelFlow';

const confirming: CancelFlowState = { status: 'confirming', memberId: 'm1', memberName: 'Riley' };
const saving: CancelFlowState = { status: 'saving', memberId: 'm1', memberName: 'Riley' };

describe('cancelFlowReducer', () => {
  it('select opens the confirm panel', () => {
    expect(cancelFlowReducer(initialCancelFlow, { type: 'select', memberId: 'm1', memberName: 'Riley' })).toEqual(
      confirming,
    );
  });

  it('submit moves confirming and error to saving, ignores idle', () => {
    expect(cancelFlowReducer(confirming, { type: 'submit' })).toEqual(saving);
    expect(
      cancelFlowReducer({ ...confirming, status: 'error', message: 'boom' }, { type: 'submit' }),
    ).toEqual(saving);
    expect(cancelFlowReducer(initialCancelFlow, { type: 'submit' })).toBe(initialCancelFlow);
  });

  it('fail keeps the member and records the message; succeed completes', () => {
    expect(cancelFlowReducer(saving, { type: 'fail', message: 'Could not cancel.' })).toEqual({
      status: 'error',
      memberId: 'm1',
      memberName: 'Riley',
      message: 'Could not cancel.',
    });
    expect(cancelFlowReducer(saving, { type: 'succeed' })).toEqual({ status: 'done', memberName: 'Riley' });
  });

  it('cannot cancel or reselect while saving', () => {
    expect(cancelFlowReducer(saving, { type: 'cancel' })).toBe(saving);
    expect(cancelFlowReducer(saving, { type: 'select', memberId: 'm2', memberName: 'Jordan' })).toBe(saving);
  });

  it('cancel returns to idle from confirming, error and done', () => {
    expect(cancelFlowReducer(confirming, { type: 'cancel' })).toEqual({ status: 'idle' });
    expect(cancelFlowReducer({ ...confirming, status: 'error', message: 'x' }, { type: 'cancel' })).toEqual({
      status: 'idle',
    });
    expect(cancelFlowReducer({ status: 'done', memberName: 'Riley' }, { type: 'cancel' })).toEqual({
      status: 'idle',
    });
  });
});
