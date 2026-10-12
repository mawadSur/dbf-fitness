// Paywall wording. Pure, so every line Apple guideline 3.1.2 requires is unit-tested.
//
// 3.1.2(a)/(c) and Schedule 2 §3.8(b) of the Paid Applications Agreement want, on the purchase
// screen itself: the subscription's title, its length, its price (and price per unit where
// relevant), that it auto-renews, how to cancel, and working links to the Terms of Use (EULA)
// and the Privacy Policy. Google Play's subscription policy asks for the same clarity.
// https://developer.apple.com/app-store/review/guidelines/#subscriptions (re-verify at submission)
import type { PaywallPackage } from '../../services/purchases/types';

export const MEMBERSHIP_NAME = 'DBF Fitness Membership';

export const MEMBERSHIP_BENEFITS = [
  'Join live classes with your coach',
  'Read the workout notes from every class',
  'Keep your coach in your corner between sessions',
] as const;

type Unit = 'day' | 'week' | 'month' | 'year';
type Period = { count: number; unit: Unit };

const PACKAGE_TYPE_PERIODS: Record<string, Period> = {
  WEEKLY: { count: 1, unit: 'week' },
  MONTHLY: { count: 1, unit: 'month' },
  TWO_MONTH: { count: 2, unit: 'month' },
  THREE_MONTH: { count: 3, unit: 'month' },
  SIX_MONTH: { count: 6, unit: 'month' },
  ANNUAL: { count: 1, unit: 'year' },
};

const ISO_UNITS: Record<string, Unit> = { D: 'day', W: 'week', M: 'month', Y: 'year' };

function isoPeriod(value: string | null | undefined): Period | null {
  const match = /^P(\d+)([DWMY])$/.exec(value?.trim().toUpperCase() ?? '');
  if (!match) return null;
  const count = Number(match[1]);
  const unit = ISO_UNITS[match[2]];
  // The App Store reports a weekly plan as P7D on some storefronts.
  if (unit === 'day' && count === 7) return { count: 1, unit: 'week' };
  return count > 0 ? { count, unit } : null;
}

/** Parses the store's ISO 8601 period (`P1M`, `P1Y`, `P7D`), falling back to the package type. */
export function billingPeriod(pkg: Pick<PaywallPackage, 'period' | 'packageType'>): Period | null {
  return isoPeriod(pkg.period) ?? PACKAGE_TYPE_PERIODS[pkg.packageType] ?? null;
}

const plural = (count: number, unit: Unit) => `${count} ${unit}${count === 1 ? '' : 's'}`;

/** "month", "3 months" — null when the store gave no period. */
export function periodLabel(pkg: Pick<PaywallPackage, 'period' | 'packageType'>): string | null {
  const period = billingPeriod(pkg);
  if (!period) return null;
  return period.count === 1 ? period.unit : `${period.count} ${period.unit}s`;
}

/** The store-localized price with its billing period: "$9.99 / month", "$49.99 every 6 months". */
export function priceLine(pkg: PaywallPackage): string {
  const period = billingPeriod(pkg);
  if (!period) return pkg.priceString;
  return period.count === 1
    ? `${pkg.priceString} / ${period.unit}`
    : `${pkg.priceString} every ${period.count} ${period.unit}s`;
}

type IntroTerms = {
  free: boolean;
  /** "1 month", "2 weeks": the whole intro length. */
  length: string;
  /** "month", "3 months": the same length after "the free …". */
  shortLength: string;
  /** "$4.99 / month for 3 months" (paid intro only). */
  paid: string | null;
};

/** The package's introductory offer in words, or null when there is none (or it is unreadable). */
function introTerms(pkg: PaywallPackage): IntroTerms | null {
  const intro = pkg.introOffer;
  const period = isoPeriod(intro?.period);
  if (!intro || !period) return null;
  const cycles = Number.isInteger(intro.cycles) && intro.cycles > 0 ? intro.cycles : 1;
  const total = period.count * cycles;
  const length = plural(total, period.unit);
  let paid: string | null = null;
  if (intro.price > 0) {
    paid = period.count === 1
      ? `${intro.priceString} / ${period.unit} for ${length}`
      : `${intro.priceString} for ${length}`;
  }
  return { free: intro.price <= 0, length, shortLength: total === 1 ? period.unit : length, paid };
}

/**
 * The intro offer and what it turns into, from the store package: "1 month free, then $9.99 /
 * month", "$4.99 / month for 3 months, then $9.99 / month". Null without an intro offer.
 */
export function introLine(pkg: PaywallPackage): string | null {
  const terms = introTerms(pkg);
  if (!terms) return null;
  return terms.free ? `${terms.length} free, then ${priceLine(pkg)}` : `${terms.paid}, then ${priceLine(pkg)}`;
}

const PLAN_NAMES: Record<string, string> = {
  '1 week': 'Weekly',
  '1 month': 'Monthly',
  '1 year': 'Annual',
};

/** "Monthly", "3-month", else the store's product title. */
export function planName(pkg: PaywallPackage): string {
  const period = billingPeriod(pkg);
  if (period) {
    const named = PLAN_NAMES[`${period.count} ${period.unit}`];
    if (named) return named;
    return `${period.count}-${period.unit}`;
  }
  return pkg.title || MEMBERSHIP_NAME;
}

type Store = { account: string; settings: string };

function storeFor(os: string): Store {
  return os === 'android'
    ? { account: 'Google Play account', settings: 'Google Play under Payments & subscriptions' }
    : { account: 'Apple ID', settings: 'your App Store account settings' };
}

/**
 * The auto-renewal disclosure shown directly above the Subscribe button (Apple 3.1.2). The
 * price and length are on the selected plan row and repeated in the first line.
 */
export function subscriptionDisclosure(os: string, selected: PaywallPackage | null): string[] {
  const store = storeFor(os);
  const intro = selected ? introTerms(selected) : null;
  const terms = selected ? ` (${introLine(selected) ?? priceLine(selected)})` : '';
  const conversion =
    selected && intro
      ? [
          `After the ${intro.free ? 'free' : 'introductory'} ${intro.shortLength} you are charged ${priceLine(selected)} unless you cancel at least 24 hours before it ends.`,
        ]
      : [];
  return [
    `${MEMBERSHIP_NAME} is an auto-renewing subscription${terms}.`,
    ...conversion,
    intro?.free
      ? `Payment is charged to your ${store.account} when the free ${intro.shortLength} ends.`
      : `Payment is charged to your ${store.account} when you confirm the purchase.`,
    'It renews automatically at the same price and length unless you cancel at least 24 hours before the end of the current period; renewal is charged within the 24 hours before the period ends.',
    `Cancel anytime in ${store.settings}. Deleting your DBF account does not cancel it.`,
  ];
}

export const PAYWALL_COPY = {
  title: 'Become a member',
  eyebrow: 'Membership',
  subscribe: 'Subscribe',
  restore: 'Restore purchases',
  unavailableTitle: 'Membership is not available here',
  unavailableBody:
    'Subscriptions cannot be started in this version of the app. Please try again later.',
  loadError: 'Could not load membership plans.',
  activatingTitle: 'Activating your membership…',
  activatingBody: 'Your purchase went through. We are switching your membership on.',
  pendingTitle: 'Almost there',
  pendingBody:
    'Your purchase went through, but it can take a minute for your membership to switch on. Check again in a moment.',
  checkAgain: 'Check again',
  done: 'Done',
  paymentPending:
    'Your payment is waiting for approval. Your membership switches on as soon as the store confirms it.',
  nothingToRestore: 'No active subscription was found for this store account.',
  redeem: 'Redeem a code',
  redeemHintIos: 'Have an App Store offer code? Redeem it in the App Store sheet.',
  redeemCodeLabel: 'Google Play code (optional)',
  redeemHintAndroid: 'Leave it empty to type the code in Google Play instead.',
  redeemOpenPlay: 'Redeem in Google Play',
  redeemActivatingBody: 'Your code was redeemed. We are switching your membership on.',
  redeemChecking: 'Checking for your redeemed code…',
  redeemNotFound:
    'No redeemed membership found yet. If you just redeemed a code it can take a minute; tap Restore purchases to check again.',
  alreadyMemberTitle: 'You are already a member',
  alreadyMemberBody: 'Your membership is active. You can manage or cancel it in the store.',
  staffTitle: 'No membership needed',
  staffBody: 'Coaches and admins have full access without a subscription.',
} as const;
