import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useReducer, useState } from 'react';
import { FlatList, RefreshControl, View } from 'react-native';

import { friendlyErrorMessage } from '../../src/components/friendlyError';
import { ErrorBlock } from '../../src/components/progress/ErrorBlock';
import { ReportCard, ReportListSkeleton } from '../../src/components/admin/ReportCard';
import { ReviewPanel } from '../../src/components/admin/ReviewPanel';
import { RemoveFromGroupPanel } from '../../src/components/admin/RemoveFromGroupPanel';
import { STATUS_FILTERS } from '../../src/components/admin/reportPresentation';
import {
  initialRemoveFlow,
  initialReviewFlow,
  nextReportCursor,
  removeFlowReducer,
  reviewFlowReducer,
  reviewNeedsConfirmation,
  validateNote,
  type ReviewResolution,
} from '../../src/components/admin/reportFlow';
import { Chip, EmptyState, ListSkeleton, ScreenHeader, ScreenShell } from '../../src/components/ui';
import { useDelayedVisible } from '../../src/components/ui/useDelayedVisible';
import { adminErrorMessage } from '../../src/features/admin/errors';
import { useMfaStepUp, withoutStepUpRetry } from '../../src/features/admin/useMfaStepUp';
import { listReports, removeFromGroup, reviewReport } from '../../src/features/admin/api';
import type { AdminReportRow, ReportCursor, ReportStatusFilter } from '../../src/features/admin/types';
import { useRole } from '../../src/features/auth/RoleProvider';
import { useOptionalTheme } from '../../src/theme/ThemeProvider';

/** Keyset page size, same default `admin_list_reports` uses server-side. */
const PAGE_LIMIT = 30;
/** How long a "done" panel stays up before it closes itself (matches coach/pick.tsx). */
const SUCCESS_DELAY_MS = 1500;

export default function AdminModerationScreen() {
  const router = useRouter();
  const { tokens } = useOptionalTheme();
  const queryClient = useQueryClient();
  const roleState = useRole();

  const [statusFilter, setStatusFilter] = useState<ReportStatusFilter>('open');
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [reviewFlow, dispatchReview] = useReducer(reviewFlowReducer, initialReviewFlow);
  const [removeFlow, dispatchRemove] = useReducer(removeFlowReducer, initialRemoveFlow);
  const [reviewNoteError, setReviewNoteError] = useState<string | null>(null);
  const [removeGroupError, setRemoveGroupError] = useState<string | null>(null);
  const [removeNoteError, setRemoveNoteError] = useState<string | null>(null);

  // An admin with a verified authenticator gets `mfa_required` from every admin RPC until the
  // session is aal2: each call goes through mfa.run, which prompts for a code and retries once.
  const mfa = useMfaStepUp();

  const isAdmin = roleState.isAdmin;

  const reportsQuery = useInfiniteQuery({
    queryKey: ['admin', 'moderation', 'reports', statusFilter],
    queryFn: ({ pageParam }: { pageParam: ReportCursor | null }) =>
      mfa.run(() => listReports({ status: statusFilter, after: pageParam, limit: PAGE_LIMIT })),
    initialPageParam: null as ReportCursor | null,
    getNextPageParam: (lastPage: AdminReportRow[]) => nextReportCursor(lastPage, PAGE_LIMIT),
    enabled: isAdmin,
    // A cancelled code prompt is final: retrying would only reopen it.
    retry: withoutStepUpRetry(queryClient.getDefaultOptions().queries?.retry),
  });

  const reviewMutation = useMutation({
    mutationFn: (vars: { reportId: string; resolution: ReviewResolution; note: string | null }) =>
      mfa.run(() => reviewReport(vars.reportId, vars.resolution, vars.note)),
  });
  const removeMutation = useMutation({
    mutationFn: (vars: { groupId: string; memberId: string; reportId: string | null; note: string | null }) =>
      mfa.run(() => removeFromGroup(vars)),
  });

  // Each "done" panel closes itself so the admin is back on the (now refreshed) list.
  useEffect(() => {
    if (reviewFlow.status !== 'done') return undefined;
    const timer = setTimeout(() => dispatchReview({ type: 'cancel' }), SUCCESS_DELAY_MS);
    return () => clearTimeout(timer);
  }, [reviewFlow.status]);
  useEffect(() => {
    if (removeFlow.status !== 'done') return undefined;
    const timer = setTimeout(() => dispatchRemove({ type: 'cancel' }), SUCCESS_DELAY_MS);
    return () => clearTimeout(timer);
  }, [removeFlow.status]);

  const goBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/');
  };

  async function runReview(reportId: string, resolution: ReviewResolution, note: string) {
    try {
      await reviewMutation.mutateAsync({ reportId, resolution, note: note.trim() ? note.trim() : null });
      dispatchReview({ type: 'succeed' });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'moderation', 'reports'] });
    } catch (error) {
      dispatchReview({ type: 'fail', message: adminErrorMessage(error, 'Could not save that review.') });
    }
  }

  const openReview = useCallback((report: AdminReportRow) => {
    setReviewNoteError(null);
    dispatchReview({ type: 'open', reportId: report.id, reportedName: report.reportedName ?? 'this member' });
  }, []);

  const submitReview = () => {
    if (reviewFlow.status !== 'editing' && reviewFlow.status !== 'error') return;
    const error = validateNote(reviewFlow.note);
    if (error) {
      setReviewNoteError(error);
      return;
    }
    const { reportId, resolution, note } = reviewFlow;
    dispatchReview({ type: 'submit' });
    if (!reviewNeedsConfirmation(resolution)) void runReview(reportId, resolution, note);
  };

  const confirmReview = () => {
    if (reviewFlow.status !== 'confirming') return;
    const { reportId, resolution, note } = reviewFlow;
    dispatchReview({ type: 'confirm' });
    void runReview(reportId, resolution, note);
  };

  async function runRemove(groupId: string, memberId: string, reportId: string | null, note: string) {
    try {
      const result = await removeMutation.mutateAsync({
        groupId,
        memberId,
        reportId,
        note: note.trim() ? note.trim() : null,
      });
      dispatchRemove({ type: 'succeed', removed: result.removed });
    } catch (error) {
      dispatchRemove({ type: 'fail', message: adminErrorMessage(error, 'Could not remove that member.') });
    }
  }

  const openRemove = useCallback((report: AdminReportRow) => {
    if (!report.reportedUserId) return;
    setRemoveGroupError(null);
    setRemoveNoteError(null);
    dispatchRemove({
      type: 'open',
      reportId: report.id,
      memberId: report.reportedUserId,
      memberName: report.reportedName ?? 'this member',
    });
  }, []);

  const submitRemove = () => {
    if (removeFlow.status !== 'editing' && removeFlow.status !== 'error') return;
    if (!removeFlow.groupId) {
      setRemoveGroupError('Choose a group first.');
      return;
    }
    const error = validateNote(removeFlow.note);
    if (error) {
      setRemoveNoteError(error);
      return;
    }
    dispatchRemove({ type: 'submit' });
  };

  const confirmRemove = () => {
    if (removeFlow.status !== 'confirming') return;
    const { groupId, memberId, reportId, note } = removeFlow;
    dispatchRemove({ type: 'confirm' });
    void runRemove(groupId, memberId, reportId, note);
  };

  const handleRefresh = async () => {
    setIsRefreshing(true);
    try {
      if (isAdmin) await reportsQuery.refetch();
      else roleState.refresh();
    } finally {
      setIsRefreshing(false);
    }
  };

  const handleEndReached = () => {
    if (reportsQuery.hasNextPage && !reportsQuery.isFetchingNextPage) void reportsQuery.fetchNextPage();
  };

  const actionInFlight = reviewFlow.status !== 'idle' || removeFlow.status !== 'idle';

  const renderItem = useCallback(
    ({ item }: { item: AdminReportRow }) => (
      <ReportCard report={item} disabled={actionInFlight} onReview={openReview} onRemoveFromGroup={openRemove} />
    ),
    [actionInFlight, openReview, openRemove],
  );

  const showAccessSkeleton = useDelayedVisible(roleState.isLoading);
  const showListSkeleton = useDelayedVisible(reportsQuery.isLoading);

  const header = <ScreenHeader eyebrow="Admin" title="Moderation queue" onBack={goBack} />;

  if (roleState.isLoading || roleState.isError || !isAdmin) {
    return (
      <ScreenShell testID="admin-moderation" header={header} contentStyle={{ gap: tokens.space.lg }}>
        {roleState.isError ? (
          <ErrorBlock
            message={friendlyErrorMessage(roleState.error, 'Could not check your access.')}
            onRetry={roleState.refresh}
          />
        ) : roleState.isLoading ? (
          showAccessSkeleton ? (
            <ReportListSkeleton count={2} />
          ) : null
        ) : (
          // Coaches stopped being moderators (20260921131000_moderation_admin.sql):
          // this is the one queue in the app a coach must NOT get into, so the gate
          // checks `isAdmin` alone, never `isStaff`/`isCoach`. No action here: the
          // header already owns "Go back" (see effort-review.tsx's same call).
          <EmptyState
            icon="lock"
            title="Admins only"
            message="This screen is only available to admins."
          />
        )}
      </ScreenShell>
    );
  }

  const rows = reportsQuery.data?.pages.flat() ?? [];

  const filterBar = (
    <View
      testID="moderation-filters"
      accessibilityRole="radiogroup"
      accessibilityLabel="Filter reports by status"
      style={{ flexDirection: 'row', flexWrap: 'wrap', gap: tokens.space.sm, paddingBottom: tokens.space.md }}
    >
      {STATUS_FILTERS.map((option) => (
        <Chip
          key={option.value}
          testID={`moderation-filter-${option.value}`}
          label={option.label}
          selectionRole="radio"
          selected={statusFilter === option.value}
          onPress={() => setStatusFilter(option.value)}
        />
      ))}
    </View>
  );

  const footer =
    reviewFlow.status !== 'idle' ? (
      <ReviewPanel
        flow={reviewFlow}
        noteError={reviewNoteError}
        onChangeResolution={(resolution) => {
          setReviewNoteError(null);
          dispatchReview({ type: 'setResolution', resolution });
        }}
        onChangeNote={(note) => {
          setReviewNoteError(null);
          dispatchReview({ type: 'setNote', note });
        }}
        onSubmit={submitReview}
        onConfirm={confirmReview}
        onCancel={() => dispatchReview({ type: 'cancel' })}
      />
    ) : removeFlow.status !== 'idle' ? (
      <RemoveFromGroupPanel
        flow={removeFlow}
        groupError={removeGroupError}
        noteError={removeNoteError}
        onChangeGroup={(groupId, groupName) => {
          setRemoveGroupError(null);
          dispatchRemove({ type: 'setGroup', groupId, groupName });
        }}
        onChangeNote={(note) => {
          setRemoveNoteError(null);
          dispatchRemove({ type: 'setNote', note });
        }}
        onSubmit={submitRemove}
        onConfirm={confirmRemove}
        onCancel={() => dispatchRemove({ type: 'cancel' })}
      />
    ) : null;

  return (
    <ScreenShell testID="admin-moderation" scroll={false} header={header} footer={footer}>
      <FlatList
        testID="moderation-list"
        data={reportsQuery.isLoading || reportsQuery.isError ? [] : rows}
        keyExtractor={(row) => row.id}
        renderItem={renderItem}
        contentContainerStyle={{ gap: tokens.space.md, paddingBottom: tokens.space.xl }}
        refreshControl={<RefreshControl refreshing={isRefreshing} onRefresh={() => void handleRefresh()} />}
        onEndReachedThreshold={0.4}
        onEndReached={handleEndReached}
        ListHeaderComponent={filterBar}
        ListFooterComponent={
          reportsQuery.isFetchingNextPage ? <ListSkeleton rows={1} label="Loading more reports" /> : null
        }
        ListEmptyComponent={
          reportsQuery.isError ? (
            <ErrorBlock
              message={adminErrorMessage(reportsQuery.error, 'Could not load the moderation queue.')}
              onRetry={() => reportsQuery.refetch()}
            />
          ) : reportsQuery.isLoading ? (
            showListSkeleton ? (
              <ReportListSkeleton />
            ) : null
          ) : (
            <EmptyState
              icon="shield"
              title="No reports"
              message="No reports waiting — the app is calm."
            />
          )
        }
      />
      {mfa.prompt}
    </ScreenShell>
  );
}
