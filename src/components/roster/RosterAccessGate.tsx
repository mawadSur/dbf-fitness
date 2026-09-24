import type { ReactElement, ReactNode } from 'react';

import { friendlyErrorMessage } from '../friendlyError';
import { ErrorBlock } from '../progress/ErrorBlock';
import { EmptyState } from '../ui/EmptyState';
import { ListSkeleton } from '../ui/LoadingSkeleton';
import { ScreenShell } from '../ui/ScreenShell';
import { useDelayedVisible } from '../ui/useDelayedVisible';
import type { RoleContextValue } from '../../features/auth/RoleProvider';
import { useOptionalTheme } from '../../theme/ThemeProvider';

export type RosterAccessGateProps = {
  testID: string;
  header: ReactNode;
  roleState: RoleContextValue;
  /** Where the "not for you" action sends a signed-in member. */
  onLeave: () => void;
  children: ReactNode;
};

/**
 * The role gate shared by `app/roster.tsx` and `app/roster/[memberId].tsx`:
 * both are top-level routes reachable on their own (a bookmark, a deep link),
 * so both must gate independently rather than trusting the list screen was
 * visited first. Coach OR admin — `roster_scope()` in
 * 20260921120000_roster_attention.sql already lets both in, and returns the
 * right rows for each, so there is no separate admin branch here.
 *
 * Structure mirrors `app/effort-review.tsx`'s gate exactly (skeleton / error /
 * "not for you" EmptyState), just for `isStaff` instead of `isCoach`.
 */
export function RosterAccessGate({
  testID,
  header,
  roleState,
  onLeave,
  children,
}: RosterAccessGateProps): ReactElement {
  const { tokens } = useOptionalTheme();
  const showAccessSkeleton = useDelayedVisible(roleState.isLoading);

  if (roleState.isLoading || roleState.isError || !roleState.isStaff) {
    return (
      <ScreenShell testID={testID} header={header} contentStyle={{ gap: tokens.space.lg }}>
        {roleState.isError ? (
          <ErrorBlock
            message={friendlyErrorMessage(roleState.error, 'Could not check your access.')}
            onRetry={roleState.refresh}
          />
        ) : roleState.isLoading ? (
          showAccessSkeleton ? (
            <ListSkeleton rows={2} label="Checking your access" />
          ) : null
        ) : (
          // No second "Go back" here: the header already owns that action (§ same
          // reasoning as effort-review.tsx) — one control per destination.
          <EmptyState
            icon="lock"
            title="Coaches and admins only"
            message="This screen is only available to coaches and admins."
            actionLabel="Go to your workouts"
            onAction={onLeave}
          />
        )}
      </ScreenShell>
    );
  }

  return <>{children}</>;
}
