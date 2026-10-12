import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';

import { BLOCKED_PEOPLE_QUERY_KEY, fetchMyBlocks } from '../community/api';

const NONE: readonly string[] = [];

/**
 * The ids of everyone the signed-in member has blocked, from the same query as Profile ->
 * "Blocked people" (so a block made anywhere, which invalidates `['community']`, shows up here).
 * Empty while loading, signed out or on error: hiding is best effort on top of the roster's own
 * server-side filter, and never blocks a screen from rendering.
 */
export function useBlockedUserIds(enabled = true): readonly string[] {
  const query = useQuery({ queryKey: BLOCKED_PEOPLE_QUERY_KEY, queryFn: fetchMyBlocks, enabled });
  const data = query.data;
  return useMemo(() => (data ? data.map((person) => person.id) : NONE), [data]);
}

/** `entries` without anyone in `blockedIds` (by `userId`). */
export function withoutBlocked<T extends { userId: string }>(entries: readonly T[], blockedIds: readonly string[]): T[] {
  if (blockedIds.length === 0) return [...entries];
  const blocked = new Set(blockedIds);
  return entries.filter((entry) => !blocked.has(entry.userId));
}
