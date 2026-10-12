/**
 * iOS / Android resolution. Lazy and guarded: a binary built before the native module was added
 * (or an Expo Go session) must degrade to "unavailable", never crash at import.
 */
export type PurchasesModule = typeof import('react-native-purchases');

let cached: PurchasesModule | null | undefined;

export function loadPurchasesModule(): PurchasesModule | null {
  if (cached !== undefined) return cached;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    cached = require('react-native-purchases') as PurchasesModule;
  } catch {
    cached = null;
  }
  return cached;
}
