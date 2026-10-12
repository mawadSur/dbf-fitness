import { useEffect } from 'react';

import { getPurchasesService, type PurchasesService } from '../../services/purchases';

/**
 * Keeps RevenueCat's `app_user_id` equal to the Supabase auth user id, which is what the
 * `revenuecat-webhook` Edge Function writes `public.subscriptions` against.
 *
 * Mounted from `SessionEffects`, which only exists while signed in: a new user id logs in, and
 * the cleanup (sign-out unmounts it, an account switch changes the id) logs out, so a purchase
 * on a shared phone is never attributed to the previous member. The adapter serialises the two
 * calls and never throws.
 */
export function usePurchasesIdentity(
  userId: string | null,
  service: PurchasesService = getPurchasesService(),
) {
  useEffect(() => {
    if (!userId) return;
    void service.logIn(userId);
    return () => {
      void service.logOut();
    };
  }, [service, userId]);
}
