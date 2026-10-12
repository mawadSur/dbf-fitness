import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { Linking } from 'react-native';

import SubscribeScreen from '../../../app/subscribe';
import { TERMS_URL } from '../../config/legal';
import * as subApi from '../../features/subscriptions/api';
import { PAYWALL_COPY } from '../../features/subscriptions/paywallCopy';
import { createMockPurchasesService } from '../../services/purchases/mockPurchasesService';
import type { PaywallOffering, PurchasesService } from '../../services/purchases/types';
import { supabase } from '../../services/supabase/client';
import { ThemeProvider } from '../../theme/ThemeProvider';
import { Paywall } from './Paywall';

const mockRouter = { push: jest.fn(), back: jest.fn(), replace: jest.fn(), canGoBack: jest.fn(() => true) };
jest.mock('expo-router', () => ({ useRouter: () => mockRouter }));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('../../services/supabase/client', () => ({
  supabase: { auth: { getSession: jest.fn() }, from: jest.fn() },
}));
jest.mock('../../features/subscriptions/api', () => ({ fetchSubscriptionState: jest.fn() }));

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
    { identifier: '$rc_monthly', productId: 'm', title: 'Monthly', priceString: '$9.99', period: 'P1M', packageType: 'MONTHLY' },
    { identifier: '$rc_annual', productId: 'a', title: 'Annual', priceString: '$79.99', period: 'P1Y', packageType: 'ANNUAL' },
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

    subs.fetchSubscriptionState.mockResolvedValue(sub('active'));
    await fireEvent.press(screen.getByText(PAYWALL_COPY.checkAgain));
    await waitFor(() => expect(mockRouter.back).toHaveBeenCalled());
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
