import {
  init as sentryInit,
  setUser as sentrySetUser,
  wrap as sentryWrap,
  type Breadcrumb,
  type ErrorEvent,
  type ReactNativeOptions,
  type TransactionEvent,
} from '@sentry/react-native';
import { useEffect } from 'react';

import { isPlaceholder } from '../../config/env';

/**
 * Crash reporting is OPTIONAL — unlike the Supabase/legal checks in src/config/env.ts that
 * ConfigGate blocks a release build on, an unconfigured DSN means "nobody will hear about a
 * crash", not "the app cannot function". initSentry() must never throw or block startup when
 * this is unset (every dev build, and any build made before the Sentry project existed).
 *
 * A `REPLACE_…` template is treated as unset here (the SDK must never be handed one); it is
 * ConfigGate's job to block a release build that still carries it (checkServicesConfig).
 */
export function sentryDsn(): string | undefined {
  const dsn = process.env.EXPO_PUBLIC_SENTRY_DSN?.trim();
  return dsn && !isPlaceholder(dsn) ? dsn : undefined;
}

const APP_ENVS = ['development', 'preview', 'production'] as const;
export type AppEnv = (typeof APP_ENVS)[number];

/**
 * Sentry `environment`, from EXPO_PUBLIC_APP_ENV (set per eas.json profile). An unset or
 * unknown value falls back on the build type, so a stray local release build is never filed
 * under `development` and a dev build is never filed under `production`.
 */
export function sentryEnvironment(
  appEnv: string | undefined = process.env.EXPO_PUBLIC_APP_ENV,
  isDev: boolean = typeof __DEV__ !== 'undefined' && __DEV__,
): AppEnv {
  const value = appEnv?.trim() as AppEnv | undefined;
  if (value && APP_ENVS.includes(value)) return value;
  return isDev ? 'development' : 'production';
}

/** Drops the query string and fragment: PostgREST filters and deep-link params live there. */
export function stripQuery(url: string): string {
  return url.split(/[?#]/, 1)[0] ?? '';
}

/** The only breadcrumb `data` keys that are kept, and only when they are primitives. */
const BREADCRUMB_DATA_ALLOWLIST = ['method', 'status_code', 'url', 'from', 'to'] as const;

/**
 * `beforeBreadcrumb`. This app's screens hold health notes, coach transcripts and effort logs,
 * so the default is to keep the SHAPE of what happened, never the content:
 *
 * - console breadcrumbs are dropped outright — a `console.log` anywhere could carry a note;
 * - every other breadcrumb keeps only allowlisted primitive `data` (HTTP method/status, a
 *   query-less URL, navigation route names), never request/response bodies or route params;
 * - touch / UI breadcrumbs lose their free-text `message` (it can be a pressed button's label,
 *   which on some screens is user content).
 */
export function scrubBreadcrumb(breadcrumb: Breadcrumb): Breadcrumb | null {
  if (breadcrumb.category === 'console') return null;

  const scrubbed: Breadcrumb = { ...breadcrumb };
  if (breadcrumb.data) {
    const data: Record<string, unknown> = {};
    for (const key of BREADCRUMB_DATA_ALLOWLIST) {
      const value = breadcrumb.data[key];
      if (typeof value === 'number') data[key] = value;
      else if (typeof value === 'string') data[key] = key === 'url' ? stripQuery(value) : value;
    }
    scrubbed.data = data;
  }
  const category = breadcrumb.category ?? '';
  if (category === 'touch' || category.startsWith('ui.')) delete scrubbed.message;
  return scrubbed;
}

/**
 * `beforeSend`. sendDefaultPii is already false; this is the belt to that braces, because a
 * single `setUser({ email })` or a captured request body anywhere would otherwise go out:
 *
 * - user → id only (the Supabase auth id, which is how support finds the account);
 * - request → method + query-less URL; never body, cookies, headers or query string;
 * - `extra` is dropped (free-form, and the usual place someone attaches "the note that failed");
 * - breadcrumbs go through scrubBreadcrumb again, in case one was added via a path that
 *   skipped beforeBreadcrumb.
 */
export function scrubEvent<E extends ErrorEvent | TransactionEvent>(event: E): E {
  const scrubbed: E = { ...event };

  if (event.user) {
    const id = event.user.id;
    scrubbed.user = id === undefined || id === null ? undefined : { id };
  }

  if (event.request) {
    scrubbed.request = {
      method: event.request.method,
      url: event.request.url ? stripQuery(event.request.url) : undefined,
    };
  }

  delete scrubbed.extra;

  if (event.breadcrumbs) {
    scrubbed.breadcrumbs = event.breadcrumbs
      .map(scrubBreadcrumb)
      .filter((breadcrumb): breadcrumb is Breadcrumb => breadcrumb !== null);
  }

  if (event.spans) {
    scrubbed.spans = event.spans.map((span) => {
      const data = { ...span.data };
      delete data['http.query'];
      delete data['http.fragment'];
      if (typeof data.url === 'string') data.url = stripQuery(data.url);
      return {
        ...span,
        data,
        description: span.description ? stripQuery(span.description) : span.description,
      };
    });
  }

  return scrubbed;
}

/** The full init options; exported so tests can assert the privacy posture directly. */
export function sentryOptions(dsn: string): ReactNativeOptions {
  return {
    dsn,
    debug: __DEV__,
    enabled: true,
    environment: sentryEnvironment(),
    // `release` / `dist` are deliberately NOT set: the native SDK derives them as
    // `<bundle id>@<version>+<build number>`, which is exactly what the build-time source-map
    // upload (sentry-cli, via the config plugin in app.config.js) tags its artifacts with.
    // Overriding it here would detach every crash from its source maps.

    // --- Privacy (this app holds health notes and coach transcripts) ---
    sendDefaultPii: false,
    // No screenshots or view hierarchy: either can render a note or transcript on screen.
    attachScreenshot: false,
    attachViewHierarchy: false,
    // No session replay, ever — not even on error.
    replaysSessionSampleRate: 0,
    replaysOnErrorSampleRate: 0,
    // Failed-request capture attaches request/response headers and bodies.
    enableCaptureFailedRequests: false,
    beforeBreadcrumb: scrubBreadcrumb,
    beforeSend: (event) => scrubEvent(event),
    beforeSendTransaction: (event) => scrubEvent(event),

    // Crash/error reporting is the point of turning this on at all; tracing is a lighter
    // sample so a configured DSN doesn't quietly become a cost surprise.
    tracesSampleRate: 0.2,
  };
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
  init(sentryOptions(dsn));
}

/**
 * Tags subsequent events with the signed-in Supabase auth id — the id ONLY (no email, no name;
 * scrubEvent would strip anything else anyway). `null` clears it on sign-out. A no-op until
 * initSentry() actually initialised the SDK. `setUser` is injectable like `init`.
 */
export function setSentryUser(userId: string | null, setUser: typeof sentrySetUser = sentrySetUser): void {
  if (!initialized) return;
  setUser(userId ? { id: userId } : null);
}

/**
 * Mounted from SessionEffects (which only exists while signed in), next to the RevenueCat
 * identity: a user id sets the Sentry user, and the cleanup (sign-out unmount, account switch)
 * clears it, so a crash after sign-out on a shared phone is never filed under the last member.
 */
export function useSentryUser(userId: string | null, set: typeof setSentryUser = setSentryUser): void {
  useEffect(() => {
    if (!userId) return;
    set(userId);
    return () => set(null);
  }, [set, userId]);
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
