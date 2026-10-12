import { fireEvent, render, screen } from '@testing-library/react-native';

import type { AdminSubscriptionRow } from '../../features/admin/types';
import { ThemeProvider } from '../../theme/ThemeProvider';
import { formatPeriodEnd, SubscriptionRow } from './SubscriptionRow';

const baseRow: AdminSubscriptionRow = {
  memberId: 'm1',
  fullName: 'Riley Chen',
  coachId: 'c1',
  coachName: 'Dana',
  status: 'active',
  currentPeriodEnd: '2026-10-21T00:00:00.000Z',
  cancelAtPeriodEnd: false,
  provider: 'manual',
  state: 'active',
  daysOverdue: 0,
  graceDaysLeft: 0,
  updatedAt: '2026-09-01T00:00:00.000Z',
};

describe('formatPeriodEnd', () => {
  it('reads "Paid through <date>"', () => {
    expect(formatPeriodEnd('2026-10-21T00:00:00.000Z')).toMatch(/^Paid through /);
  });
  it('falls back for a missing or unparsable date', () => {
    expect(formatPeriodEnd(null)).toBe('No payment on file');
    expect(formatPeriodEnd('not-a-date')).toBe('No payment on file');
  });
});

describe('SubscriptionRow', () => {
  it('shows the member, coach, state badge and period end', async () => {
    await render(
      <ThemeProvider>
        <SubscriptionRow row={baseRow} onMarkPaid={jest.fn()} onCancel={jest.fn()} />
      </ThemeProvider>,
    );
    expect(screen.getByText('Riley Chen')).toBeTruthy();
    expect(screen.getByText('Coach: Dana')).toBeTruthy();
    expect(screen.getByLabelText('Active')).toBeTruthy();
    expect(screen.getByText(/^Paid through /)).toBeTruthy();
  });

  it.each([
    ['active', 'Active'],
    ['grace', 'Payment overdue'],
    ['expired', 'Expired'],
    ['none', 'Not subscribed'],
    ['staff', 'Coach access'],
  ] as const)('reuses the shared state-to-tone mapping for %s', async (state, label) => {
    await render(
      <ThemeProvider>
        <SubscriptionRow row={{ ...baseRow, state }} onMarkPaid={jest.fn()} onCancel={jest.fn()} />
      </ThemeProvider>,
    );
    expect(screen.getByLabelText(new RegExp(`^${label}`))).toBeTruthy();
  });

  it('shows a cancel-at-period-end note when set', async () => {
    await render(
      <ThemeProvider>
        <SubscriptionRow row={{ ...baseRow, cancelAtPeriodEnd: true }} onMarkPaid={jest.fn()} onCancel={jest.fn()} />
      </ThemeProvider>,
    );
    expect(screen.getByText('Cancels at period end')).toBeTruthy();
  });

  it('calls onMarkPaid with the row when the mark-paid button is pressed', async () => {
    const onMarkPaid = jest.fn();
    await render(
      <ThemeProvider>
        <SubscriptionRow row={baseRow} onMarkPaid={onMarkPaid} onCancel={jest.fn()} />
      </ThemeProvider>,
    );
    await fireEvent.press(screen.getByTestId('admin-sub-mark-paid-m1'));
    expect(onMarkPaid).toHaveBeenCalledWith(baseRow);
  });

  it('calls onCancel with the row when the cancel button is pressed', async () => {
    const onCancel = jest.fn();
    await render(
      <ThemeProvider>
        <SubscriptionRow row={baseRow} onMarkPaid={jest.fn()} onCancel={onCancel} />
      </ThemeProvider>,
    );
    await fireEvent.press(screen.getByTestId('admin-sub-cancel-m1'));
    expect(onCancel).toHaveBeenCalledWith(baseRow);
  });

  it('disables cancel when there is no subscription to cancel, without disabling mark paid', async () => {
    await render(
      <ThemeProvider>
        <SubscriptionRow row={{ ...baseRow, status: null, state: 'none' }} onMarkPaid={jest.fn()} onCancel={jest.fn()} />
      </ThemeProvider>,
    );
    expect(screen.getByTestId('admin-sub-cancel-m1').props.accessibilityState.disabled).toBe(true);
    expect(screen.getByTestId('admin-sub-mark-paid-m1').props.accessibilityState.disabled).toBe(false);
  });

  it('disables cancel for an already-canceled subscription', async () => {
    await render(
      <ThemeProvider>
        <SubscriptionRow row={{ ...baseRow, status: 'canceled' }} onMarkPaid={jest.fn()} onCancel={jest.fn()} />
      </ThemeProvider>,
    );
    expect(screen.getByTestId('admin-sub-cancel-m1').props.accessibilityState.disabled).toBe(true);
  });

  it('disables both actions when `disabled` is passed', async () => {
    await render(
      <ThemeProvider>
        <SubscriptionRow row={baseRow} disabled onMarkPaid={jest.fn()} onCancel={jest.fn()} />
      </ThemeProvider>,
    );
    expect(screen.getByTestId('admin-sub-mark-paid-m1').props.accessibilityState.disabled).toBe(true);
    expect(screen.getByTestId('admin-sub-cancel-m1').props.accessibilityState.disabled).toBe(true);
  });

  it('disables cancel for an in-app (RevenueCat) subscription and says where it is canceled', async () => {
    await render(
      <ThemeProvider>
        <SubscriptionRow row={{ ...baseRow, provider: 'revenuecat' }} onMarkPaid={jest.fn()} onCancel={jest.fn()} />
      </ThemeProvider>,
    );
    expect(screen.getByTestId('admin-sub-cancel-m1').props.accessibilityState.disabled).toBe(true);
    expect(screen.getByTestId('admin-sub-mark-paid-m1').props.accessibilityState.disabled).toBe(false);
    expect(screen.getByTestId('admin-sub-store-m1')).toHaveTextContent(/cancels in their store settings/);
  });
});
