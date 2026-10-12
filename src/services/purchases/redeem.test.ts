import Purchases from 'react-native-purchases';
import { Linking, Platform } from 'react-native';

import { PLAY_REDEEM_URL, playRedeemUrl, redeemMethodFor } from './index';
import { createRealPurchasesService, IDENTITY_ERROR } from './realPurchasesService';

// `react-native-purchases` resolves to the repo-root __mocks__ stand-in.
const sdk = Purchases as unknown as Record<string, jest.Mock>;
const OLD_OS = Platform.OS;
const USER = 'user-1';

const real = () => createRealPurchasesService({ apiKey: 'appl_test', entitlement: 'member' });

async function signedIn() {
  sdk.getAppUserID.mockResolvedValue(USER);
  const service = real();
  await service.logIn(USER);
  return service;
}

const monthlyWithIntro = {
  identifier: '$rc_monthly',
  packageType: 'MONTHLY',
  product: {
    identifier: 'dbf_member_monthly_999',
    title: 'Membership',
    priceString: '$9.99',
    subscriptionPeriod: 'P1M',
    introPrice: { price: 0, priceString: '$0.00', cycles: 1, period: 'P1M', periodUnit: 'MONTH', periodNumberOfUnits: 1 },
  },
};
const offerings = { current: { identifier: 'default', availablePackages: [monthlyWithIntro] }, all: {} };
const FREE_MONTH = { priceString: '$0.00', price: 0, period: 'P1M', cycles: 1 };

beforeEach(() => {
  sdk.logIn.mockImplementation(() => Promise.resolve({ customerInfo: {}, created: false }));
  sdk.getAppUserID.mockResolvedValue('$RCAnonymousID:mock');
});

const spies: jest.SpyInstance[] = [];
const quietWarn = () => spies.push(jest.spyOn(console, 'warn').mockImplementation(() => undefined));

afterEach(() => {
  Platform.OS = OLD_OS;
  // Not jest.restoreAllMocks(): under Jest 29 that also wipes the SDK stand-in's default impls.
  while (spies.length) spies.pop()?.mockRestore();
  jest.clearAllMocks();
});

describe('redeem helpers', () => {
  it('maps each platform to its store redemption UI', () => {
    expect(redeemMethodFor('ios')).toBe('sheet');
    expect(redeemMethodFor('android')).toBe('play_store');
    expect(redeemMethodFor('web')).toBeNull();
  });

  it('prefills the Play redeem page only with something shaped like a code', () => {
    expect(playRedeemUrl('AB12 CD34 EF56')).toBe(`${PLAY_REDEEM_URL}?code=AB12CD34EF56`);
    expect(playRedeemUrl('')).toBe(PLAY_REDEEM_URL);
    expect(playRedeemUrl(undefined)).toBe(PLAY_REDEEM_URL);
    expect(playRedeemUrl('abc')).toBe(PLAY_REDEEM_URL);
    expect(playRedeemUrl('x&y=1')).toBe(PLAY_REDEEM_URL);
    expect(playRedeemUrl('A'.repeat(65))).toBe(PLAY_REDEEM_URL);
  });
});

describe('real service — code redemption', () => {
  it('iOS: presents the App Store offer-code sheet as the signed-in member', async () => {
    Platform.OS = 'ios';
    const service = await signedIn();
    expect(service.redeemMethod).toBe('sheet');
    await expect(service.presentCodeRedemption()).resolves.toEqual({ status: 'presented' });
    expect(sdk.presentCodeRedemptionSheet).toHaveBeenCalledTimes(1);
  });

  it('Android: opens Google Play redeem with the typed code, or the bare page', async () => {
    Platform.OS = 'android';
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
    spies.push(open);
    const service = await signedIn();
    expect(service.redeemMethod).toBe('play_store');
    await expect(service.presentCodeRedemption(' LEGACY1234 ')).resolves.toEqual({ status: 'presented' });
    expect(open).toHaveBeenLastCalledWith(`${PLAY_REDEEM_URL}?code=LEGACY1234`);
    await service.presentCodeRedemption();
    expect(open).toHaveBeenLastCalledWith(PLAY_REDEEM_URL);
    expect(sdk.presentCodeRedemptionSheet).not.toHaveBeenCalled();
  });

  it('web: nowhere to redeem', async () => {
    Platform.OS = 'web';
    const service = await signedIn();
    expect(service.redeemMethod).toBeNull();
    await expect(service.presentCodeRedemption()).resolves.toEqual({ status: 'unavailable' });
  });

  it('refuses to redeem as an anonymous RevenueCat user (the webhook could not credit it)', async () => {
    Platform.OS = 'ios';
    quietWarn();
    sdk.logIn.mockRejectedValue(new Error('offline'));
    const service = real();
    await service.logIn(USER);
    await expect(service.presentCodeRedemption()).resolves.toEqual({ status: 'error', message: IDENTITY_ERROR });
    expect(sdk.presentCodeRedemptionSheet).not.toHaveBeenCalled();
  });

  it('a failing sheet is an error message, never a throw', async () => {
    Platform.OS = 'ios';
    quietWarn();
    sdk.presentCodeRedemptionSheet.mockRejectedValueOnce(new Error('no sheet'));
    const result = await (await signedIn()).presentCodeRedemption();
    expect(result).toEqual({ status: 'error', message: expect.stringMatching(/could not be opened/) });
  });

  it('refreshCustomerInfo bypasses the cache and reports the entitlement hint', async () => {
    const service = real();
    sdk.getCustomerInfo.mockResolvedValueOnce({ entitlements: { active: { member: {} } } });
    await expect(service.refreshCustomerInfo()).resolves.toEqual({ storeHasEntitlement: true });
    expect(sdk.invalidateCustomerInfoCache).toHaveBeenCalled();
    sdk.getCustomerInfo.mockRejectedValueOnce(new Error('offline'));
    await expect(service.refreshCustomerInfo()).resolves.toEqual({ storeHasEntitlement: false });
  });
});

describe('real service — introductory offer on the package', () => {
  it('iOS: shown only when StoreKit says this customer is eligible', async () => {
    Platform.OS = 'ios';
    sdk.getOfferings.mockResolvedValue(offerings);
    sdk.checkTrialOrIntroductoryPriceEligibility.mockResolvedValueOnce({ dbf_member_monthly_999: { status: 2 } });
    const eligible = await real().getCurrentOffering();
    expect(eligible?.packages[0].introOffer).toEqual(FREE_MONTH);
    expect(sdk.checkTrialOrIntroductoryPriceEligibility).toHaveBeenCalledWith(['dbf_member_monthly_999']);

    // INELIGIBLE (1) and UNKNOWN (0) both show the regular price only.
    for (const status of [1, 0]) {
      sdk.checkTrialOrIntroductoryPriceEligibility.mockResolvedValueOnce({ dbf_member_monthly_999: { status } });
      const offering = await real().getCurrentOffering();
      expect(offering?.packages[0].introOffer).toBeNull();
    }
  });

  it('iOS: a failed eligibility check hides the offer instead of guessing', async () => {
    Platform.OS = 'ios';
    quietWarn();
    sdk.getOfferings.mockResolvedValue(offerings);
    sdk.checkTrialOrIntroductoryPriceEligibility.mockRejectedValueOnce(new Error('offline'));
    const offering = await real().getCurrentOffering();
    expect(offering?.packages[0].introOffer).toBeNull();
  });

  it('Android: Play only returns offers the account can use, so it is shown as given', async () => {
    Platform.OS = 'android';
    sdk.getOfferings.mockResolvedValue(offerings);
    const offering = await real().getCurrentOffering();
    expect(offering?.packages[0].introOffer).toEqual(FREE_MONTH);
    expect(sdk.checkTrialOrIntroductoryPriceEligibility).not.toHaveBeenCalled();
  });
});
