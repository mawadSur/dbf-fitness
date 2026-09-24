import { fireEvent, render, screen } from '@testing-library/react-native';

import { ThemeProvider } from '../../theme/ThemeProvider';
import type { AdminReportRow } from '../../features/admin/types';
import { ReportCard, ReportListSkeleton } from './ReportCard';

function report(overrides: Partial<AdminReportRow> = {}): AdminReportRow {
  return {
    id: 'r1',
    reporterId: 'u1',
    reporterName: 'Jordan',
    reportedUserId: 'u2',
    reportedName: 'Sam',
    reason: 'Abusive message',
    status: 'open',
    contentRef: null,
    resolvedBy: null,
    resolvedAt: null,
    resolutionNote: null,
    createdAt: '2026-09-20T00:00:00.000Z',
    ...overrides,
  };
}

async function renderCard(props: Partial<React.ComponentProps<typeof ReportCard>> = {}) {
  const onReview = jest.fn();
  const onRemoveFromGroup = jest.fn();
  await render(
    <ThemeProvider>
      <ReportCard report={report()} onReview={onReview} onRemoveFromGroup={onRemoveFromGroup} {...props} />
    </ThemeProvider>,
  );
  return { onReview, onRemoveFromGroup };
}

describe('ReportCard', () => {
  it.each([
    ['open', 'Open'],
    ['reviewed', 'Reviewed'],
    ['dismissed', 'Dismissed'],
    ['actioned', 'Actioned'],
  ] as const)('shows the %s status as the %s badge', async (status, label) => {
    await render(
      <ThemeProvider>
        <ReportCard report={report({ status })} onReview={jest.fn()} onRemoveFromGroup={jest.fn()} />
      </ThemeProvider>,
    );
    expect(screen.getByText(label)).toBeTruthy();
  });

  it('falls back to "Unknown member" when a name is missing', async () => {
    await render(
      <ThemeProvider>
        <ReportCard
          report={report({ reportedName: null, reporterName: null })}
          onReview={jest.fn()}
          onRemoveFromGroup={jest.fn()}
        />
      </ThemeProvider>,
    );
    expect(screen.getAllByText('Unknown member').length).toBeGreaterThan(0);
  });

  it('shows the content reference only when the report has one', async () => {
    const { rerender } = await render(
      <ThemeProvider>
        <ReportCard report={report({ contentRef: null })} onReview={jest.fn()} onRemoveFromGroup={jest.fn()} />
      </ThemeProvider>,
    );
    expect(screen.queryByText(/Content:/)).toBeNull();

    await rerender(
      <ThemeProvider>
        <ReportCard
          report={report({ contentRef: 'group_message:abc' })}
          onReview={jest.fn()}
          onRemoveFromGroup={jest.fn()}
        />
      </ThemeProvider>,
    );
    expect(screen.getByText('Content: group_message:abc')).toBeTruthy();
  });

  it('review and remove buttons carry a testID and an accessibility label, and fire with the report', async () => {
    const { onReview, onRemoveFromGroup } = await renderCard();

    const reviewButton = screen.getByTestId('admin-report-r1-review');
    expect(reviewButton.props.accessibilityLabel).toBe('Review report about Sam');
    await fireEvent.press(reviewButton);
    expect(onReview).toHaveBeenCalledWith(report());

    const removeButton = screen.getByTestId('admin-report-r1-remove');
    expect(removeButton.props.accessibilityLabel).toBe('Remove Sam from a group');
    await fireEvent.press(removeButton);
    expect(onRemoveFromGroup).toHaveBeenCalledWith(report());
  });

  it('disables both actions when told to, e.g. while another action is in flight', async () => {
    await renderCard({ disabled: true });
    expect(screen.getByTestId('admin-report-r1-review').props.accessibilityState.disabled).toBe(true);
    expect(screen.getByTestId('admin-report-r1-remove').props.accessibilityState.disabled).toBe(true);
  });

  it('the remove action is disabled when the report carries no reported member id', async () => {
    await renderCard({ report: report({ reportedUserId: null }) });
    expect(screen.getByTestId('admin-report-r1-remove').props.accessibilityState.disabled).toBe(true);
    // Review is unaffected -- a report can still be triaged without a resolvable member.
    expect(screen.getByTestId('admin-report-r1-review').props.accessibilityState.disabled).toBe(false);
  });
});

describe('ReportListSkeleton', () => {
  it('renders the requested number of placeholder rows', async () => {
    await render(
      <ThemeProvider>
        <ReportListSkeleton count={4} />
      </ThemeProvider>,
    );
    expect(screen.getByTestId('moderation-list-skeleton').children).toHaveLength(4);
  });
});
