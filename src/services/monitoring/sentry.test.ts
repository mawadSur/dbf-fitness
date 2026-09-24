import { initSentry, resetSentryForTests, sentryDsn, wrapRootComponent } from './sentry';

const ORIGINAL_DSN = process.env.EXPO_PUBLIC_SENTRY_DSN;

afterEach(() => {
  if (ORIGINAL_DSN === undefined) delete process.env.EXPO_PUBLIC_SENTRY_DSN;
  else process.env.EXPO_PUBLIC_SENTRY_DSN = ORIGINAL_DSN;
  resetSentryForTests();
});

describe('sentryDsn', () => {
  it('is undefined when unset', () => {
    delete process.env.EXPO_PUBLIC_SENTRY_DSN;
    expect(sentryDsn()).toBeUndefined();
  });

  it('is undefined when blank/whitespace-only', () => {
    process.env.EXPO_PUBLIC_SENTRY_DSN = '   ';
    expect(sentryDsn()).toBeUndefined();
  });

  it('returns the trimmed value when set', () => {
    process.env.EXPO_PUBLIC_SENTRY_DSN = '  https://key@o0.ingest.sentry.io/1  ';
    expect(sentryDsn()).toBe('https://key@o0.ingest.sentry.io/1');
  });
});

describe('initSentry', () => {
  it('never calls init without a DSN', () => {
    delete process.env.EXPO_PUBLIC_SENTRY_DSN;
    const init = jest.fn();
    initSentry(init);
    initSentry(init); // idempotent even when never configured
    expect(init).not.toHaveBeenCalled();
  });

  it('calls init exactly once with the DSN when configured, even if called twice', () => {
    process.env.EXPO_PUBLIC_SENTRY_DSN = 'https://key@o0.ingest.sentry.io/1';
    const init = jest.fn();
    initSentry(init);
    initSentry(init);
    expect(init).toHaveBeenCalledTimes(1);
    expect(init).toHaveBeenCalledWith(expect.objectContaining({ dsn: 'https://key@o0.ingest.sentry.io/1' }));
  });
});

describe('wrapRootComponent', () => {
  const Component = () => null;

  it('is a passthrough (does not call wrap) without a DSN', () => {
    delete process.env.EXPO_PUBLIC_SENTRY_DSN;
    const wrap = jest.fn((c: unknown) => c);
    expect(wrapRootComponent(Component, wrap as never)).toBe(Component);
    expect(wrap).not.toHaveBeenCalled();
  });

  it('delegates to wrap when a DSN is configured', () => {
    process.env.EXPO_PUBLIC_SENTRY_DSN = 'https://key@o0.ingest.sentry.io/1';
    const wrap = jest.fn((c: unknown) => c);
    wrapRootComponent(Component, wrap as never);
    expect(wrap).toHaveBeenCalledWith(Component);
  });
});
