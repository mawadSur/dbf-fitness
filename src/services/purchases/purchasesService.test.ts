import Purchases from 'react-native-purchases';
import { Platform } from 'react-native';

import {
  canManageSubscription,
  createPurchasesService,
  getPurchasesService,
  setPurchasesServiceForTests,
  shouldUseRealPurchases,
  storeSubscriptionsUrl,
} from './index';
import { createMockPurchasesService } from './mockPurchasesService';
import { createRealPurchasesService, IDENTITY_ERROR } from './realPurchasesService';

// `react-native-purchases` resolves to the repo-root __mocks__ stand-in.
const sdk = Purchases as unknown as Record<string, jest.Mock>;

const ENV_KEYS = [
  'EXPO_PUBLIC_REVENUECAT_IOS_API_KEY',
  'EXPO_PUBLIC_REVENUECAT_ANDROID_API_KEY',
  'EXPO_PUBLIC_REVENUECAT_ENTITLEMENT',
] as const;
const OLD_ENV = Object.fromEntries(ENV_KEYS.map((k) => [k, process.env[k]]));
const OLD_OS = Platform.OS;

afterEach(() => {
  for (const key of ENV_KEYS) {
    if (OLD_ENV[key] === undefined) delete process.env[key];
    else process.env[key] = OLD_ENV[key];
  }
  Platform.OS = OLD_OS;
  setPurchasesServiceForTests(null);
  jest.clearAllMocks();
});

const monthly = {
  identifier: '$rc_monthly',
  packageType: 'MONTHLY',
  product: { identifier: 'dbf_member_monthly', title: 'Membership', priceString: '$9.99', subscriptionPeriod: 'P1M' },
};

function offeringsWith(...packages: unknown[]) {
  return { current: { identifier: 'default', availablePackages: packages }, all: {} };
}

const real = () => createRealPurchasesService({ apiKey: 'appl_test', entitlement: 'member' });

const USER = 'user-1';

/** A real adapter whose RevenueCat identity is already the signed-in Supabase user. */
async function signedIn() {
  sdk.getAppUserID.mockResolvedValue(USER);
  const service = real();
  await service.logIn(USER);
  return service;
}

beforeEach(() => {
  sdk.logIn.mockImplementation(() => Promise.resolve({ customerInfo: {}, created: false }));
  sdk.getAppUserID.mockResolvedValue('$RCAnonymousID:mock');
});

describe('shouldUseRealPurchases matrix', () => {
  it.each([
    ['appl_x', 'ios', true],
    ['goog_x', 'android', true],
    ['appl_x', 'web', false],
    [null, 'ios', false],
    [null, 'android', false],
  ])('key=%s os=%s -> real=%s', (apiKey, os, expected) => {
    expect(shouldUseRealPurchases({ apiKey, os })).toBe(expected);
  });
});

describe('createPurchasesService', () => {
  it('is the unavailable mock with no key (the Jest / web / keyless-dev default)', () => {
    for (const key of ENV_KEYS) delete process.env[key];
    const service = createPurchasesService();
    expect(service.isMock).toBe(true);
    expect(service.available).toBe(false);
  });

  it('treats an unfilled REPLACE_ template as no key', () => {
    Platform.OS = 'ios';
    process.env.EXPO_PUBLIC_REVENUECAT_IOS_API_KEY = 'REPLACE_WITH_RC_IOS_KEY';
    expect(createPurchasesService().isMock).toBe(true);
  });

  it('selects RevenueCat with the platform key on iOS / Android only', () => {
    process.env.EXPO_PUBLIC_REVENUECAT_IOS_API_KEY = 'appl_test';
    Platform.OS = 'ios';
    expect(createPurchasesService().isMock).toBe(false);
    Platform.OS = 'android';
    expect(createPurchasesService().isMock).toBe(true);
    Platform.OS = 'web';
    expect(createPurchasesService().isMock).toBe(true);
  });

  it('getPurchasesService is a process-wide singleton', () => {
    expect(getPurchasesService()).toBe(getPurchasesService());
  });
});

describe('mock (unavailable) service', () => {
  it('sells nothing, restores nothing and never throws', async () => {
    const service = createMockPurchasesService();
    service.configure();
    await expect(service.logIn('u1')).resolves.toBeUndefined();
    await expect(service.logOut()).resolves.toBeUndefined();
    await expect(service.getCurrentOffering()).resolves.toBeNull();
    await expect(service.purchasePackage('$rc_monthly')).resolves.toEqual({ status: 'unavailable' });
    await expect(service.restorePurchases()).resolves.toEqual({ status: 'unavailable' });
    await expect(service.getManagementUrl()).resolves.toBeNull();
    expect(service.redeemMethod).toBeNull();
    await expect(service.presentCodeRedemption('ABCD1234')).resolves.toEqual({ status: 'unavailable' });
    await expect(service.refreshCustomerInfo()).resolves.toEqual({ storeHasEntitlement: false });
  });
});

describe('real RevenueCat service', () => {
  it('configures once with the public key, however often it is asked', () => {
    const service = real();
    service.configure();
    service.configure();
    expect(sdk.configure).toHaveBeenCalledTimes(1);
    expect(sdk.configure).toHaveBeenCalledWith({ apiKey: 'appl_test' });
  });

  it('logs in with the Supabase user id and serialises logOut behind it', async () => {
    const order: string[] = [];
    sdk.logIn.mockImplementation(async (id: string) => {
      await new Promise((r) => setTimeout(r, 5));
      order.push(`in:${id}`);
    });
    sdk.logOut.mockImplementation(async () => {
      order.push('out');
    });
    const service = real();
    void service.logIn('user-1');
    await service.logOut();
    expect(order).toEqual(['in:user-1', 'out']);
  });

  it('skips logOut for an anonymous customer (an SDK error otherwise)', async () => {
    sdk.isAnonymous.mockResolvedValueOnce(true);
    await real().logOut();
    expect(sdk.logOut).not.toHaveBeenCalled();
  });

  it('never throws from identity calls', async () => {
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    sdk.logIn.mockRejectedValueOnce(new Error('offline'));
    await expect(real().logIn('u1')).resolves.toBeUndefined();
  });

  it('maps the current offering to store-localized plans', async () => {
    sdk.getOfferings.mockResolvedValueOnce(offeringsWith(monthly));
    await expect(real().getCurrentOffering()).resolves.toEqual({
      identifier: 'default',
      packages: [
        {
          identifier: '$rc_monthly',
          productId: 'dbf_member_monthly',
          title: 'Membership',
          priceString: '$9.99',
          period: 'P1M',
          packageType: 'MONTHLY',
          introOffer: null,
        },
      ],
    });
  });

  it('returns null when no offering is configured', async () => {
    sdk.getOfferings.mockResolvedValueOnce({ current: null, all: {} });
    await expect(real().getCurrentOffering()).resolves.toBeNull();
  });

  it('purchases the SDK package object behind the identifier', async () => {
    sdk.getOfferings.mockResolvedValue(offeringsWith(monthly));
    const service = await signedIn();
    await service.getCurrentOffering();
    await expect(service.purchasePackage('$rc_monthly')).resolves.toEqual({ status: 'purchased' });
    expect(sdk.purchasePackage).toHaveBeenCalledWith(monthly);
  });

  it.each([
    [{ code: '1', userCancelled: true }, { status: 'cancelled' }],
    [{ code: '20' }, { status: 'pending' }],
  ])('maps store error %j', async (error, outcome) => {
    sdk.getOfferings.mockResolvedValue(offeringsWith(monthly));
    sdk.purchasePackage.mockRejectedValueOnce(error);
    await expect((await signedIn()).purchasePackage('$rc_monthly')).resolves.toEqual(outcome);
  });

  it('turns any other failure into a not-charged message', async () => {
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    sdk.getOfferings.mockResolvedValue(offeringsWith(monthly));
    sdk.purchasePackage.mockRejectedValueOnce({ code: '2', message: 'store problem' });
    const result = await (await signedIn()).purchasePackage('$rc_monthly');
    expect(result).toEqual({ status: 'error', message: expect.stringMatching(/not been charged/) });
  });

  it('restore reports whether the store holds the entitlement (a hint only)', async () => {
    const service = await signedIn();
    sdk.restorePurchases.mockResolvedValueOnce({ entitlements: { active: { member: {} } } });
    await expect(service.restorePurchases()).resolves.toEqual({ status: 'restored', storeHasEntitlement: true });
    sdk.restorePurchases.mockResolvedValueOnce({ entitlements: { active: {} } });
    await expect(service.restorePurchases()).resolves.toEqual({ status: 'restored', storeHasEntitlement: false });
  });

  describe('identity check before buying', () => {
    beforeEach(() => {
      jest.spyOn(console, 'warn').mockImplementation(() => undefined);
      sdk.getOfferings.mockResolvedValue(offeringsWith(monthly));
    });

    it('retries a logIn that failed at app start, then buys as the member', async () => {
      sdk.logIn.mockRejectedValueOnce(new Error('offline'));
      const service = real();
      await service.logIn(USER);
      // The first logIn failed: RevenueCat is still anonymous until the retry succeeds.
      sdk.getAppUserID.mockResolvedValueOnce('$RCAnonymousID:mock').mockResolvedValue(USER);
      await expect(service.purchasePackage('$rc_monthly')).resolves.toEqual({ status: 'purchased' });
      expect(sdk.logIn).toHaveBeenCalledTimes(2);
      expect(sdk.purchasePackage).toHaveBeenCalledTimes(1);
    });

    it('refuses to buy as an anonymous RevenueCat user when the retry fails too', async () => {
      sdk.logIn.mockRejectedValue(new Error('offline'));
      const service = real();
      await service.logIn(USER);
      await expect(service.purchasePackage('$rc_monthly')).resolves.toEqual({ status: 'error', message: IDENTITY_ERROR });
      await expect(service.restorePurchases()).resolves.toEqual({ status: 'error', message: IDENTITY_ERROR });
      expect(sdk.purchasePackage).not.toHaveBeenCalled();
      expect(sdk.restorePurchases).not.toHaveBeenCalled();
    });

    it('refuses when logIn "succeeds" but RevenueCat reports another id', async () => {
      sdk.getAppUserID.mockResolvedValue('someone-else');
      const service = real();
      await service.logIn(USER);
      await expect(service.purchasePackage('$rc_monthly')).resolves.toEqual({ status: 'error', message: IDENTITY_ERROR });
      expect(sdk.purchasePackage).not.toHaveBeenCalled();
    });

    it('refuses after sign-out (nobody to credit)', async () => {
      const service = await signedIn();
      await service.logOut();
      await expect(service.purchasePackage('$rc_monthly')).resolves.toEqual({ status: 'error', message: IDENTITY_ERROR });
      expect(sdk.purchasePackage).not.toHaveBeenCalled();
    });
  });

  it('reads managementURL and swallows failures', async () => {
    sdk.getCustomerInfo.mockResolvedValueOnce({ managementURL: 'https://manage.example' });
    await expect(real().getManagementUrl()).resolves.toBe('https://manage.example');
    sdk.getCustomerInfo.mockRejectedValueOnce(new Error('offline'));
    await expect(real().getManagementUrl()).resolves.toBeNull();
  });
});

describe('store subscriptions page', () => {
  it('has a page per store and none on web', () => {
    expect(storeSubscriptionsUrl('ios')).toBe('https://apps.apple.com/account/subscriptions');
    expect(storeSubscriptionsUrl('android')).toBe('https://play.google.com/store/account/subscriptions');
    expect(storeSubscriptionsUrl('web')).toBeNull();
    expect(canManageSubscription('web')).toBe(false);
    expect(canManageSubscription('ios')).toBe(true);
  });
});
