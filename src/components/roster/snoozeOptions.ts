/**
 * Quick-pick snooze durations for `snoozeMember()`
 * (`supabase/migrations/20260921120000_roster_attention.sql`).
 *
 * The RPC rejects anything past 14 days with `22023 snooze_too_long`
 * (`src/features/roster/errors.ts`). Offering a free date picker means the
 * coach can build an invalid date and only find out from a server error; a
 * fixed set of durations, all inside the cap, makes that error unreachable
 * from this screen instead of just handled.
 */

export type SnoozeOption = { label: string; days: number };

export const MAX_SNOOZE_DAYS = 14;

export const SNOOZE_OPTIONS: readonly SnoozeOption[] = [
  { label: '1 day', days: 1 },
  { label: '3 days', days: 3 },
  { label: '1 week', days: 7 },
  { label: '2 weeks', days: MAX_SNOOZE_DAYS },
];

const DAY_MS = 24 * 60 * 60 * 1000;

/** The `until` timestamp for a quick-pick option, `days` clamped to the RPC's cap. */
export function snoozeUntil(days: number, now: Date = new Date()): Date {
  const clamped = Math.min(Math.max(days, 0), MAX_SNOOZE_DAYS);
  return new Date(now.getTime() + clamped * DAY_MS);
}
