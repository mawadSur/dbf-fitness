import { rejectSyncRequest, syncResponseBody } from './logic';

describe('rejectSyncRequest', () => {
  it('accepts a POST with a bearer token', () => {
    expect(rejectSyncRequest('POST', 'Bearer eyJ.abc')).toBeNull();
  });

  it.each(['GET', 'PUT', 'OPTIONS'])('%s is 405', (method) => {
    expect(rejectSyncRequest(method, 'Bearer x')).toEqual({ status: 405, error: 'method_not_allowed' });
  });

  it.each([null, '', 'Bearer', 'Basic abc', 'token'])('authorization %p is 401', (header) => {
    expect(rejectSyncRequest('POST', header)).toEqual({ status: 401, error: 'unauthorized' });
  });
});

describe('syncResponseBody', () => {
  it('reports why nothing was written', () => {
    expect(syncResponseBody({ action: 'ignore', reason: 'not_entitled' })).toEqual({ ok: true, ignored: 'not_entitled' });
  });

  it('reports the database outcome of an applied resync', () => {
    const write = {
      action: 'apply' as const,
      memberId: 'm',
      status: 'active' as const,
      periodEnd: '2026-11-12T12:00:00.000Z',
      keepPeriodEnd: false,
      extendOnly: true,
      cancelAtPeriodEnd: false,
      eventAt: null,
      endsNow: false,
      providerRef: 'm',
      amountCents: null,
      currency: null,
      note: 'n',
    };
    expect(syncResponseBody(write, 'applied')).toEqual({ ok: true, outcome: 'applied' });
    expect(syncResponseBody(write, null)).toEqual({ ok: true, outcome: 'unknown' });
  });
});
