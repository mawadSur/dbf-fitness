import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState, type ReactElement } from 'react';
import { FlatList, RefreshControl, View } from 'react-native';

import { ROSTER_ATTENTION_KEY, ROSTER_LIST_KEY } from '../roster';
import { ErrorBlock } from '../../src/components/progress/ErrorBlock';
import { MemberHistoryRow } from '../../src/components/roster/MemberHistoryRow';
import { nextMemberHistoryCursor, type MemberHistoryCursor } from '../../src/components/roster/memberHistory';
import { RosterAccessGate } from '../../src/components/roster/RosterAccessGate';
import { SnoozePicker } from '../../src/components/roster/SnoozePicker';
import { snoozeUntil } from '../../src/components/roster/snoozeOptions';
import { formatShortDate } from '../../src/components/roster/statusPresentation';
import {
  Banner,
  EmptyState,
  ListSkeleton,
  ScreenHeader,
  ScreenShell,
  SectionHeader,
} from '../../src/components/ui';
import { useRole } from '../../src/features/auth/RoleProvider';
import { fetchMemberHistory, snoozeMember } from '../../src/features/roster/api';
import { MEMBER_HISTORY_FALLBACK, SNOOZE_FALLBACK, rosterErrorMessage } from '../../src/features/roster/errors';
import type { MemberHistoryEntry } from '../../src/features/roster/types';
import { useOptionalTheme } from '../../src/theme/ThemeProvider';

/** Same phone-sized keyset page as the roster list itself. */
const PAGE_SIZE = 30;

const memberHistoryKey = (memberId: string) => ['roster', 'history', memberId] as const;

export default function RosterMemberScreen() {
  const router = useRouter();
  const roleState = useRole();
  // `fullName` is a display-only hint carried from the roster row's `router.push`
  // (see `app/roster.tsx`) -- this screen is also reachable on its own (a
  // bookmark, a deep link), so it never depends on it being present.
  const { memberId, fullName } = useLocalSearchParams<{ memberId: string; fullName?: string }>();

  const goBack = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace('/roster');
  }, [router]);

  const header = <ScreenHeader eyebrow="Roster" title={fullName || 'Member'} onBack={goBack} />;

  return (
    <RosterAccessGate
      testID="roster-member"
      header={header}
      roleState={roleState}
      onLeave={() => router.replace('/workout')}
    >
      <MemberDetail memberId={memberId} header={header} />
    </RosterAccessGate>
  );
}

function MemberDetail({ memberId, header }: { memberId: string; header: ReactElement }) {
  const { tokens } = useOptionalTheme();
  const queryClient = useQueryClient();
  const [isRefreshing, setIsRefreshing] = useState(false);

  const historyQuery = useInfiniteQuery({
    queryKey: memberHistoryKey(memberId),
    queryFn: ({ pageParam }: { pageParam: MemberHistoryCursor | null }) =>
      fetchMemberHistory(memberId, { after: pageParam, limit: PAGE_SIZE }),
    initialPageParam: null as MemberHistoryCursor | null,
    getNextPageParam: (lastPage: MemberHistoryEntry[]) => nextMemberHistoryCursor(lastPage, PAGE_SIZE),
  });

  const rows = historyQuery.data?.pages.flat() ?? [];

  const handleRefresh = useCallback(async () => {
    setIsRefreshing(true);
    try {
      await historyQuery.refetch();
    } finally {
      setIsRefreshing(false);
    }
  }, [historyQuery]);

  const handleEndReached = useCallback(() => {
    if (historyQuery.hasNextPage && !historyQuery.isFetchingNextPage) void historyQuery.fetchNextPage();
  }, [historyQuery]);

  // Snoozing changes which bucket a member sorts into on the roster (and can
  // clear an `inactive` attention count), so both queries this member's row
  // feeds are invalidated -- never just refetched locally, since a coach may
  // navigate back to a roster page that was never re-fetched otherwise.
  const snoozeMutation = useMutation({
    mutationFn: (days: number) => snoozeMember(memberId, snoozeUntil(days)),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ROSTER_LIST_KEY });
      void queryClient.invalidateQueries({ queryKey: ROSTER_ATTENTION_KEY });
    },
  });

  const renderItem = useCallback(
    ({ item }: { item: MemberHistoryEntry }) => <MemberHistoryRow entry={item} />,
    [],
  );

  const snoozedUntilLabel =
    snoozeMutation.isSuccess && snoozeMutation.data ? formatShortDate(snoozeMutation.data) : null;

  return (
    <ScreenShell testID="roster-member" scroll={false} header={header}>
      <FlatList
        testID="roster-member-history"
        data={historyQuery.isLoading || historyQuery.isError ? [] : rows}
        keyExtractor={(row) => row.completionId}
        renderItem={renderItem}
        contentContainerStyle={{ gap: tokens.space.md, paddingBottom: tokens.space.xl }}
        refreshControl={<RefreshControl refreshing={isRefreshing} onRefresh={() => void handleRefresh()} />}
        onEndReachedThreshold={0.4}
        onEndReached={handleEndReached}
        ListHeaderComponent={
          <View style={{ gap: tokens.space.md, paddingBottom: tokens.space.md }}>
            <SectionHeader title="Snooze" subtitle="Pause this member on your attention list" />
            <SnoozePicker
              disabled={snoozeMutation.isPending}
              onSelect={(days) => snoozeMutation.mutate(days)}
            />
            {snoozeMutation.isError ? (
              <Banner
                testID="roster-snooze-error"
                tone="danger"
                title={rosterErrorMessage(snoozeMutation.error, SNOOZE_FALLBACK)}
              />
            ) : snoozedUntilLabel ? (
              <Banner
                testID="roster-snooze-success"
                tone="success"
                title={`Snoozed until ${snoozedUntilLabel}.`}
              />
            ) : null}
            <SectionHeader title="History" />
          </View>
        }
        ListFooterComponent={
          historyQuery.isFetchingNextPage ? (
            <ListSkeleton rows={1} label="Loading more history" />
          ) : null
        }
        ListEmptyComponent={
          historyQuery.isError ? (
            <ErrorBlock
              message={rosterErrorMessage(historyQuery.error, MEMBER_HISTORY_FALLBACK)}
              onRetry={() => historyQuery.refetch()}
            />
          ) : historyQuery.isLoading ? (
            <ListSkeleton label="Loading history" />
          ) : (
            <EmptyState
              icon="clock"
              title="No sessions yet"
              message="Completed workouts will show up here."
            />
          )
        }
      />
    </ScreenShell>
  );
}
