import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, type AppStateStatus } from 'react-native';

import type { PaywallOffering, PurchasesService } from '../../services/purchases/types';
import { isActivated, pollUntilActivated } from './activation';
import { fetchSubscriptionState, resyncSubscription } from './api';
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
  /** Waits between re-reads of customerInfo after a redemption (tests shorten it). */
  redeemCheck?: { delaysMs?: readonly number[] };
};

/**
 * After the store's redemption UI, customerInfo is re-read now and after each of these waits
 * (about 10 s in all). The SDK posts the redeemed transaction to RevenueCat when the app comes
 * back, at the same moment as the first read, so one read alone often sees the old state.
 */
export const REDEEM_CHECK_DELAYS_MS: readonly number[] = [1_000, 2_000, 3_000, 4_000];

/**
 * When to ask the server to re-read RevenueCat itself (`revenuecat-sync`) during activation:
 * `now` when the store already holds the entitlement (restore, redeem: the purchase may have been
 * made as an anonymous RevenueCat user, whose webhook was ignored); `on_timeout` after a purchase,
 * whose webhook is the normal path (so the ledger does not get a second row for every purchase).
 */
type Resync = 'now' | 'on_timeout';

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

type Flow = 'browse' | 'activating' | 'pending' | 'unavailable';

/** What the member did before the server poll: buy/restore in the app, or redeem a store code. */
export type ActivationSource = 'purchase' | 'redeem';

/**
 * The paywall's state machine. The store sheet is the only thing the client drives; whether the
 * member now has access is always read back from `get_subscription_state` (via the shared
 * react-query key), never inferred from RevenueCat's `customerInfo`.
 */
export function usePaywall({ service, onActivated, activation, redeemCheck }: UsePaywallOptions) {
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

  const activate = useCallback(async (from: ActivationSource, resync: Resync) => {
    setSource(from);
    setFlow('activating');
    setNotice(null);
    const fetchState = () =>
      queryClient.fetchQuery({
        queryKey: SUBSCRIPTION_STATE_QUERY_KEY,
        queryFn: fetchSubscriptionState,
        staleTime: 0,
      });
    // resyncSubscription never throws; the catch only keeps a broken resync from stopping the poll.
    const resyncNow = () => resyncSubscription().catch(() => undefined);
    if (resync === 'now') await resyncNow();
    await queryClient.invalidateQueries({ queryKey: SUBSCRIPTION_STATE_QUERY_KEY });
    let info = await pollUntilActivated({
      fetchState,
      intervalMs: activation?.intervalMs,
      timeoutMs: activation?.timeoutMs,
      isCancelled: () => !mounted.current,
    });
    if (!info && resync === 'on_timeout' && mounted.current) {
      // The webhook has not landed: maybe it never will (e.g. the store had the subscription
      // already, under an anonymous RevenueCat id). One server re-read, then one last look.
      await resyncNow();
      info = await fetchState().then((state) => (isActivated(state) ? state : null), () => null);
    }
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
        await activate('purchase', 'on_timeout');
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
      // The store has it but the server may never have heard (a purchase or code redeemed before
      // sign-in sends no webhook for this member, and a restore sends none at all): re-read now.
      if (result.storeHasEntitlement) await activate('purchase', 'now');
      else setNotice({ tone: 'info', text: PAYWALL_COPY.nothingToRestore });
    } else if (result.status === 'unavailable') {
      setFlow('unavailable');
    } else {
      setNotice({ tone: 'danger', text: result.message });
    }
  }, [activate, busy, service]);

  /**
   * The member is back from the store's redemption UI. RevenueCat is re-read (its cache predates
   * the code), now and again for a few seconds, because the SDK is still posting the redeemed
   * transaction while the first read runs. Only when the store holds the entitlement does the
   * server poll start, so dismissing the sheet does not look like "activating".
   */
  const afterRedeem = useCallback(async () => {
    setBusy('redeem');
    setNotice({ tone: 'info', text: PAYWALL_COPY.redeemChecking });
    let found = false;
    for (const wait of [0, ...(redeemCheck?.delaysMs ?? REDEEM_CHECK_DELAYS_MS)]) {
      if (wait > 0) await sleep(wait);
      if (!mounted.current) return;
      found = (await service.refreshCustomerInfo()).storeHasEntitlement;
      if (!mounted.current) return;
      if (found) break;
    }
    setBusy(null);
    if (found) await activate('redeem', 'now');
    else setNotice({ tone: 'info', text: PAYWALL_COPY.redeemNotFound });
  }, [activate, redeemCheck?.delaysMs, service]);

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
    /** The member asked: re-read RevenueCat on the server too, whatever led here. */
    checkAgain: () => activate(source, 'now'),
  };
}
