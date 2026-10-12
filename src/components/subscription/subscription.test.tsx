import { fireEvent, render, screen } from '@testing-library/react-native';
import { Linking, Platform } from 'react-native';

import { setPurchasesServiceForTests } from '../../services/purchases';
import { createMockPurchasesService } from '../../services/purchases/mockPurchasesService';
import { GraceBanner } from './GraceBanner';
import { ManageSubscriptionButton, SUBSCRIBE_ROUTE } from './SubscriptionActions';
import { REQUIRED_COPY, SubscriptionRequiredPanel } from './SubscriptionRequiredPanel';

const mockRouter = { push: jest.fn(), back: jest.fn(), replace: jest.fn(), canGoBack: jest.fn(() => true) };
jest.mock('expo-router', () => ({ useRouter: () => mockRouter }));

const OLD_OS = Platform.OS;

afterEach(() => {
  Platform.OS = OLD_OS;
  setPurchasesServiceForTests(null);
  jest.restoreAllMocks();
  jest.clearAllMocks();
});

const grace = { state: 'grace', currentPeriodEnd: null, daysOverdue: 3, graceDaysLeft: 7 } as const;

describe('SubscriptionRequiredPanel', () => {
  it.each(['expired', 'none'] as const)('%s: the CTA opens the in-app paywall, never a web page', async (state) => {
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(true as never);
    await render(<SubscriptionRequiredPanel state={state} />);

    expect(screen.getByText(REQUIRED_COPY[state].title)).toBeTruthy();
    await fireEvent.press(screen.getByText(REQUIRED_COPY[state].cta));

    expect(mockRouter.push).toHaveBeenCalledWith(SUBSCRIBE_ROUTE);
    expect(open).not.toHaveBeenCalled();
  });

  it('no longer sends members to "contact your coach" or an external billing page', async () => {
    await render(<SubscriptionRequiredPanel state="expired" />);
    expect(screen.queryByText(/contact your coach/i)).toBeNull();
    expect(screen.queryByText(/managed by DBF/i)).toBeNull();
  });

  it('keeps the recheck, which is not a purchase link', async () => {
    const onRecheck = jest.fn();
    await render(<SubscriptionRequiredPanel state="expired" onRecheck={onRecheck} />);

    await fireEvent.press(screen.getByText('I’ve subscribed — check again'));
    expect(onRecheck).toHaveBeenCalled();
  });
});

describe('GraceBanner', () => {
  it('keeps the overdue reminder and offers Renew now through the paywall', async () => {
    await render(<GraceBanner info={grace} />);

    expect(screen.getByText('Payment overdue')).toBeTruthy();
    expect(screen.getByText(/3 days overdue/)).toBeTruthy();
    await fireEvent.press(screen.getByText('Renew now'));
    expect(mockRouter.push).toHaveBeenCalledWith(SUBSCRIBE_ROUTE);
  });
});

describe('ManageSubscriptionButton', () => {
  it('opens RevenueCat’s managementURL when the store has one', async () => {
    Platform.OS = 'ios';
    setPurchasesServiceForTests({
      ...createMockPurchasesService(),
      getManagementUrl: async () => 'https://apps.apple.com/account/subscriptions?rc=1',
    });
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(true as never);
    await render(<ManageSubscriptionButton />);

    await fireEvent.press(screen.getByText('Manage subscription'));
    expect(open).toHaveBeenCalledWith('https://apps.apple.com/account/subscriptions?rc=1');
  });

  it.each([
    ['ios', 'https://apps.apple.com/account/subscriptions'],
    ['android', 'https://play.google.com/store/account/subscriptions'],
  ] as const)('%s: falls back to the platform store page', async (os, url) => {
    Platform.OS = os;
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(true as never);
    await render(<ManageSubscriptionButton />);

    await fireEvent.press(screen.getByText('Manage subscription'));
    expect(open).toHaveBeenCalledWith(url);
  });

  it('shows a visible fallback when the store will not open', async () => {
    Platform.OS = 'android';
    jest.spyOn(Linking, 'openURL').mockRejectedValue(new Error('no handler'));
    await render(<ManageSubscriptionButton />);

    await fireEvent.press(screen.getByText('Manage subscription'));
    expect(await screen.findByTestId('manage-subscription-error')).toBeTruthy();
  });

  it('renders nothing on web, where there is no store', async () => {
    Platform.OS = 'web';
    await render(<ManageSubscriptionButton />);
    expect(screen.queryByText('Manage subscription')).toBeNull();
  });
});
