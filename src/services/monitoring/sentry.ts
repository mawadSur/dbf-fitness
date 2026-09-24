import { init as sentryInit, wrap as sentryWrap } from '@sentry/react-native';

/**
 * Crash reporting is OPTIONAL — unlike the Supabase/legal checks in src/config/env.ts that
 * ConfigGate blocks a release build on, an unconfigured DSN means "nobody will hear about a
 * crash", not "the app cannot function". initSentry() must never throw or block startup when
 * this is unset (every dev build, and any build made before the Sentry project existed).
 */
export function sentryDsn(): string | undefined {
  const dsn = process.env.EXPO_PUBLIC_SENTRY_DSN?.trim();
  return dsn ? dsn : undefined;
}

let initialized = false;

/**
 * Call once, as early as possible (module scope of app/_layout.tsx, before the first render).
 * No-ops without a DSN, and is safe to call more than once (Sentry.init itself is not).
 *
 * `init` is injectable (defaults to the real SDK) so a test can pass a plain jest.fn() —
 * mocking the whole `@sentry/react-native` package via jest.mock() hit unrelated resolution
 * quirks in this project's RN Jest preset; a parameter sidesteps that entirely, and matches
 * this codebase's existing convention of keeping I/O at the edge (see src/config/env.ts).
 */
export function initSentry(init: typeof sentryInit = sentryInit): void {
  if (initialized) return;
  const dsn = sentryDsn();
  if (!dsn) return;
  initialized = true;
  init({
    dsn,
    debug: __DEV__,
    // Crash/error reporting is the point of turning this on at all; tracing is a lighter
    // sample so a configured DSN doesn't quietly become a cost surprise.
    tracesSampleRate: 0.2,
    enabled: true,
  });
}

/** Test-only: clears the `initialized` latch so a test can exercise a fresh initSentry() call. */
export function resetSentryForTests(): void {
  initialized = false;
}

/**
 * Wraps the root component with Sentry's navigation instrumentation + error boundary. A
 * no-op passthrough when no DSN is configured, so an unconfigured build behaves exactly as
 * it did before this module existed. `wrap` is injectable for the same reason as `initSentry`.
 */
export function wrapRootComponent<P extends object>(
  Component: React.ComponentType<P>,
  wrap: typeof sentryWrap = sentryWrap,
): React.ComponentType<P> {
  // wrap's type is ComponentType<Record<string, unknown>> specifically (it reads no props of
  // its own, just forwards them), narrower than our generic P — safe to widen back.
  return sentryDsn()
    ? (wrap(Component as React.ComponentType<Record<string, unknown>>) as React.ComponentType<P>)
    : Component;
}
