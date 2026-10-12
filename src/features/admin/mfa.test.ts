import { supabase } from '../../services/supabase/client';
import {
  enrollTotp,
  listTotpFactors,
  mfaErrorMessage,
  needsStepUp,
  normalizeTotpCode,
  stepUpWithTotp,
  unenrollFactor,
  verifyTotpEnrollment,
} from './mfa';

jest.mock('../../services/supabase/client', () => ({
  supabase: {
    auth: {
      mfa: {
        listFactors: jest.fn(),
        enroll: jest.fn(),
        unenroll: jest.fn(),
        challengeAndVerify: jest.fn(),
      },
    },
  },
}));

const mfa = supabase.auth.mfa as unknown as {
  listFactors: jest.Mock;
  enroll: jest.Mock;
  unenroll: jest.Mock;
  challengeAndVerify: jest.Mock;
};

const factor = (id: string, status: 'verified' | 'unverified', type = 'totp') => ({
  id,
  factor_type: type,
  status,
  friendly_name: `F ${id}`,
  created_at: '2026-10-12T00:00:00Z',
  updated_at: '2026-10-12T00:00:00Z',
});

beforeEach(() => {
  jest.clearAllMocks();
  mfa.listFactors.mockResolvedValue({ data: { all: [], totp: [], phone: [] }, error: null });
  mfa.unenroll.mockResolvedValue({ data: {}, error: null });
  mfa.challengeAndVerify.mockResolvedValue({ data: {}, error: null });
});

describe('normalizeTotpCode', () => {
  it.each([
    ['123456', '123456'],
    ['123 456', '123456'],
    ['123-456', '123456'],
  ])('accepts %s', (input, expected) => {
    expect(normalizeTotpCode(input)).toBe(expected);
  });

  it.each(['', '12345', '1234567', '12345a', 'abcdef'])('rejects %p', (input) => {
    expect(normalizeTotpCode(input)).toBeNull();
  });
});

describe('listTotpFactors', () => {
  it('maps TOTP factors (verified and not) and ignores other factor types', async () => {
    mfa.listFactors.mockResolvedValue({
      data: { all: [factor('a', 'verified'), factor('b', 'unverified'), factor('p', 'verified', 'phone')] },
      error: null,
    });

    await expect(listTotpFactors()).resolves.toEqual([
      { id: 'a', friendlyName: 'F a', verified: true, createdAt: '2026-10-12T00:00:00Z' },
      { id: 'b', friendlyName: 'F b', verified: false, createdAt: '2026-10-12T00:00:00Z' },
    ]);
  });

  it('throws the GoTrue error', async () => {
    const error = new Error('boom');
    mfa.listFactors.mockResolvedValue({ data: null, error });
    await expect(listTotpFactors()).rejects.toBe(error);
  });
});

describe('enrollTotp', () => {
  it('clears unverified leftovers, then returns the QR svg and secret', async () => {
    mfa.listFactors.mockResolvedValue({
      data: { all: [factor('old', 'unverified'), factor('keep', 'verified')] },
      error: null,
    });
    mfa.enroll.mockResolvedValue({
      data: { id: 'new', type: 'totp', totp: { qr_code: '<svg/>', secret: 'SECRET', uri: 'otpauth://x' } },
      error: null,
    });

    await expect(enrollTotp()).resolves.toEqual({ factorId: 'new', qrCodeSvg: '<svg/>', secret: 'SECRET' });
    expect(mfa.unenroll).toHaveBeenCalledTimes(1);
    expect(mfa.unenroll).toHaveBeenCalledWith({ factorId: 'old' });
    expect(mfa.enroll).toHaveBeenCalledWith({ factorType: 'totp', friendlyName: 'DBF admin authenticator' });
  });

  it('fails closed on an incomplete enrol response rather than showing a blank QR', async () => {
    mfa.enroll.mockResolvedValue({ data: { id: 'new', totp: { qr_code: '', secret: 'S' } }, error: null });
    await expect(enrollTotp()).rejects.toThrow('enroll_incomplete');
  });
});

describe('verification', () => {
  it('verifies a new factor with the normalized code', async () => {
    await verifyTotpEnrollment('f1', '123 456');
    expect(mfa.challengeAndVerify).toHaveBeenCalledWith({ factorId: 'f1', code: '123456' });
  });

  it('never sends a malformed code to the server', async () => {
    await expect(verifyTotpEnrollment('f1', '12')).rejects.toThrow('invalid_code_format');
    expect(mfa.challengeAndVerify).not.toHaveBeenCalled();
  });

  it('steps up with the first VERIFIED factor', async () => {
    mfa.listFactors.mockResolvedValue({
      data: { all: [factor('pending', 'unverified'), factor('real', 'verified')] },
      error: null,
    });
    await stepUpWithTotp('654321');
    expect(mfa.challengeAndVerify).toHaveBeenCalledWith({ factorId: 'real', code: '654321' });
  });

  it('refuses to step up without a verified factor', async () => {
    await expect(stepUpWithTotp('654321')).rejects.toThrow('no_verified_factor');
  });

  it('surfaces a wrong code', async () => {
    const error = Object.assign(new Error('Invalid TOTP code entered'), { code: 'mfa_verification_failed' });
    mfa.challengeAndVerify.mockResolvedValue({ data: null, error });
    await expect(verifyTotpEnrollment('f1', '000000')).rejects.toBe(error);
    expect(mfaErrorMessage(error)).toMatch(/did not match/);
  });

  it('unenrolls and throws the GoTrue error', async () => {
    const error = Object.assign(new Error('AAL2 required'), { code: 'insufficient_aal' });
    mfa.unenroll.mockResolvedValue({ data: null, error });
    await expect(unenrollFactor('f1')).rejects.toBe(error);
  });
});

describe('needsStepUp', () => {
  it('recognises the admin RPC gate and GoTrue aal errors', () => {
    expect(needsStepUp({ code: '42501', message: 'mfa_required' })).toBe(true);
    expect(needsStepUp({ code: 'insufficient_aal', message: 'AAL2 required' })).toBe(true);
  });

  it('does not treat other failures (including admin_required) as a step-up', () => {
    expect(needsStepUp({ code: '42501', message: 'admin_required' })).toBe(false);
    expect(needsStepUp(new Error('network request failed'))).toBe(false);
    expect(needsStepUp(null)).toBe(false);
  });
});
