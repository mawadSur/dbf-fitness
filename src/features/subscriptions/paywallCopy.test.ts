import type { PaywallPackage } from '../../services/purchases/types';
import { billingPeriod, introLine, periodLabel, planName, priceLine, subscriptionDisclosure } from './paywallCopy';

const pkg = (over: Partial<PaywallPackage> = {}): PaywallPackage => ({
  identifier: '$rc_monthly',
  productId: 'dbf_member_monthly',
  title: 'DBF Membership (DBF Fitness)',
  priceString: '$9.99',
  period: 'P1M',
  packageType: 'MONTHLY',
  introOffer: null,
  ...over,
});

const FREE_MONTH = { priceString: '$0.00', price: 0, period: 'P1M', cycles: 1 };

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

describe('introductory offer (from the store package, Apple 3.1.2)', () => {
  it('no intro offer: no intro line, and the disclosure is the plain renewal terms', () => {
    expect(introLine(pkg())).toBeNull();
    const text = subscriptionDisclosure('ios', pkg()).join(' ');
    expect(text).toMatch(/auto-renewing subscription \(\$9\.99 \/ month\)/);
    expect(text).toMatch(/charged to your Apple ID when you confirm the purchase/);
    expect(text).not.toMatch(/free/);
  });

  it('a free month reads "1 month free, then <store price> / month"', () => {
    expect(introLine(pkg({ introOffer: FREE_MONTH }))).toBe('1 month free, then $9.99 / month');
    expect(introLine(pkg({ priceString: '9,99 €', introOffer: { ...FREE_MONTH, priceString: '0,00 €' } }))).toBe(
      '1 month free, then 9,99 € / month',
    );
    expect(introLine(pkg({ introOffer: { ...FREE_MONTH, period: 'P1W', cycles: 2 } }))).toBe(
      '2 weeks free, then $9.99 / month',
    );
  });

  it('a free month: the disclosure says when the charge starts and how to avoid it', () => {
    const lines = subscriptionDisclosure('ios', pkg({ introOffer: FREE_MONTH }));
    const text = lines.join(' ');
    expect(text).toMatch(/auto-renewing subscription \(1 month free, then \$9\.99 \/ month\)/);
    expect(text).toMatch(
      /After the free month you are charged \$9\.99 \/ month unless you cancel at least 24 hours before it ends\./,
    );
    expect(text).toMatch(/charged to your Apple ID when the free month ends/);
    expect(text).not.toMatch(/when you confirm the purchase/);
    expect(subscriptionDisclosure('android', pkg({ introOffer: FREE_MONTH })).join(' ')).toMatch(
      /charged to your Google Play account when the free month ends/,
    );
  });

  it('a paid intro price shows its own price and length, then the renewal price', () => {
    const introOffer = { priceString: '$4.99', price: 4.99, period: 'P1M', cycles: 3 };
    expect(introLine(pkg({ introOffer }))).toBe('$4.99 / month for 3 months, then $9.99 / month');
    expect(introLine(pkg({ introOffer: { ...introOffer, period: 'P3M', cycles: 1 } }))).toBe(
      '$4.99 for 3 months, then $9.99 / month',
    );
    const text = subscriptionDisclosure('ios', pkg({ introOffer })).join(' ');
    expect(text).toMatch(/After the introductory 3 months you are charged \$9\.99 \/ month/);
    expect(text).toMatch(/when you confirm the purchase/);
  });

  it('an unreadable intro period is ignored rather than guessed', () => {
    expect(introLine(pkg({ introOffer: { ...FREE_MONTH, period: 'monthly' } }))).toBeNull();
  });

  it('never hard-codes a price: every figure comes from the package', () => {
    const odd = pkg({ priceString: '¥1,200', introOffer: { ...FREE_MONTH, priceString: '¥0' } });
    const text = [introLine(odd), ...subscriptionDisclosure('ios', odd)].join(' ');
    expect(text).toMatch(/¥1,200 \/ month/);
    expect(text).not.toMatch(/9\.99/);
  });
});
