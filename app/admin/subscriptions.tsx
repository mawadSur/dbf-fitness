import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useCallback, useReducer, useState, type ReactElement } from 'react';
import { FlatList, RefreshControl, View } from 'react-native';

import { cancelFlowReducer, initialCancelFlow } from '../../src/components/admin/cancelFlow';
import { MarkPaidForm } from '../../src/components/admin/MarkPaidForm';
import type { MarkPaidSubmission } from '../../src/components/admin/markPaidValidation';
import { SubscriptionRow } from '../../src/components/admin/SubscriptionRow';
import { friendlyErrorMessage } from '../../src/components/friendlyError';
import { ErrorBlock } from '../../src/components/progress/ErrorBlock';
import {
  Banner,
  Button,
  Chip,
  EmptyState,
  FixedFooter,
  Heading,
  ListSkeleton,
  ScreenHeader,
  ScreenShell,
  Text,
} from '../../src/components/ui';
import { useRole } from '../../src/features/auth/RoleProvider';
import { cancelSubscription, listSubscriptions, markPaid } from '../../src/features/admin/api';
import { adminErrorMessage } from '../../src/features/admin/errors';
import { useMfaStepUp, withoutStepUpRetry } from '../../src/features/admin/useMfaStepUp';
import type { AdminSubscriptionRow } from '../../src/features/admin/types';
import type { SubscriptionState } from '../../src/features/subscriptions/state';
import { useOptionalTheme } from '../../src/theme/ThemeProvider';

/** Clamped server-side to [1, 200]; a phone-sized page that still lists most gyms in one screen. */
const PAGE_SIZE = 30;

const FILTERS: { value: SubscriptionState | null; label: string }[] = [
  { value: null, label: 'All' },
  { value: 'active', label: 'Active' },
  { value: 'grace', label: 'Grace' },
  { value: 'expired', label: 'Expired' },
  { value: 'none', label: 'Not subscribed' },
  { value: 'staff', label: 'Staff' },
];

const ADMIN_SUBSCRIPTIONS_KEY = ['admin', 'subscriptions'] as const;

/** `null` once the last page came back short (or empty) -- there is nothing further to walk. */
function nextSubscriptionCursor(page: readonly AdminSubscriptionRow[]): string | null {
  if (page.length < PAGE_SIZE || page.length === 0) return null;
  return page[page.length - 1].memberId;
}

export default function AdminSubscriptionsScreen() {
  const router = useRouter();
  const { tokens } = useOptionalTheme();
  const roleState = useRole();

  const goBack = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace('/');
  }, [router]);

  const header = <ScreenHeader eyebrow="Admin" title="Subscriptions" onBack={goBack} />;

  if (roleState.isLoading || roleState.isError || roleState.role !== 'admin') {
    return (
      <ScreenShell testID="admin-subscriptions" header={header} contentStyle={{ gap: tokens.space.lg }}>
        {roleState.isError ? (
          <ErrorBlock
            message={friendlyErrorMessage(roleState.error, 'Could not check your access.')}
            onRetry={() => roleState.refresh()}
          />
        ) : roleState.isLoading ? (
          <ListSkeleton label="Checking access" rows={2} />
        ) : (
          // No second "Go back" here: the header already owns that action (see
          // effort-review.tsx's identical gate), and two controls with the same
          // name is one ambiguous target for a screen reader.
          <EmptyState
            icon="lock"
            title="Admins only"
            message="This screen is only available to admins."
          />
        )}
      </ScreenShell>
    );
  }

  return <SubscriptionsList header={header} />;
}

function SubscriptionsList({ header }: { header: ReactElement }) {
  const queryClient = useQueryClient();
  const { tokens } = useOptionalTheme();

  const [stateFilter, setStateFilter] = useState<SubscriptionState | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [markPaidTarget, setMarkPaidTarget] = useState<AdminSubscriptionRow | null>(null);
  const [cancelFlow, dispatchCancel] = useReducer(cancelFlowReducer, initialCancelFlow);
  // An admin with a verified authenticator gets `mfa_required` from every admin RPC until the
  // session is aal2: each call goes through mfa.run, which prompts for a code and retries once.
  const mfa = useMfaStepUp();

  // A new filter is a fresh keyset walk: it gets its OWN query key, so switching
  // filters can never show a page that belonged to the previous one.
  const listQuery = useInfiniteQuery({
    queryKey: [...ADMIN_SUBSCRIPTIONS_KEY, stateFilter],
    queryFn: ({ pageParam }: { pageParam: string | null }) =>
      mfa.run(() => listSubscriptions({ state: stateFilter, afterMemberId: pageParam, limit: PAGE_SIZE })),
    initialPageParam: null as string | null,
    getNextPageParam: (lastPage: AdminSubscriptionRow[]) => nextSubscriptionCursor(lastPage),
    // A cancelled code prompt is final: retrying would only reopen it.
    retry: withoutStepUpRetry(queryClient.getDefaultOptions().queries?.retry),
  });

  const rows = listQuery.data?.pages.flat() ?? [];

  const handleRefresh = async () => {
    setIsRefreshing(true);
    try {
      await listQuery.refetch();
    } finally {
      setIsRefreshing(false);
    }
  };

  const handleEndReached = () => {
    if (listQuery.hasNextPage && !listQuery.isFetchingNextPage) void listQuery.fetchNextPage();
  };

  // Refetches every page already loaded (not just the first), so an admin who has
  // paged down keeps their place instead of being dropped back to page one.
  const refreshAfterChange = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ADMIN_SUBSCRIPTIONS_KEY });
  }, [queryClient]);

  // --- mark paid -----------------------------------------------------------

  const markPaidMutation = useMutation({
    mutationFn: (input: Parameters<typeof markPaid>[0]) => mfa.run(() => markPaid(input)),
    onSuccess: refreshAfterChange,
  });

  const openMarkPaid = useCallback(
    (row: AdminSubscriptionRow) => {
      markPaidMutation.reset();
      dispatchCancel({ type: 'cancel' });
      setMarkPaidTarget(row);
    },
    [markPaidMutation],
  );

  const submitMarkPaid = useCallback(
    (value: MarkPaidSubmission) => {
      if (!markPaidTarget) return;
      markPaidMutation.mutate({
        memberId: markPaidTarget.memberId,
        periodEnd: value.periodEnd,
        note: value.note,
        amountCents: value.amountCents,
        currency: value.currency,
        expectedPreviousEnd: markPaidTarget.currentPeriodEnd,
        allowBackwards: value.allowBackwards,
      });
    },
    [markPaidTarget, markPaidMutation],
  );

  const markPaidForTarget =
    markPaidMutation.isSuccess && markPaidMutation.variables?.memberId === markPaidTarget?.memberId
      ? markPaidMutation.data
      : null;
  const markPaidErrorForTarget =
    markPaidMutation.isError && markPaidMutation.variables?.memberId === markPaidTarget?.memberId
      ? adminErrorMessage(markPaidMutation.error, 'Could not record that payment.')
      : null;

  // --- cancel ---------------------------------------------------------------

  const cancelMutation = useMutation({
    mutationFn: (memberId: string) => mfa.run(() => cancelSubscription(memberId)),
  });

  const openCancel = useCallback((row: AdminSubscriptionRow) => {
    setMarkPaidTarget(null);
    dispatchCancel({ type: 'select', memberId: row.memberId, memberName: row.fullName ?? 'this member' });
  }, []);

  const submitCancel = async () => {
    if (cancelFlow.status !== 'confirming' && cancelFlow.status !== 'error') return;
    const memberId = cancelFlow.memberId;
    dispatchCancel({ type: 'submit' });
    try {
      await cancelMutation.mutateAsync(memberId);
      dispatchCancel({ type: 'succeed' });
      refreshAfterChange();
    } catch (error) {
      dispatchCancel({ type: 'fail', message: adminErrorMessage(error, 'Could not cancel that subscription.') });
    }
  };

  // Blocks opening a SECOND action while one is mid-flight: `useMutation` tracks only the most
  // recent call, so switching targets mid-request would silently orphan the first one's result.
  const actionsBusy = cancelFlow.status === 'saving' || markPaidMutation.isPending;

  const renderItem = useCallback(
    ({ item }: { item: AdminSubscriptionRow }) => (
      <View style={{ gap: tokens.space.sm }}>
        <SubscriptionRow row={item} disabled={actionsBusy} onMarkPaid={openMarkPaid} onCancel={openCancel} />
        {markPaidTarget?.memberId === item.memberId ? (
          <MarkPaidForm
            testID={`mark-paid-form-${item.memberId}`}
            memberName={markPaidTarget.fullName ?? 'this member'}
            currentPeriodEnd={markPaidTarget.currentPeriodEnd}
            saving={markPaidMutation.isPending}
            errorMessage={markPaidErrorForTarget}
            result={markPaidForTarget}
            onSubmit={submitMarkPaid}
            onClose={() => setMarkPaidTarget(null)}
          />
        ) : null}
      </View>
    ),
    [
      tokens.space.sm,
      actionsBusy,
      markPaidTarget,
      markPaidMutation.isPending,
      markPaidErrorForTarget,
      markPaidForTarget,
      openMarkPaid,
      openCancel,
      submitMarkPaid,
    ],
  );

  const cancelFooter =
    cancelFlow.status === 'done' ? (
      <FixedFooter testID="admin-sub-cancel-done">
        <View style={{ gap: tokens.space.md }}>
          <Banner
            tone="success"
            title={`${cancelFlow.memberName}'s subscription was canceled.`}
            message="Access continues until the current period ends; no grace period follows."
          />
          <Button
            testID="admin-sub-cancel-done-button"
            label="Done"
            onPress={() => dispatchCancel({ type: 'cancel' })}
            fullWidth
          />
        </View>
      </FixedFooter>
    ) : cancelFlow.status !== 'idle' ? (
      <FixedFooter testID="admin-sub-cancel-confirm">
        <View accessibilityViewIsModal style={{ gap: tokens.space.md }}>
          <Heading level={3}>{`Cancel ${cancelFlow.memberName}'s subscription?`}</Heading>
          <Text role="bodySm" tone="secondary">
            Access continues until the current period ends; after that no grace period is given.
          </Text>
          {cancelFlow.status === 'error' ? <Banner tone="danger" title={cancelFlow.message} /> : null}
          <Button
            testID="admin-sub-cancel-submit"
            label={cancelFlow.status === 'error' ? 'Retry' : 'Yes, cancel'}
            variant="danger"
            onPress={submitCancel}
            disabled={cancelFlow.status === 'saving'}
            loading={cancelFlow.status === 'saving'}
            fullWidth
          />
          <Button
            testID="admin-sub-cancel-keep"
            label="Keep subscription"
            variant="ghost"
            onPress={() => dispatchCancel({ type: 'cancel' })}
            disabled={cancelFlow.status === 'saving'}
            fullWidth
          />
        </View>
      </FixedFooter>
    ) : null;

  return (
    <ScreenShell testID="admin-subscriptions" scroll={false} header={header} footer={cancelFooter}>
      <FlatList
        testID="admin-subscriptions-list"
        data={listQuery.isLoading || listQuery.isError ? [] : rows}
        keyExtractor={(row) => row.memberId}
        renderItem={renderItem}
        contentContainerStyle={{ gap: tokens.space.md, paddingBottom: tokens.space.xl }}
        refreshControl={<RefreshControl refreshing={isRefreshing} onRefresh={() => void handleRefresh()} />}
        onEndReachedThreshold={0.4}
        onEndReached={handleEndReached}
        ListHeaderComponent={
          <View
            testID="admin-subscriptions-filters"
            accessibilityRole="radiogroup"
            accessibilityLabel="Filter by subscription state"
            style={{ flexDirection: 'row', flexWrap: 'wrap', gap: tokens.space.sm, paddingBottom: tokens.space.md }}
          >
            {FILTERS.map((filter) => (
              <Chip
                key={filter.label}
                testID={`admin-subscriptions-filter-${filter.value ?? 'all'}`}
                label={filter.label}
                selected={stateFilter === filter.value}
                selectionRole="radio"
                onPress={() => setStateFilter(filter.value)}
              />
            ))}
          </View>
        }
        ListFooterComponent={
          listQuery.isFetchingNextPage ? (
            <ListSkeleton rows={1} label="Loading more subscriptions" />
          ) : null
        }
        ListEmptyComponent={
          listQuery.isError ? (
            <ErrorBlock
              message={adminErrorMessage(listQuery.error, 'Could not load subscriptions.')}
              onRetry={() => listQuery.refetch()}
            />
          ) : listQuery.isLoading ? (
            <ListSkeleton label="Loading subscriptions" />
          ) : (
            <EmptyState
              icon="search"
              title="No members match"
              message={stateFilter ? 'Try a different filter.' : 'No members found yet.'}
              actionLabel={stateFilter ? 'Clear filter' : undefined}
              onAction={stateFilter ? () => setStateFilter(null) : undefined}
            />
          )
        }
      />
      {mfa.prompt}
    </ScreenShell>
  );
}
