/**
 * Holds the root layout's "signed in" verdict while an auth screen finishes a multi-step flow.
 *
 * The root layout routes declaratively on `!!session` (`Stack.Protected`), so the moment a
 * session appears the `(auth)` group is guarded away and the router jumps to the app. That is
 * right for a plain sign-in, and wrong for two flows that create the session HALFWAY through:
 *
 *  - password reset: `verifyOtp({ type: 'recovery' })` signs the user in BEFORE the new password
 *    is saved, so routing on the session would land them in the app with their old (forgotten)
 *    password still set and the reset form gone;
 *  - email confirmation / sign-up: the session arrives before the terms + age attestation has
 *    been recorded, so `TermsGate` would flash its re-prompt over a user who just ticked both boxes.
 *
 * While a hold is active the root layout treats the user as still signed out (the `(auth)`
 * screen stays mounted, `TermsGate` and the per-session effects stay off). The screen releases
 * the hold once its flow is complete — or signs the half-made session out if it is abandoned.
 *
 * Module state rather than context: the holder (an `(auth)` screen) and the reader (the root
 * layout) are far apart in the tree, and there is only ever one flow in progress per process.
 */
import { useSyncExternalStore } from 'react';

let held = false;
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

/** Keep routing on the signed-out side until {@link releaseAuthRouting}. */
export function holdAuthRouting(): void {
  if (held) return;
  held = true;
  emit();
}

/** Let the root layout route on the real session again. Safe to call when nothing is held. */
export function releaseAuthRouting(): void {
  if (!held) return;
  held = false;
  emit();
}

export function isAuthRoutingHeld(): boolean {
  return held;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** For the root layout: re-renders when a hold starts or ends. */
export function useAuthRoutingHeld(): boolean {
  return useSyncExternalStore(subscribe, isAuthRoutingHeld, isAuthRoutingHeld);
}
