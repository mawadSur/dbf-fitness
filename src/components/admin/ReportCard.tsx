import { View } from 'react-native';

import { useOptionalTheme } from '../../theme/ThemeProvider';
import type { AdminReportRow } from '../../features/admin/types';
import { Badge, Button, Card, Skeleton, Text } from '../ui';
import { formatReportDate, statusBadge } from './reportPresentation';

export type ReportCardProps = {
  report: AdminReportRow;
  /** True while a review or remove-from-group action is in flight ANYWHERE on the screen. */
  disabled?: boolean;
  onReview: (report: AdminReportRow) => void;
  onRemoveFromGroup: (report: AdminReportRow) => void;
};

/** One row of the admin moderation queue. */
export function ReportCard({ report, disabled = false, onReview, onRemoveFromGroup }: ReportCardProps) {
  const { tokens } = useOptionalTheme();
  const badge = statusBadge(report.status);
  const reportedName = report.reportedName ?? 'Unknown member';
  const reporterName = report.reporterName ?? 'Unknown member';
  // `reported_user_id` is NOT NULL in the schema, but the RPC's row shape still
  // types it nullable -- this is the one client-side guard against acting on a row
  // that somehow has nothing to act on, not a stand-in for the server checks.
  const canRemove = !!report.reportedUserId;

  return (
    <Card testID={`admin-report-${report.id}`} tone="soft" style={{ gap: tokens.space.md }}>
      <View
        style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: tokens.space.md }}
      >
        <View style={{ flex: 1, gap: 2 }}>
          <Text role="labelSm" numberOfLines={1}>
            {reportedName}
          </Text>
          <Text role="caption" tone="muted" numberOfLines={1}>
            Reported by {reporterName}
          </Text>
        </View>
        <Badge label={badge.label} tone={badge.tone} icon={badge.icon} />
      </View>

      <Text role="bodySm">{report.reason}</Text>

      {report.contentRef ? (
        <Text role="caption" tone="muted" numberOfLines={2}>
          Content: {report.contentRef}
        </Text>
      ) : null}

      <Text role="caption" tone="muted">
        {formatReportDate(report.createdAt)}
      </Text>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: tokens.space.sm }}>
        <Button
          testID={`admin-report-${report.id}-review`}
          label="Review"
          variant="secondary"
          size="sm"
          disabled={disabled}
          onPress={() => onReview(report)}
          accessibilityLabel={`Review report about ${reportedName}`}
        />
        <Button
          testID={`admin-report-${report.id}-remove`}
          label="Remove from group"
          variant="danger-outline"
          size="sm"
          disabled={disabled || !canRemove}
          onPress={() => onRemoveFromGroup(report)}
          accessibilityLabel={`Remove ${reportedName} from a group`}
        />
      </View>
    </Card>
  );
}

export function ReportCardSkeleton() {
  const { tokens } = useOptionalTheme();
  return (
    <Card tone="soft" style={{ gap: tokens.space.md }}>
      <View style={{ gap: tokens.space.xs }}>
        <Skeleton width="45%" height={16} />
        <Skeleton width="65%" height={12} />
      </View>
      <Skeleton width="90%" height={14} />
      <Skeleton width="30%" height={12} />
      <View style={{ flexDirection: 'row', gap: tokens.space.sm }}>
        <Skeleton width={90} height={40} radius={tokens.radii.md} />
        <Skeleton width={150} height={40} radius={tokens.radii.md} />
      </View>
    </Card>
  );
}

export function ReportListSkeleton({ count = 3 }: { count?: number }) {
  const { tokens } = useOptionalTheme();
  return (
    <View testID="moderation-list-skeleton" style={{ gap: tokens.space.md }}>
      {Array.from({ length: count }, (_, index) => (
        <ReportCardSkeleton key={index} />
      ))}
    </View>
  );
}
