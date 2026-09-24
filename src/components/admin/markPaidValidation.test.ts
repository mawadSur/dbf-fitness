import { validateMarkPaidForm, type MarkPaidFormValues } from './markPaidValidation';

const NOW = new Date('2026-09-24T12:00:00.000Z');

const base: MarkPaidFormValues = {
  amount: '',
  currency: '',
  periodEnd: '2026-10-21',
  note: '',
  allowBackwards: false,
};

describe('validateMarkPaidForm — period end', () => {
  it('accepts a well-formed future date and returns the end of that LOCAL day as ISO', () => {
    const result = validateMarkPaidForm(base, { currentPeriodEnd: null }, NOW);
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok');
    const end = new Date(result.value.periodEnd);
    expect(end.getFullYear()).toBe(2026);
    expect(end.getMonth()).toBe(9); // October, 0-indexed
    expect(end.getDate()).toBe(21);
    expect(end.getHours()).toBe(23);
    expect(end.getMinutes()).toBe(59);
  });

  it('rejects an empty or malformed date with plain-word guidance', () => {
    expect(validateMarkPaidForm({ ...base, periodEnd: '' }, { currentPeriodEnd: null }, NOW)).toEqual({
      ok: false,
      errors: { periodEnd: 'Use year-month-day, like 2026-10-21.' },
    });
    expect(validateMarkPaidForm({ ...base, periodEnd: '10/21/2026' }, { currentPeriodEnd: null }, NOW).ok).toBe(
      false,
    );
    // Not a real calendar day.
    expect(validateMarkPaidForm({ ...base, periodEnd: '2026-02-30' }, { currentPeriodEnd: null }, NOW).ok).toBe(
      false,
    );
  });

  it('rejects a date on or before 2020-01-01, mirroring the SQL bound exactly', () => {
    const result = validateMarkPaidForm({ ...base, periodEnd: '2019-06-01' }, { currentPeriodEnd: null }, NOW);
    expect(result).toEqual({
      ok: false,
      errors: { periodEnd: 'Pick a date between today and about a year from now.' },
    });
  });

  it('accepts a date comfortably within 400 days, rejects one well beyond it', () => {
    // Built from `NOW` in LOCAL time (not hardcoded calendar strings) so the
    // test does not depend on which timezone it runs in.
    const fmt = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const within = fmt(new Date(NOW.getTime() + 300 * 86_400_000));
    const beyond = fmt(new Date(NOW.getTime() + 450 * 86_400_000));

    expect(validateMarkPaidForm({ ...base, periodEnd: within }, { currentPeriodEnd: null }, NOW).ok).toBe(true);
    expect(validateMarkPaidForm({ ...base, periodEnd: beyond }, { currentPeriodEnd: null }, NOW).ok).toBe(false);
  });

  it('rejects a date earlier than the current period end unless allowBackwards is set', () => {
    const context = { currentPeriodEnd: '2026-11-01T00:00:00.000Z' };
    const blocked = validateMarkPaidForm({ ...base, periodEnd: '2026-10-21' }, context, NOW);
    expect(blocked).toEqual({
      ok: false,
      errors: {
        periodEnd:
          'That date is earlier than the current period end. Tick "allow an earlier date" if you meant to correct it.',
      },
    });

    const allowed = validateMarkPaidForm(
      { ...base, periodEnd: '2026-10-21', allowBackwards: true },
      context,
      NOW,
    );
    expect(allowed.ok).toBe(true);
  });

  it('a date after the current period end is fine even without allowBackwards', () => {
    const context = { currentPeriodEnd: '2026-09-01T00:00:00.000Z' };
    expect(validateMarkPaidForm(base, context, NOW).ok).toBe(true);
  });
});

describe('validateMarkPaidForm — amount', () => {
  it('is optional: blank means no amount recorded', () => {
    const result = validateMarkPaidForm(base, { currentPeriodEnd: null }, NOW);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.amountCents).toBeNull();
  });

  it('converts dollars to integer cents', () => {
    const result = validateMarkPaidForm({ ...base, amount: '49.90' }, { currentPeriodEnd: null }, NOW);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.amountCents).toBe(4990);
  });

  it('rejects non-numeric, negative and out-of-bounds amounts', () => {
    for (const amount of ['abc', '-5', '1000001']) {
      const result = validateMarkPaidForm({ ...base, amount }, { currentPeriodEnd: null }, NOW);
      expect(result).toEqual({ ok: false, errors: { amount: 'Enter a valid amount.' } });
    }
  });

  it('accepts the exact SQL bounds: 0 and 100_000_000 cents', () => {
    expect(validateMarkPaidForm({ ...base, amount: '0' }, { currentPeriodEnd: null }, NOW).ok).toBe(true);
    expect(validateMarkPaidForm({ ...base, amount: '1000000' }, { currentPeriodEnd: null }, NOW).ok).toBe(true);
  });
});

describe('validateMarkPaidForm — currency', () => {
  it('is optional: blank means no currency recorded', () => {
    const result = validateMarkPaidForm(base, { currentPeriodEnd: null }, NOW);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.currency).toBeNull();
  });

  it('uppercases and accepts a three-letter code', () => {
    const result = validateMarkPaidForm({ ...base, currency: 'usd' }, { currentPeriodEnd: null }, NOW);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.currency).toBe('USD');
  });

  it('rejects anything that is not exactly three letters', () => {
    for (const currency of ['US', 'USDD', 'U5D', '123']) {
      const result = validateMarkPaidForm({ ...base, currency }, { currentPeriodEnd: null }, NOW);
      expect(result).toEqual({ ok: false, errors: { currency: 'Use a three-letter currency code, like USD.' } });
    }
  });
});

describe('validateMarkPaidForm — note and combined shape', () => {
  it('trims the note and reports null rather than an empty string', () => {
    const withNote = validateMarkPaidForm({ ...base, note: '  cash  ' }, { currentPeriodEnd: null }, NOW);
    expect(withNote.ok).toBe(true);
    if (withNote.ok) expect(withNote.value.note).toBe('cash');

    const blank = validateMarkPaidForm({ ...base, note: '   ' }, { currentPeriodEnd: null }, NOW);
    expect(blank.ok).toBe(true);
    if (blank.ok) expect(blank.value.note).toBeNull();
  });

  it('reports every invalid field at once, not just the first', () => {
    const result = validateMarkPaidForm(
      { periodEnd: 'nope', amount: 'nope', currency: 'nope', note: '', allowBackwards: false },
      { currentPeriodEnd: null },
      NOW,
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(Object.keys(result.errors).sort()).toEqual(['amount', 'currency', 'periodEnd']);
  });
});
