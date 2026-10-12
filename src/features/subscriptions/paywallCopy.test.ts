import type { PaywallPackage } from '../../services/purchases/types';
import { billingPeriod, periodLabel, planName, priceLine, subscriptionDisclosure } from './paywallCopy';

const pkg = (over: Partial<PaywallPackage> = {}): PaywallPackage => ({
  identifier: '$rc_monthly',
  productId: 'dbf_member_monthly',
  title: 'DBF Membership (DBF Fitness)',
  priceString: '$9.99',
  period: 'P1M',
  packageType: 'MONTHLY',
  ...over,
});

describe('billing period', () => {
  it.each([
    ['P1M', 'month'],
    ['P1Y', 'year'],
    ['P1W', 'week'],
    ['P7D', 'week'],
    ['P3M', '3 months'],
    ['P6M', '6 months'],
  ])('%s reads as %s', (period, label) => {
    expect(periodLabel(pkg({ period }))).toBe(label);
  });

  it('falls back to the package type when the store gave no period', () => {
    expect(periodLabel(pkg({ period: null, packageType: 'ANNUAL' }))).toBe('year');
    expect(billingPeriod(pkg({ period: null, packageType: 'LIFETIME' }))).toBeNull();
  });
});

describe('priceLine', () => {
  it('shows the store-localized price verbatim with its period', () => {
    expect(priceLine(pkg())).toBe('$9.99 / month');
    expect(priceLine(pkg({ priceString: '79,99 €', period: 'P1Y' }))).toBe('79,99 € / year');
    expect(priceLine(pkg({ priceString: '$49.99', period: 'P6M' }))).toBe('$49.99 every 6 months');
  });

  it('is just the price when no period is known', () => {
    expect(priceLine(pkg({ period: null, packageType: 'CUSTOM' }))).toBe('$9.99');
  });
});

describe('planName', () => {
  it('names the plan by its length, else uses the store title', () => {
    expect(planName(pkg())).toBe('Monthly');
    expect(planName(pkg({ period: 'P1Y' }))).toBe('Annual');
    expect(planName(pkg({ period: 'P3M' }))).toBe('3-month');
    expect(planName(pkg({ period: null, packageType: 'CUSTOM' }))).toBe('DBF Membership (DBF Fitness)');
  });
});

describe('subscriptionDisclosure (Apple 3.1.2)', () => {
  it('iOS: auto-renewal, price and period, Apple ID charge, cancel in App Store settings', () => {
    const text = subscriptionDisclosure('ios', pkg()).join(' ');
    expect(text).toMatch(/auto-renewing subscription/);
    expect(text).toMatch(/\$9\.99 \/ month/);
    expect(text).toMatch(/charged to your Apple ID/);
    expect(text).toMatch(/at least 24 hours before the end of the current period/);
    expect(text).toMatch(/Cancel anytime in your App Store account settings/);
  });

  it('Android: charged to the Google Play account, cancel in Google Play', () => {
    const text = subscriptionDisclosure('android', pkg()).join(' ');
    expect(text).toMatch(/charged to your Google Play account/);
    expect(text).toMatch(/Cancel anytime in Google Play/);
    expect(text).not.toMatch(/Apple/);
  });

  it('says deleting the DBF account does not cancel the subscription', () => {
    expect(subscriptionDisclosure('ios', null).join(' ')).toMatch(/Deleting your DBF account does not cancel it/);
  });
});
