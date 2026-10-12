import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { act } from 'react';
import { AppState, Dimensions, Linking, StyleSheet, type AppStateStatus } from 'react-native';

import SubscribeScreen from '../../../app/subscribe';
import { TERMS_URL } from '../../config/legal';
import * as subApi from '../../features/subscriptions/api';
import { PAYWALL_COPY } from '../../features/subscriptions/paywallCopy';
import { createMockPurchasesService } from '../../services/purchases/mockPurchasesService';
import type { PaywallOffering, PurchasesService } from '../../services/purchases/types';
import { supabase } from '../../services/supabase/client';
import { ThemeProvider } from '../../theme/ThemeProvider';
import { CONTENT_MAX_WIDTH } from '../ui/layout';
import { Paywall } from './Paywall';

const mockRouter = { push: jest.fn(), back: jest.fn(), replace: jest.fn(), canGoBack: jest.fn(() => true) };
jest.mock('expo-router', () => ({ useRouter: () => mockRouter }));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('../../services/supabase/client', () => ({
  supabase: { auth: { getSession: jest.fn() }, from: jest.fn() },
}));
jest.mock('../../features/subscriptions/api', () => ({
  fetchSubscriptionState: jest.fn(),
  resyncSubscription: jest.fn(async () => undefined),
}));

const subs = subApi as jest.Mocked<typeof subApi>;
const sub = (state: string) =>
  ({ state, currentPeriodEnd: null, daysOverdue: 0, graceDaysLeft: 0 }) as never;

function setRole(role: 'member' | 'coach' | 'admin') {
  (supabase.auth.getSession as jest.Mock).mockResolvedValue({
    data: { session: { user: { id: 'u1', email: 'jordan@example.com' } } },
  });
  (supabase.from as jest.Mock).mockReturnValue({
    select: () => ({
      eq: () => ({ maybeSingle: () => Promise.resolve({ data: { full_name: 'Jordan', role }, error: null }) }),
    }),
  });
}

const OFFERING: PaywallOffering = {
  identifier: 'default',
  packages: [
    { identifier: '$rc_monthly', productId: 'm', title: 'Monthly', priceString: '$9.99', period: 'P1M', packageType: 'MONTHLY', introOffer: null },
    { identifier: '$rc_annual', productId: 'a', title: 'Annual', priceString: '$79.99', period: 'P1Y', packageType: 'ANNUAL', introOffer: null },
  ],
};

function storeService(over: Partial<PurchasesService> = {}): PurchasesService & Record<string, jest.Mock> {
  return {
    ...createMockPurchasesService(),
    isMock: false,
    available: true,
    getCurrentOffering: jest.fn(async () => OFFERING),
    purchasePackage: jest.fn(async () => ({ status: 'purchased' as const })),
    restorePurchases: jest.fn(async () => ({ status: 'restored' as const, storeHasEntitlement: true })),
    ...over,
  } as PurchasesService & Record<string, jest.Mock>;
}

const FAST = { intervalMs: 1, timeoutMs: 20 };
const FAST_REDEEM = { delaysMs: [1, 1, 1] };

async function renderScreen(ui: ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  return render(
    <QueryClientProvider client={client}>
      <ThemeProvider>{ui}</ThemeProvider>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  jest.clearAllMocks();
  setRole('member');
  subs.fetchSubscriptionState.mockResolvedValue(sub('none'));
  mockRouter.canGoBack.mockReturnValue(true);
});

describe('paywall — states', () => {
  it('shows loading while the offering is fetched', async () => {
    const service = storeService({ getCurrentOffering: jest.fn(() => new Promise<never>(() => undefined)) });
    await renderScreen(<Paywall service={service} />);
    expect(await screen.findByLabelText('Loading membership plans…')).toBeTruthy();
  });

  it('lists every plan with its localized price and period, plus the 3.1.2 disclosures', async () => {
    await renderScreen(<Paywall service={storeService()} />);

    expect(await screen.findByText('$9.99 / month')).toBeTruthy();
    expect(screen.getByText('$79.99 / year')).toBeTruthy();
    expect(screen.getByLabelText('Monthly plan, $9.99 / month, selected')).toBeTruthy();

    const disclosure = screen.getByTestId('paywall-disclosure');
    expect(disclosure).toBeTruthy();
    expect(screen.getByText(/auto-renewing subscription \(\$9\.99 \/ month\)/)).toBeTruthy();
    expect(screen.getByText(/charged to your Apple ID/)).toBeTruthy();
    expect(screen.getByText(/Cancel anytime in your App Store account settings/)).toBeTruthy();
    expect(screen.getByTestId('paywall-terms')).toBeTruthy();
    expect(screen.getByTestId('paywall-privacy')).toBeTruthy();
    expect(screen.getByText(PAYWALL_COPY.subscribe)).toBeTruthy();
    expect(screen.getByText(PAYWALL_COPY.restore)).toBeTruthy();
  });

  it('the Terms link opens the configured terms URL', async () => {
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
    await renderScreen(<Paywall service={storeService()} />);
    await fireEvent.press(await screen.findByTestId('paywall-terms'));
    expect(open).toHaveBeenCalledWith(TERMS_URL);
    open.mockRestore();
  });

  it('selecting a plan updates the disclosure and what is bought', async () => {
    const service = storeService();
    await renderScreen(<Paywall service={service} activation={FAST} />);
    await fireEvent.press(await screen.findByTestId('plan-$rc_annual'));
    expect(screen.getByText(/auto-renewing subscription \(\$79\.99 \/ year\)/)).toBeTruthy();

    subs.fetchSubscriptionState.mockResolvedValue(sub('active'));
    await fireEvent.press(screen.getByTestId('paywall-subscribe'));
    expect(service.purchasePackage).toHaveBeenCalledWith('$rc_annual');
  });

  it('is unavailable — neutral copy, no purchase, no external link — without a key', async () => {
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
    await renderScreen(<Paywall service={createMockPurchasesService()} />);

    expect(await screen.findByText(PAYWALL_COPY.unavailableTitle)).toBeTruthy();
    expect(screen.queryByText(PAYWALL_COPY.subscribe)).toBeNull();
    expect(screen.queryByTestId('paywall-terms')).toBeNull();
    await fireEvent.press(screen.getByText('Go back'));
    expect(mockRouter.back).toHaveBeenCalled();
    expect(open).not.toHaveBeenCalled();
    open.mockRestore();
  });

  it('is unavailable when the store has no offering', async () => {
    await renderScreen(<Paywall service={storeService({ getCurrentOffering: jest.fn(async () => null) })} />);
    expect(await screen.findByTestId('paywall-unavailable')).toBeTruthy();
  });

  it('a failed offering load is retryable', async () => {
    const getCurrentOffering = jest.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(OFFERING);
    await renderScreen(<Paywall service={storeService({ getCurrentOffering })} />);
    expect(await screen.findByText(PAYWALL_COPY.loadError)).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Retry'));
    expect(await screen.findByText('$9.99 / month')).toBeTruthy();
  });
});

describe('paywall — purchase and restore', () => {
  it('purchase success -> activating, polls the server, then routes back once active', async () => {
    let resolveState: (v: never) => void = () => undefined;
    await renderScreen(<Paywall service={storeService()} activation={FAST} />);
    await screen.findByText('$9.99 / month');

    // Hold the next server read so the activating state is observable.
    subs.fetchSubscriptionState.mockImplementation(() => new Promise((r) => (resolveState = r)));
    await fireEvent.press(screen.getByTestId('paywall-subscribe'));
    expect(await screen.findByText(PAYWALL_COPY.activatingTitle)).toBeTruthy();
    expect(mockRouter.back).not.toHaveBeenCalled();

    subs.fetchSubscriptionState.mockResolvedValue(sub('active'));
    resolveState(sub('active'));
    await waitFor(() => expect(mockRouter.back).toHaveBeenCalled());
  });

  it('explains the delay and offers Check again when the webhook has not landed', async () => {
    await renderScreen(<Paywall service={storeService()} activation={FAST} />);
    await fireEvent.press(await screen.findByTestId('paywall-subscribe'));

    expect(await screen.findByText(PAYWALL_COPY.pendingBody)).toBeTruthy();
    expect(mockRouter.back).not.toHaveBeenCalled();

    // Check again also asks the server to re-read RevenueCat itself.
    subs.resyncSubscription.mockClear();
    subs.fetchSubscriptionState.mockResolvedValue(sub('active'));
    await fireEvent.press(screen.getByText(PAYWALL_COPY.checkAgain));
    await waitFor(() => expect(mockRouter.back).toHaveBeenCalled());
    expect(subs.resyncSubscription).toHaveBeenCalledTimes(1);
  });

  it('a purchase whose webhook lands normally never asks for a server resync', async () => {
    await renderScreen(<Paywall service={storeService()} activation={FAST} />);
    await screen.findByText('$9.99 / month');
    subs.fetchSubscriptionState.mockResolvedValue(sub('active'));
    await fireEvent.press(screen.getByTestId('paywall-subscribe'));
    await waitFor(() => expect(mockRouter.back).toHaveBeenCalled());
    expect(subs.resyncSubscription).not.toHaveBeenCalled();
  });

  it('a purchase whose webhook never lands is resynced from RevenueCat once the poll times out', async () => {
    await renderScreen(<Paywall service={storeService()} activation={FAST} />);
    await screen.findByText('$9.99 / month');
    // The server only turns active once the resync has written the row.
    subs.resyncSubscription.mockImplementationOnce(async () => {
      subs.fetchSubscriptionState.mockResolvedValue(sub('active'));
    });
    await fireEvent.press(screen.getByTestId('paywall-subscribe'));
    await waitFor(() => expect(mockRouter.back).toHaveBeenCalled());
    expect(subs.resyncSubscription).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(PAYWALL_COPY.pendingBody)).toBeNull();
  });

  it('a cancelled store sheet changes nothing', async () => {
    const service = storeService({ purchasePackage: jest.fn(async () => ({ status: 'cancelled' as const })) });
    await renderScreen(<Paywall service={service} activation={FAST} />);
    await fireEvent.press(await screen.findByTestId('paywall-subscribe'));
    expect(screen.getByTestId('paywall-ready')).toBeTruthy();
    expect(screen.queryByTestId('paywall-notice')).toBeNull();
  });

  it('a store error is shown inline and the member can try again', async () => {
    const service = storeService({
      purchasePackage: jest.fn(async () => ({ status: 'error' as const, message: 'Not charged.' })),
    });
    await renderScreen(<Paywall service={service} activation={FAST} />);
    await fireEvent.press(await screen.findByTestId('paywall-subscribe'));
    expect(await screen.findByText('Not charged.')).toBeTruthy();
    expect(screen.getByTestId('paywall-subscribe')).toBeTruthy();
  });

  it('restore with a store entitlement activates through the server', async () => {
    const service = storeService();
    await renderScreen(<Paywall service={service} activation={FAST} />);
    subs.fetchSubscriptionState.mockResolvedValue(sub('active'));
    await fireEvent.press(await screen.findByTestId('paywall-restore'));
    expect(service.restorePurchases).toHaveBeenCalled();
    await waitFor(() => expect(mockRouter.back).toHaveBeenCalled());
  });

  it('restore of a subscription the webhook never credited (code redeemed before sign-in) resyncs first', async () => {
    const service = storeService();
    await renderScreen(<Paywall service={service} activation={FAST} />);
    await screen.findByText('$9.99 / month');
    // A restore with no new transaction sends no webhook: only the resync writes the row.
    subs.resyncSubscription.mockImplementationOnce(async () => {
      subs.fetchSubscriptionState.mockResolvedValue(sub('active'));
    });
    await fireEvent.press(screen.getByTestId('paywall-restore'));
    await waitFor(() => expect(mockRouter.back).toHaveBeenCalled());
    expect(subs.resyncSubscription).toHaveBeenCalledTimes(1);
  });

  it('a failed resync does not block the poll', async () => {
    subs.resyncSubscription.mockRejectedValueOnce(new Error('never thrown by the real one'));
    await renderScreen(<Paywall service={storeService()} activation={FAST} />);
    await screen.findByText('$9.99 / month');
    subs.fetchSubscriptionState.mockResolvedValue(sub('active'));
    await fireEvent.press(screen.getByTestId('paywall-restore'));
    await waitFor(() => expect(mockRouter.back).toHaveBeenCalled());
  });

  it('restore with nothing to restore says so and stays on the paywall', async () => {
    const service = storeService({
      restorePurchases: jest.fn(async () => ({ status: 'restored' as const, storeHasEntitlement: false })),
    });
    await renderScreen(<Paywall service={service} activation={FAST} />);
    await fireEvent.press(await screen.findByTestId('paywall-restore'));
    expect(await screen.findByText(PAYWALL_COPY.nothingToRestore)).toBeTruthy();
    expect(mockRouter.back).not.toHaveBeenCalled();
  });
});

describe('paywall — introductory offer from the store', () => {
  it('shows "1 month free, then <price> / month" and the conversion terms when the package has one', async () => {
    const [monthly, annual] = OFFERING.packages;
    const withIntro: PaywallOffering = {
      ...OFFERING,
      packages: [{ ...monthly, introOffer: { priceString: '$0.00', price: 0, period: 'P1M', cycles: 1 } }, annual],
    };
    await renderScreen(<Paywall service={storeService({ getCurrentOffering: jest.fn(async () => withIntro) })} />);
    expect(await screen.findByText('1 month free, then $9.99 / month')).toBeTruthy();
    // The renewal price is still the plan row's own figure.
    expect(screen.getByLabelText('Monthly plan, $9.99 / month, selected')).toBeTruthy();
    expect(screen.getByText(/After the free month you are charged \$9\.99 \/ month unless you cancel/)).toBeTruthy();

    await fireEvent.press(screen.getByTestId('plan-$rc_annual'));
    expect(screen.queryByTestId('paywall-intro')).toBeNull();
  });

  it('no intro line without an intro offer', async () => {
    await renderScreen(<Paywall service={storeService()} />);
    await screen.findByText('$9.99 / month');
    expect(screen.queryByTestId('paywall-intro')).toBeNull();
  });
});

describe('paywall — redeem a code (legacy buyers)', () => {
  let appStateHandlers: ((state: AppStateStatus) => void)[] = [];
  // Swapped by hand: under the RN Jest preset addEventListener is already a jest.fn, and
  // spyOn(...).mockRestore() would strip its implementation for every later suite.
  const originalAddEventListener = AppState.addEventListener;

  beforeEach(() => {
    appStateHandlers = [];
    AppState.addEventListener = ((_type: string, handler: (state: AppStateStatus) => void) => {
      appStateHandlers.push(handler);
      return { remove: () => undefined };
    }) as typeof AppState.addEventListener;
  });
  afterEach(() => {
    AppState.addEventListener = originalAddEventListener;
  });

  /** The app goes behind the store UI and comes back. */
  const leaveAndReturn = async () => {
    await act(async () => appStateHandlers.forEach((h) => h('inactive')));
    await act(async () => appStateHandlers.forEach((h) => h('active')));
  };

  const redeemService = (over: Partial<PurchasesService> = {}) =>
    storeService({
      redeemMethod: 'sheet',
      presentCodeRedemption: jest.fn(async () => ({ status: 'presented' as const })),
      refreshCustomerInfo: jest.fn(async () => ({ storeHasEntitlement: true })),
      ...over,
    });

  it('is hidden where the build cannot redeem (web / no store)', async () => {
    await renderScreen(<Paywall service={storeService()} />);
    await screen.findByTestId('paywall-ready');
    expect(screen.queryByTestId('paywall-redeem')).toBeNull();
  });

  it('iOS: opens the offer-code sheet; on return refreshes customerInfo and activates through the server', async () => {
    const service = redeemService();
    await renderScreen(<Paywall service={service} activation={FAST} redeemCheck={FAST_REDEEM} />);
    await fireEvent.press(await screen.findByTestId('paywall-redeem'));
    expect(service.presentCodeRedemption).toHaveBeenCalledWith(undefined);
    expect(service.refreshCustomerInfo).not.toHaveBeenCalled();

    let resolveState: (v: never) => void = () => undefined;
    subs.fetchSubscriptionState.mockImplementation(() => new Promise((r) => (resolveState = r)));
    await leaveAndReturn();
    expect(service.refreshCustomerInfo).toHaveBeenCalledTimes(1);
    expect(await screen.findByText(PAYWALL_COPY.redeemActivatingBody)).toBeTruthy();

    subs.fetchSubscriptionState.mockResolvedValue(sub('active'));
    resolveState(sub('active'));
    await waitFor(() => expect(mockRouter.back).toHaveBeenCalled());
  });

  it('Android: a typed code is passed to the Google Play redeem page', async () => {
    const service = redeemService({ redeemMethod: 'play_store' });
    await renderScreen(<Paywall service={service} activation={FAST} redeemCheck={FAST_REDEEM} />);
    await fireEvent.press(await screen.findByTestId('paywall-redeem'));
    await fireEvent.changeText(screen.getByTestId('paywall-redeem-input'), 'LEGACY1234');
    await fireEvent.press(screen.getByTestId('paywall-redeem-open'));
    expect(service.presentCodeRedemption).toHaveBeenCalledWith('LEGACY1234');
  });

  it('returning with nothing redeemed (sheet dismissed) does not pretend to activate', async () => {
    const service = redeemService({ refreshCustomerInfo: jest.fn(async () => ({ storeHasEntitlement: false })) });
    await renderScreen(<Paywall service={service} activation={FAST} redeemCheck={FAST_REDEEM} />);
    await fireEvent.press(await screen.findByTestId('paywall-redeem'));
    subs.fetchSubscriptionState.mockClear();
    await leaveAndReturn();
    expect(await screen.findByText(PAYWALL_COPY.redeemNotFound)).toBeTruthy();
    // Re-read now and after every wait before giving up.
    expect(service.refreshCustomerInfo).toHaveBeenCalledTimes(1 + FAST_REDEEM.delaysMs.length);
    expect(screen.queryByTestId('paywall-activating')).toBeNull();
    expect(subs.fetchSubscriptionState).not.toHaveBeenCalled();
    expect(subs.resyncSubscription).not.toHaveBeenCalled();
  });

  it('a redemption RevenueCat syncs a moment after the app returns is still found and activated', async () => {
    // The SDK is still posting the redeemed transaction during the first read(s).
    const refreshCustomerInfo = jest
      .fn()
      .mockResolvedValueOnce({ storeHasEntitlement: false })
      .mockResolvedValueOnce({ storeHasEntitlement: false })
      .mockResolvedValue({ storeHasEntitlement: true });
    const service = redeemService({ refreshCustomerInfo });
    await renderScreen(<Paywall service={service} activation={FAST} redeemCheck={FAST_REDEEM} />);
    await fireEvent.press(await screen.findByTestId('paywall-redeem'));
    subs.fetchSubscriptionState.mockResolvedValue(sub('active'));
    await leaveAndReturn();
    await waitFor(() => expect(mockRouter.back).toHaveBeenCalled());
    expect(refreshCustomerInfo).toHaveBeenCalledTimes(3);
    expect(screen.queryByText(PAYWALL_COPY.redeemNotFound)).toBeNull();
    expect(subs.resyncSubscription).toHaveBeenCalledTimes(1);
  });

  it('says it is checking while the redemption is re-read', async () => {
    let answer: (v: { storeHasEntitlement: boolean }) => void = () => undefined;
    const service = redeemService({
      refreshCustomerInfo: jest.fn(() => new Promise<{ storeHasEntitlement: boolean }>((r) => (answer = r))),
    });
    await renderScreen(<Paywall service={service} activation={FAST} redeemCheck={FAST_REDEEM} />);
    await fireEvent.press(await screen.findByTestId('paywall-redeem'));
    await leaveAndReturn();
    expect(await screen.findByText(PAYWALL_COPY.redeemChecking)).toBeTruthy();
    subs.fetchSubscriptionState.mockResolvedValue(sub('active'));
    await act(async () => answer({ storeHasEntitlement: true }));
    await waitFor(() => expect(mockRouter.back).toHaveBeenCalled());
  });

  it('coming back to the app without having opened redemption changes nothing', async () => {
    const service = redeemService();
    await renderScreen(<Paywall service={service} activation={FAST} />);
    await screen.findByTestId('paywall-redeem');
    await leaveAndReturn();
    expect(service.refreshCustomerInfo).not.toHaveBeenCalled();
    expect(screen.getByTestId('paywall-ready')).toBeTruthy();
  });

  it('a redemption that could not open is shown inline', async () => {
    const service = redeemService({
      presentCodeRedemption: jest.fn(async () => ({ status: 'error' as const, message: 'Could not open.' })),
    });
    await renderScreen(<Paywall service={service} activation={FAST} redeemCheck={FAST_REDEEM} />);
    await fireEvent.press(await screen.findByTestId('paywall-redeem'));
    expect(await screen.findByText('Could not open.')).toBeTruthy();
    await leaveAndReturn();
    expect(service.refreshCustomerInfo).not.toHaveBeenCalled();
  });

  it('staff never see the redeem entry', async () => {
    setRole('coach');
    await renderScreen(<Paywall service={redeemService()} />);
    expect(await screen.findByText(PAYWALL_COPY.staffTitle)).toBeTruthy();
    expect(screen.queryByTestId('paywall-redeem')).toBeNull();
  });
});

describe('paywall — who sees it', () => {
  it.each(['coach', 'admin'] as const)('%s: staff never see an offer', async (role) => {
    setRole(role);
    const service = storeService();
    await renderScreen(<Paywall service={service} />);
    expect(await screen.findByText(PAYWALL_COPY.staffTitle)).toBeTruthy();
    expect(screen.queryByText(PAYWALL_COPY.subscribe)).toBeNull();
    expect(service.getCurrentOffering).not.toHaveBeenCalled();
  });

  it('an already-active member gets Manage subscription instead of a second purchase', async () => {
    subs.fetchSubscriptionState.mockResolvedValue(sub('active'));
    await renderScreen(<Paywall service={storeService()} />);
    expect(await screen.findByText(PAYWALL_COPY.alreadyMemberTitle)).toBeTruthy();
    expect(screen.getByText('Manage subscription')).toBeTruthy();
    expect(screen.queryByText(PAYWALL_COPY.subscribe)).toBeNull();
  });

  it('the /subscribe route renders the paywall (unavailable in Jest: no RevenueCat key)', async () => {
    await renderScreen(<SubscribeScreen />);
    expect(await screen.findByTestId('paywall-unavailable')).toBeTruthy();
  });
});

describe('paywall — iPad', () => {
  afterEach(() => jest.restoreAllMocks());

  it.each([820, 1024])('keeps the plans and disclosures in a centred 640 column at %ipt', async (width) => {
    jest.spyOn(Dimensions, 'get').mockReturnValue({ width, height: 1366, scale: 2, fontScale: 1 });
    await renderScreen(<Paywall service={storeService()} />);
    expect(await screen.findByText('$9.99 / month')).toBeTruthy();
    const column = StyleSheet.flatten(screen.getByTestId('paywall-scroll').props.contentContainerStyle);
    expect(column.maxWidth).toBe(CONTENT_MAX_WIDTH);
    expect(column.alignSelf).toBe('center');
    expect(column.paddingHorizontal).toBe(24);
    // The page background stays full-bleed.
    expect(StyleSheet.flatten(screen.getByTestId('paywall').props.style).maxWidth).toBeUndefined();
  });
});
