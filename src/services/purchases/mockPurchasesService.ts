import type { PurchasesService } from './types';

/**
 * The "in-app purchase is not available in this build" stand-in: web, Jest, and any build
 * without a RevenueCat key. It sells nothing and logs nothing — the paywall reads `available`
 * and shows a neutral message instead of a Subscribe button (and never an external link).
 */
export function createMockPurchasesService(): PurchasesService {
  return {
    isMock: true,
    available: false,
    configure() {},
    async logIn() {},
    async logOut() {},
    async getCurrentOffering() {
      return null;
    },
    async purchasePackage() {
      return { status: 'unavailable' };
    },
    async restorePurchases() {
      return { status: 'unavailable' };
    },
    async getManagementUrl() {
      return null;
    },
    redeemMethod: null,
    async presentCodeRedemption() {
      return { status: 'unavailable' };
    },
    async refreshCustomerInfo() {
      return { storeHasEntitlement: false };
    },
  };
}
