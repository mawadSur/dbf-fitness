// Client-side mirror of the constraints public.admin_mark_paid() enforces in
// supabase/migrations/20260921130000_admin_payments.sql (pinned by
// supabase/tests/database/30_admin_payments.test.sql), so a bad value is caught
// before the round trip. Deliberately NEVER stricter or looser than the SQL:
//   * currency: null, or exactly three uppercase letters
//   * amount_cents: null, or an integer in [0, 100_000_000]
//   * period end: > 2020-01-01T00:00:00Z and <= now + 400 days
//   * period_backwards: an earlier date than the subscription's current period
//     end is refused unless allowBackwards is set (this one is a courtesy
//     pre-check — the server is still the source of truth, since another admin
//     could change the row between this screen loading and the submit).
// The copy matches ../../features/admin/errors.ts (adminErrorMessage) so a
// caught-early error and a server-rejected one read identically.

export type MarkPaidFormValues = {
  /** Dollars (or whatever the major unit of `currency` is), as typed. */
  amount: string;
  currency: string;
  /** `YYYY-MM-DD`. */
  periodEnd: string;
  note: string;
  allowBackwards: boolean;
};

export type MarkPaidFormErrors = {
  amount?: string;
  currency?: string;
  periodEnd?: string;
};

export type MarkPaidSubmission = {
  /** Absolute ISO timestamp: end of the chosen local day. */
  periodEnd: string;
  amountCents: number | null;
  currency: string | null;
  note: string | null;
  allowBackwards: boolean;
};

export type MarkPaidValidation =
  | { ok: true; value: MarkPaidSubmission }
  | { ok: false; errors: MarkPaidFormErrors };

const MIN_PERIOD_END_MS = Date.UTC(2020, 0, 1, 0, 0, 0);
const MAX_PERIOD_DAYS_AHEAD = 400;
const MS_PER_DAY = 86_400_000;
const MAX_AMOUNT_CENTS = 100_000_000;

/** Strict `YYYY-MM-DD` that must be a real calendar day. */
function parseDateInput(input: string): { y: number; m: number; d: number } | null {
  const match = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(input.trim());
  if (!match) return null;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  const probe = new Date(y, m - 1, d);
  if (probe.getFullYear() !== y || probe.getMonth() !== m - 1 || probe.getDate() !== d) return null;
  return { y, m, d };
}

/**
 * End of that LOCAL calendar day (23:59:59.999), so a member marked "paid
 * through" the date the admin typed keeps access for the whole of that day,
 * rather than losing it at midnight local.
 */
function endOfLocalDay(date: { y: number; m: number; d: number }): Date {
  return new Date(date.y, date.m - 1, date.d, 23, 59, 59, 999);
}

export function validateMarkPaidForm(
  values: MarkPaidFormValues,
  context: { currentPeriodEnd: string | null },
  now: Date = new Date(),
): MarkPaidValidation {
  const errors: MarkPaidFormErrors = {};
  let periodEndIso: string | null = null;

  const parsedDate = parseDateInput(values.periodEnd);
  if (!parsedDate) {
    errors.periodEnd = 'Use year-month-day, like 2026-10-21.';
  } else {
    const end = endOfLocalDay(parsedDate);
    const maxMs = now.getTime() + MAX_PERIOD_DAYS_AHEAD * MS_PER_DAY;
    if (end.getTime() <= MIN_PERIOD_END_MS || end.getTime() > maxMs) {
      errors.periodEnd = 'Pick a date between today and about a year from now.';
    } else if (context.currentPeriodEnd) {
      const previousMs = new Date(context.currentPeriodEnd).getTime();
      if (Number.isFinite(previousMs) && end.getTime() < previousMs && !values.allowBackwards) {
        errors.periodEnd =
          'That date is earlier than the current period end. Tick "allow an earlier date" if you meant to correct it.';
      }
    }
    if (!errors.periodEnd) periodEndIso = end.toISOString();
  }

  const amountText = values.amount.trim();
  let amountCents: number | null = null;
  if (amountText) {
    const dollars = Number(amountText);
    const cents = Math.round(dollars * 100);
    if (!Number.isFinite(dollars) || cents < 0 || cents > MAX_AMOUNT_CENTS) {
      errors.amount = 'Enter a valid amount.';
    } else {
      amountCents = cents;
    }
  }

  const currencyText = values.currency.trim().toUpperCase();
  let currency: string | null = null;
  if (currencyText) {
    if (!/^[A-Z]{3}$/.test(currencyText)) errors.currency = 'Use a three-letter currency code, like USD.';
    else currency = currencyText;
  }

  if (Object.keys(errors).length > 0 || periodEndIso === null) {
    return { ok: false, errors };
  }

  const note = values.note.trim();
  return {
    ok: true,
    value: { periodEnd: periodEndIso, amountCents, currency, note: note || null, allowBackwards: values.allowBackwards },
  };
}
