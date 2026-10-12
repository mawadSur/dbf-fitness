import {
  CODE_INVALID_MESSAGE,
  EMAIL_CODE_LENGTH,
  RATE_LIMITED_MESSAGE,
  RESET_FALLBACK,
  SAME_PASSWORD_MESSAGE,
  WEAK_PASSWORD_MESSAGE,
  codeSentMessage,
  confirmationSentMessage,
  describeEmailCodeError,
  isRateLimitedError,
  normalizeEmailCode,
  retryAfterSeconds,
  validateEmailCode,
  validatePasswordConfirmation,
} from './emailCode';
import { isEmailNotConfirmedError } from './authForm';

describe('normalizeEmailCode', () => {
  it('keeps only digits, capped at the code length', () => {
    expect(normalizeEmailCode('123 456')).toBe('123456');
    expect(normalizeEmailCode('Code: 123-456')).toBe('123456');
    expect(normalizeEmailCode('1234567890')).toBe('123456');
    expect(normalizeEmailCode('abc')).toBe('');
  });
});

describe('validateEmailCode', () => {
  it('asks for the code, then for all six digits', () => {
    expect(validateEmailCode('')).toBe(`Enter the ${EMAIL_CODE_LENGTH}-digit code from the email.`);
    expect(validateEmailCode('123')).toBe('The code is 6 digits.');
    expect(validateEmailCode('123456')).toBeNull();
  });
});

describe('validatePasswordConfirmation', () => {
  it('requires the second copy and a match', () => {
    expect(validatePasswordConfirmation('secret12', '')).toBe('Type the new password again.');
    expect(validatePasswordConfirmation('secret12', 'secret13')).toBe(
      'The two passwords do not match.'
    );
    expect(validatePasswordConfirmation('secret12', 'secret12')).toBeNull();
  });
});

describe('no-enumeration copy', () => {
  it('the reset message never asserts the account exists', () => {
    const message = codeSentMessage('a@b.co');
    expect(message).toMatch(/^If a@b\.co has a DBF Fitness account/);
    expect(message).not.toMatch(/no account|not found|not registered/i);
  });

  it('the confirmation message covers an address that is already registered', () => {
    expect(confirmationSentMessage('a@b.co')).toMatch(/Already have an account\? Sign in instead\./);
  });
});

describe('describeEmailCodeError', () => {
  it('maps an expired or wrong code (GoTrue otp_expired)', () => {
    expect(
      describeEmailCodeError({ code: 'otp_expired', message: 'Token has expired or is invalid' }, RESET_FALLBACK)
    ).toBe(CODE_INVALID_MESSAGE);
    expect(describeEmailCodeError(new Error('Token has expired or is invalid'), RESET_FALLBACK)).toBe(
      CODE_INVALID_MESSAGE
    );
  });

  it('maps rate limits, naming the wait when GoTrue does', () => {
    expect(
      describeEmailCodeError(
        { status: 429, message: 'For security purposes, you can only request this after 37 seconds.' },
        RESET_FALLBACK
      )
    ).toBe('Too many attempts. Wait 37 seconds and try again.');
    expect(
      describeEmailCodeError({ code: 'over_email_send_rate_limit', message: 'email rate limit exceeded' }, RESET_FALLBACK)
    ).toBe(RATE_LIMITED_MESSAGE);
  });

  it('passes GoTrue\'s own weak-password sentence through (it names the hosted minimum)', () => {
    expect(
      describeEmailCodeError(
        { code: 'weak_password', message: 'Password should be at least 10 characters.' },
        RESET_FALLBACK
      )
    ).toBe('Password should be at least 10 characters.');
    expect(
      describeEmailCodeError(
        { code: 'weak_password', message: 'Password is known to be weak and easy to guess.' },
        RESET_FALLBACK
      )
    ).toBe(WEAK_PASSWORD_MESSAGE);
  });

  it('maps a reused password', () => {
    expect(
      describeEmailCodeError(
        { code: 'same_password', message: 'New password should be different from the old password.' },
        RESET_FALLBACK
      )
    ).toBe(SAME_PASSWORD_MESSAGE);
  });

  it('uses the shared offline copy for a network failure', () => {
    expect(describeEmailCodeError(new TypeError('Network request failed'), RESET_FALLBACK)).toBe(
      "Can't reach the server. Check your connection and try again."
    );
  });

  it('never shows raw server text', () => {
    expect(describeEmailCodeError({ message: 'unexpected_failure: db down' }, RESET_FALLBACK)).toBe(
      RESET_FALLBACK
    );
    expect(describeEmailCodeError(null, RESET_FALLBACK)).toBe(RESET_FALLBACK);
  });
});

describe('rate-limit helpers', () => {
  it('detects a rate limit and parses the wait', () => {
    const error = { message: 'For security purposes, you can only request this after 12 seconds.' };
    expect(isRateLimitedError(error)).toBe(true);
    expect(retryAfterSeconds(error)).toBe(12);
    expect(retryAfterSeconds({ message: 'email rate limit exceeded' })).toBeNull();
    expect(isRateLimitedError(new Error('Token has expired or is invalid'))).toBe(false);
  });
});

describe('isEmailNotConfirmedError', () => {
  it('recognises GoTrue\'s unconfirmed sign-in, by message or code', () => {
    expect(isEmailNotConfirmedError({ message: 'Email not confirmed' })).toBe(true);
    expect(isEmailNotConfirmedError({ code: 'email_not_confirmed', message: '' })).toBe(true);
    expect(isEmailNotConfirmedError({ message: 'Invalid login credentials' })).toBe(false);
    expect(isEmailNotConfirmedError(null)).toBe(false);
  });
});
