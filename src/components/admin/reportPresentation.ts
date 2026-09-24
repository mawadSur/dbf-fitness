/** Display-only mappings for the moderation queue: status badge, filter labels, dates. */

import type { BadgeTone, IconName } from '../ui';
import type { ReportStatus, ReportStatusFilter } from '../../features/admin/types';

export type StatusBadgeInfo = { label: string; tone: BadgeTone; icon: IconName };

// Colour is never the only signal (design system §9): every status also gets its own icon.
const STATUS_BADGE: Record<ReportStatus, StatusBadgeInfo> = {
  open: { label: 'Open', tone: 'warning', icon: 'clock' },
  reviewed: { label: 'Reviewed', tone: 'info', icon: 'check-circle' },
  dismissed: { label: 'Dismissed', tone: 'neutral', icon: 'x' },
  actioned: { label: 'Actioned', tone: 'danger', icon: 'alert-triangle' },
};

export function statusBadge(status: ReportStatus): StatusBadgeInfo {
  return STATUS_BADGE[status];
}

export const STATUS_FILTERS: readonly { value: ReportStatusFilter; label: string }[] = [
  { value: 'open', label: 'Open' },
  { value: 'reviewed', label: 'Reviewed' },
  { value: 'actioned', label: 'Actioned' },
  { value: 'dismissed', label: 'Dismissed' },
  { value: 'all', label: 'All' },
];

export function formatReportDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}
