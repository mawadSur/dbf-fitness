import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useCallback, useState, type ReactElement } from 'react';
import { FlatList, RefreshControl } from 'react-native';

import { ErrorBlock } from '../src/components/progress/ErrorBlock';
import { AttentionSummary } from '../src/components/roster/AttentionSummary';
import { RosterAccessGate } from '../src/components/roster/RosterAccessGate';
import { RosterRow } from '../src/components/roster/RosterRow';
import { EmptyState, ListSkeleton, ScreenHeader, ScreenShell } from '../src/components/ui';
import { useRole } from '../src/features/auth/RoleProvider';
import { fetchAttentionCounts, fetchRoster, nextRosterCursor } from '../src/features/roster/api';
import { ROSTER_FALLBACK, rosterErrorMessage } from '../src/features/roster/errors';
import type { RosterCursor, RosterMember } from '../src/features/roster/types';
import { useOptionalTheme } from '../src/theme/ThemeProvider';

/** Phone-sized keyset page -- same size the admin lists use. */
const PAGE_SIZE = 30;

/** Exported so `app/roster/[memberId].tsx` invalidates the same caches after a snooze. */
export const ROSTER_LIST_KEY = ['roster', 'list'] as const;
export const ROSTER_ATTENTION_KEY = ['roster', 'attention'] as const;

export default function RosterScreen() {
  const router = useRouter();
  const roleState = useRole();

  const goBack = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace('/');
  }, [router]);

  // The name rides along as a query param purely for the detail header's first
  // paint -- `app/roster/[memberId].tsx` never depends on it (it falls back to
  // a generic title), so a bookmarked or shared link still works with none.
  const openMember = useCallback(
    (member: RosterMember) => {
      const suffix = member.fullName ? `?fullName=${encodeURIComponent(member.fullName)}` : '';
      router.push(`/roster/${member.memberId}${suffix}`);
    },
    [router],
  );

  const header = <ScreenHeader eyebrow="Coaching" title="Roster" onBack={goBack} />;

  return (
    <RosterAccessGate
      testID="roster"
      header={header}
      roleState={roleState}
      onLeave={() => router.replace('/workout')}
    >
      <RosterList header={header} isAdmin={roleState.isAdmin} onOpenMember={openMember} />
    </RosterAccessGate>
  );
}

function RosterList({
  header,
  isAdmin,
  onOpenMember,
}: {
  header: ReactElement;
  isAdmin: boolean;
  onOpenMember: (member: RosterMember) => void;
}) {
  const { tokens } = useOptionalTheme();
  const [isRefreshing, setIsRefreshing] = useState(false);

  const countsQuery = useQuery({
    queryKey: ROSTER_ATTENTION_KEY,
    queryFn: () => fetchAttentionCounts(),
  });

  const rosterQuery = useInfiniteQuery({
    queryKey: ROSTER_LIST_KEY,
    queryFn: ({ pageParam }: { pageParam: RosterCursor | null }) =>
      fetchRoster({ after: pageParam, limit: PAGE_SIZE }),
    initialPageParam: null as RosterCursor | null,
    getNextPageParam: (lastPage: RosterMember[]) => nextRosterCursor(lastPage, PAGE_SIZE),
  });

  const rows = rosterQuery.data?.pages.flat() ?? [];

  const handleRefresh = useCallback(async () => {
    setIsRefreshing(true);
    try {
      await Promise.all([rosterQuery.refetch(), countsQuery.refetch()]);
    } finally {
      setIsRefreshing(false);
    }
  }, [rosterQuery, countsQuery]);

  const handleEndReached = useCallback(() => {
    if (rosterQuery.hasNextPage && !rosterQuery.isFetchingNextPage) void rosterQuery.fetchNextPage();
  }, [rosterQuery]);

  const renderItem = useCallback(
    ({ item }: { item: RosterMember }) => <RosterRow member={item} onPress={onOpenMember} />,
    [onOpenMember],
  );

  return (
    <ScreenShell testID="roster" scroll={false} header={header}>
      <FlatList
        testID="roster-list"
        data={rosterQuery.isLoading || rosterQuery.isError ? [] : rows}
        keyExtractor={(row) => row.memberId}
        renderItem={renderItem}
        contentContainerStyle={{ gap: tokens.space.md, paddingBottom: tokens.space.xl }}
        refreshControl={<RefreshControl refreshing={isRefreshing} onRefresh={() => void handleRefresh()} />}
        onEndReachedThreshold={0.4}
        onEndReached={handleEndReached}
        ListHeaderComponent={
          <AttentionSummary
            counts={countsQuery.data}
            isLoading={countsQuery.isLoading}
            isAdmin={isAdmin}
            error={countsQuery.isError ? countsQuery.error : null}
            onRetry={() => countsQuery.refetch()}
          />
        }
        ListFooterComponent={
          rosterQuery.isFetchingNextPage ? (
            <ListSkeleton rows={1} label="Loading more of your roster" />
          ) : null
        }
        ListEmptyComponent={
          rosterQuery.isError ? (
            <ErrorBlock
              message={rosterErrorMessage(rosterQuery.error, ROSTER_FALLBACK)}
              onRetry={() => rosterQuery.refetch()}
            />
          ) : rosterQuery.isLoading ? (
            <ListSkeleton label="Loading your roster" />
          ) : (
            <EmptyState
              icon="community"
              title="No members yet"
              message="Members show up here once they have a coach."
            />
          )
        }
      />
    </ScreenShell>
  );
}
