/**
 * Jest stand-in for the RevenueCat native module (picked up automatically for the node module:
 * it sits next to node_modules). The real package touches `NativeModules` at import, which does
 * not exist under Jest. Every method is a `jest.fn` so a test can script the store; defaults
 * describe an empty, anonymous customer.
 *
 * The app never imports this package directly — only src/services/purchases/purchasesModule
 * does, lazily — so most suites never load it at all.
 */

const emptyCustomerInfo = {
  entitlements: { active: {}, all: {} },
  activeSubscriptions: [],
  managementURL: null,
  originalAppUserId: '$RCAnonymousID:mock',
};

const Purchases = {
  configure: jest.fn(),
  setLogLevel: jest.fn(() => Promise.resolve()),
  isConfigured: jest.fn(() => Promise.resolve(true)),
  isAnonymous: jest.fn(() => Promise.resolve(false)),
  getAppUserID: jest.fn(() => Promise.resolve('$RCAnonymousID:mock')),
  logIn: jest.fn(() => Promise.resolve({ customerInfo: emptyCustomerInfo, created: false })),
  logOut: jest.fn(() => Promise.resolve(emptyCustomerInfo)),
  getOfferings: jest.fn(() => Promise.resolve({ current: null, all: {} })),
  purchasePackage: jest.fn(() =>
    Promise.resolve({ customerInfo: emptyCustomerInfo, productIdentifier: 'mock' }),
  ),
  restorePurchases: jest.fn(() => Promise.resolve(emptyCustomerInfo)),
  getCustomerInfo: jest.fn(() => Promise.resolve(emptyCustomerInfo)),
  showManageSubscriptions: jest.fn(() => Promise.resolve()),
  presentCodeRedemptionSheet: jest.fn(() => Promise.resolve()),
  invalidateCustomerInfoCache: jest.fn(() => Promise.resolve()),
  checkTrialOrIntroductoryPriceEligibility: jest.fn(() => Promise.resolve({})),
  LOG_LEVEL: { VERBOSE: 'VERBOSE', DEBUG: 'DEBUG', INFO: 'INFO', WARN: 'WARN', ERROR: 'ERROR' },
  PURCHASES_ERROR_CODE: { UNKNOWN_ERROR: '0', PURCHASE_CANCELLED_ERROR: '1', PAYMENT_PENDING_ERROR: '20' },
};

export const LOG_LEVEL = Purchases.LOG_LEVEL;
export const PURCHASES_ERROR_CODE = Purchases.PURCHASES_ERROR_CODE;
export const PACKAGE_TYPE = {
  UNKNOWN: 'UNKNOWN',
  CUSTOM: 'CUSTOM',
  LIFETIME: 'LIFETIME',
  ANNUAL: 'ANNUAL',
  SIX_MONTH: 'SIX_MONTH',
  THREE_MONTH: 'THREE_MONTH',
  TWO_MONTH: 'TWO_MONTH',
  MONTHLY: 'MONTHLY',
  WEEKLY: 'WEEKLY',
};

export default Purchases;
