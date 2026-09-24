/**
 * Display-only mappings for the coach roster / attention screens
 * (migration 20260921120000_roster_attention.sql).
 *
 * Pure functions only — no React, no theme, no fetching — so they can be
 * asserted directly without rendering. Mirrors the shape of
 * `src/components/admin/reportPresentation.ts` and
 * `src/components/coaching/coachCardState.ts`.
 */

import type { AttentionCounts, RosterMember, RosterPriority, RosterStatus } from '../../features/roster/types';
import type { BadgeTone, IconName } from '../ui';

export type StatusBadgeInfo = { label: string; tone: BadgeTone; icon: IconName };

// Colour is never the only signal (design system §9): every status also carries
// its own icon and word. `active` is the one calm tone; the other three are all
// "this needs you", ordered by how urgently (mirrors `priority` 0/1/2).
const STATUS_BADGE: Record<RosterStatus, StatusBadgeInfo> = {
  no_plan: { label: 'No plan', tone: 'danger', icon: 'file-text' },
  starter: { label: 'Needs tailoring', tone: 'warning', icon: 'edit' },
  inactive: { label: 'Inactive', tone: 'warning', icon: 'clock' },
  active: { label: 'Active', tone: 'success', icon: 'check-circle' },
};

export function rosterStatusBadge(status: RosterStatus): StatusBadgeInfo {
  return STATUS_BADGE[status];
}

/**
 * The subtle per-row priority indicator (design system §9: never colour alone,
 * so it always ships with `priorityLabel`'s word too).
 *
 * This deliberately does NOT re-sort anything — `coach_roster()` already
 * returns rows ordered `(priority, activity_at, member_id)` ascending, i.e.
 * priority 0 (no plan, the worst state) first and 3 (active, or a snoozed
 * member sorting as if active) last. This is purely the dot's colour.
 */
export function priorityTone(priority: RosterPriority): BadgeTone {
  if (priority === 0) return 'danger';
  if (priority === 3) return 'success';
  return 'warning';
}

export function priorityLabel(priority: RosterPriority): string {
  switch (priority) {
    case 0:
      return 'Highest priority';
    case 1:
      return 'High priority';
    case 2:
      return 'Medium priority';
    default:
      return 'Low priority';
  }
}

/** True while `snoozedUntil` is a real timestamp still in the future. */
export function isSnoozed(snoozedUntil: string | null, now: Date = new Date()): boolean {
  if (!snoozedUntil) return false;
  const until = new Date(snoozedUntil);
  return !Number.isNaN(until.getTime()) && until.getTime() > now.getTime();
}

export function formatShortDate(iso: string | null): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function dayCount(days: number): string {
  const n = Math.max(0, Math.round(days));
  return `${n} ${n === 1 ? 'day' : 'days'}`;
}

/** The row's subtitle: what a coach needs to know at a glance about recency. */
export function rosterRecencyText(
  member: Pick<RosterMember, 'hasPlan' | 'lastCompletedAt' | 'daysInactive'>,
): string {
  if (!member.hasPlan) return 'No workout plan yet';
  if (!member.lastCompletedAt) return 'No workouts completed yet';
  const dateLabel = formatShortDate(member.lastCompletedAt);
  if (member.daysInactive <= 0) return dateLabel ? `Last workout ${dateLabel} · today` : 'Last workout today';
  const suffix = `${dayCount(member.daysInactive)} ago`;
  return dateLabel ? `Last workout ${dateLabel} · ${suffix}` : `Last workout ${suffix}`;
}

/** One accessible sentence for the whole row, read instead of piecing together the badges. */
export function rosterRowAccessibilityLabel(member: RosterMember): string {
  const name = member.fullName ?? 'Unnamed member';
  const status = rosterStatusBadge(member.status).label;
  const parts = [name, status, rosterRecencyText(member)];
  if (isSnoozed(member.snoozedUntil)) {
    const until = formatShortDate(member.snoozedUntil);
    parts.push(until ? `Snoozed until ${until}` : 'Snoozed');
  }
  return parts.join('. ');
}

export type AttentionChip = { key: string; label: string; tone: BadgeTone; icon: IconName };

function countLabel(count: number, singular: string, plural: string): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

function severityChip(
  key: string,
  count: number,
  icon: IconName,
  label: string,
): AttentionChip {
  // All-clear reads calm, not alarming — the same "active is the calm tone"
  // idea the status badges use, applied to the summary row.
  return count === 0
    ? { key, label, tone: 'success', icon: 'check-circle' }
    : { key, label, tone: 'warning', icon };
}

/**
 * The header's attention chips, in the same worst-first order as the roster
 * itself. `pendingReports` is admin-only (always 0 for a coach per the RPC's
 * contract), so it is left out entirely rather than shown as a permanent zero.
 */
export function attentionChips(counts: AttentionCounts, isAdmin: boolean): AttentionChip[] {
  const chips: AttentionChip[] = [
    severityChip('no_plan', counts.noPlan, 'file-text', countLabel(counts.noPlan, 'needs a plan', 'need a plan')),
    severityChip(
      'starter_needs_tailoring',
      counts.starterNeedsTailoring,
      'edit',
      countLabel(counts.starterNeedsTailoring, 'needs tailoring', 'need tailoring'),
    ),
    severityChip('inactive', counts.inactiveMembers, 'clock', countLabel(counts.inactiveMembers, 'inactive', 'inactive')),
    severityChip('unscored', counts.unscoredSessions, 'flame', countLabel(counts.unscoredSessions, 'unscored', 'unscored')),
    severityChip(
      'access_expiring',
      counts.accessExpiring,
      'alert-triangle',
      countLabel(counts.accessExpiring, 'losing access soon', 'losing access soon'),
    ),
  ];
  if (isAdmin) {
    chips.push(
      severityChip(
        'pending_reports',
        counts.pendingReports,
        'shield',
        countLabel(counts.pendingReports, 'pending report', 'pending reports'),
      ),
    );
  }
  return chips;
}
