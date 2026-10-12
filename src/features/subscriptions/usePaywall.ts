import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, type AppStateStatus } from 'react-native';

import type { PaywallOffering, PurchasesService } from '../../services/purchases/types';
import { pollUntilActivated } from './activation';
import { fetchSubscriptionState } from './api';
import { PAYWALL_COPY } from './paywallCopy';
import { SUBSCRIPTION_STATE_QUERY_KEY } from './useSubscriptionState';

export const PAYWALL_OFFERING_QUERY_KEY = ['purchases', 'offering'] as const;

export type PaywallPhase =
  | 'loading'
  /** No key / no store / no offering: a neutral message and nothing to tap through to. */
  | 'unavailable'
  | 'error'
  | 'ready'
  /** Store charged; polling the server until the webhook flips the subscription. */
  | 'activating'
  /** Polling timed out: the webhook has not landed yet. */
  | 'pending';

export type PaywallNotice = { tone: 'danger' | 'info'; text: string };

export type UsePaywallOptions = {
  service: PurchasesService;
  /** Called once the SERVER reports the membership active. */
  onActivated: () => void;
  activation?: { intervalMs?: number; timeoutMs?: number };
};

type Flow = 'browse' | 'activating' | 'pending' | 'unavailable';

/** What the member did before the server poll: buy/restore in the app, or redeem a store code. */
export type ActivationSource = 'purchase' | 'redeem';

/**
 * The paywall's state machine. The store sheet is the only thing the client drives; whether the
 * member now has access is always read back from `get_subscription_state` (via the shared
 * react-query key), never inferred from RevenueCat's `customerInfo`.
 */
export function usePaywall({ service, onActivated, activation }: UsePaywallOptions) {
  const queryClient = useQueryClient();
  const offeringQuery = useQuery<PaywallOffering | null>({
    queryKey: PAYWALL_OFFERING_QUERY_KEY,
    queryFn: () => service.getCurrentOffering(),
    enabled: service.available,
    retry: false,
    staleTime: 5 * 60_000,
  });
  const [flow, setFlow] = useState<Flow>('browse');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [busy, setBusy] = useState<'purchase' | 'restore' | 'redeem' | null>(null);
  const [notice, setNotice] = useState<PaywallNotice | null>(null);
  const [source, setSource] = useState<ActivationSource>('purchase');
  const mounted = useRef(true);
  /** Set once the store's redemption UI opened; cleared when the app comes back to the front. */
  const awaitingRedeem = useRef(false);
  const appState = useRef<AppStateStatus>(AppState.currentState);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const offering = offeringQuery.data ?? null;
  const packages = offering?.packages ?? [];
  const selected = packages.find((p) => p.identifier === selectedId) ?? packages[0] ?? null;

  let phase: PaywallPhase;
  if (!service.available || flow === 'unavailable') phase = 'unavailable';
  else if (flow === 'activating' || flow === 'pending') phase = flow;
  else if (offeringQuery.isLoading) phase = 'loading';
  else if (offeringQuery.isError) phase = 'error';
  else if (packages.length === 0) phase = 'unavailable';
  else phase = 'ready';

  const activate = useCallback(async (from: ActivationSource = 'purchase') => {
    setSource(from);
    setFlow('activating');
    setNotice(null);
    await queryClient.invalidateQueries({ queryKey: SUBSCRIPTION_STATE_QUERY_KEY });
    const info = await pollUntilActivated({
      fetchState: () =>
        queryClient.fetchQuery({
          queryKey: SUBSCRIPTION_STATE_QUERY_KEY,
          queryFn: fetchSubscriptionState,
          staleTime: 0,
        }),
      intervalMs: activation?.intervalMs,
      timeoutMs: activation?.timeoutMs,
      isCancelled: () => !mounted.current,
    });
    if (!mounted.current) return;
    if (info) onActivated();
    else setFlow('pending');
  }, [queryClient, activation?.intervalMs, activation?.timeoutMs, onActivated]);

  const subscribe = useCallback(async () => {
    if (!selected || busy) return;
    setBusy('purchase');
    setNotice(null);
    const result = await service.purchasePackage(selected.identifier);
    if (!mounted.current) return;
    setBusy(null);
    switch (result.status) {
      case 'purchased':
        await activate();
        return;
      case 'cancelled':
        return;
      case 'pending':
        setNotice({ tone: 'info', text: PAYWALL_COPY.paymentPending });
        return;
      case 'unavailable':
        setFlow('unavailable');
        return;
      case 'error':
        setNotice({ tone: 'danger', text: result.message });
    }
  }, [activate, busy, selected, service]);

  const restore = useCallback(async () => {
    if (busy) return;
    setBusy('restore');
    setNotice(null);
    const result = await service.restorePurchases();
    if (!mounted.current) return;
    setBusy(null);
    if (result.status === 'restored') {
      if (result.storeHasEntitlement) await activate();
      else setNotice({ tone: 'info', text: PAYWALL_COPY.nothingToRestore });
    } else if (result.status === 'unavailable') {
      setFlow('unavailable');
    } else {
      setNotice({ tone: 'danger', text: result.message });
    }
  }, [activate, busy, service]);

  /**
   * The member is back from the store's redemption UI. RevenueCat is re-read first (its cache
   * predates the code); only when the store now holds the entitlement does the same server poll
   * as a purchase start, so dismissing the sheet does not look like "activating".
   */
  const afterRedeem = useCallback(async () => {
    const { storeHasEntitlement } = await service.refreshCustomerInfo();
    if (!mounted.current) return;
    if (storeHasEntitlement) await activate('redeem');
    else setNotice({ tone: 'info', text: PAYWALL_COPY.redeemNotFound });
  }, [activate, service]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (next) => {
      const previous = appState.current;
      appState.current = next;
      if (next === 'active' && previous !== 'active' && awaitingRedeem.current) {
        awaitingRedeem.current = false;
        void afterRedeem();
      }
    });
    return () => subscription.remove();
  }, [afterRedeem]);

  const redeem = useCallback(
    async (code?: string) => {
      if (busy || !service.redeemMethod) return;
      setBusy('redeem');
      setNotice(null);
      const result = await service.presentCodeRedemption(code);
      if (!mounted.current) return;
      setBusy(null);
      if (result.status === 'presented') awaitingRedeem.current = true;
      else if (result.status === 'error') setNotice({ tone: 'danger', text: result.message });
    },
    [busy, service],
  );

  return {
    phase,
    offering,
    selected,
    select: setSelectedId,
    busy,
    notice,
    subscribe,
    restore,
    /** Where codes are redeemed in this build; null hides the entry. */
    redeemMethod: service.redeemMethod,
    redeem,
    /** Whether the current activating / pending wait follows a purchase or a redeemed code. */
    activationSource: source,
    reload: () => offeringQuery.refetch(),
    checkAgain: () => activate(source),
  };
}
