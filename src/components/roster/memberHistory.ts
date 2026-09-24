/**
 * Pure helpers for the member-history list on `app/roster/[memberId].tsx`
 * (`member_history()`, migration 20260921120000_roster_attention.sql).
 */

import type { MemberHistoryEntry } from '../../features/roster/types';

export type MemberHistoryCursor = { completedAt: string | null; completionId: string };

/**
 * The cursor to pass as `after` for the next page, or null when the page was
 * the last one. Mirrors `nextRosterCursor` in `src/features/roster/api.ts`
 * (same keyset-pagination shape, this RPC's own tuple).
 */
export function nextMemberHistoryCursor(
  page: readonly MemberHistoryEntry[],
  limit: number,
): MemberHistoryCursor | null {
  if (page.length < limit || page.length === 0) return null;
  const last = page[page.length - 1];
  return { completedAt: last.completedAt, completionId: last.completionId };
}

export function formatHistoryDate(iso: string | null): string {
  if (!iso) return 'Unknown date';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Unknown date';
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

/** The day/block label a coach recognises, e.g. "Day 3 · Legs". Falls back for a snapshot-less row. */
export function historyDayLabel(entry: Pick<MemberHistoryEntry, 'dayNumber' | 'blockName'>): string {
  if (entry.dayNumber == null && !entry.blockName) return 'Workout';
  if (entry.dayNumber == null) return entry.blockName as string;
  return entry.blockName ? `Day ${entry.dayNumber} · ${entry.blockName}` : `Day ${entry.dayNumber}`;
}

export function historyEffortLabel(effortScore: number | null): string {
  return effortScore == null ? 'Not scored' : `${effortScore}/10`;
}
