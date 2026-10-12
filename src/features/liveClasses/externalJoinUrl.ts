import { appEnv, isPlaceholder } from '../../config/env';

export type ExternalJoinUrlInput = {
  /** EXPO_PUBLIC_LIVE_CLASS_EXTERNAL_URL */
  url: string | undefined;
  /** Raw EXPO_PUBLIC_APP_ENV (or an already resolved AppEnv); resolved with `appEnv()` here. */
  appEnv: string | undefined;
  /** `__DEV__`: decides what an unset / unknown appEnv means. */
  isDev: boolean;
};

/**
 * The TEMPORARY live-class override: on an ad-hoc preview build with no Agora app id, Join
 * opens a real meeting link instead of the "video unavailable" tile.
 *
 * It must never take effect in a store build — a production Join that leaves the app for an
 * arbitrary meeting URL would bypass the server-side entitlement check the Agora token mint
 * enforces, and is not what review saw. So `production` ignores it outright, whatever eas.json
 * or an EAS env var says, and only an http(s) URL that is not a `REPLACE_…` template counts.
 * `production` is the RESOLVED env (`appEnv`): a release bundle with EXPO_PUBLIC_APP_ENV unset,
 * misspelt or odd-cased is production too, so a missing variable can never re-enable this.
 */
export function externalJoinUrl(input: ExternalJoinUrlInput): string | null {
  if (appEnv(input.appEnv, input.isDev) === 'production') return null;
  const url = input.url?.trim();
  if (!url || isPlaceholder(url)) return null;
  return /^https?:\/\//i.test(url) ? url : null;
}

/** Reads the build's own environment. Called at render so tests can flip the env vars. */
export function currentExternalJoinUrl(): string | null {
  return externalJoinUrl({
    url: process.env.EXPO_PUBLIC_LIVE_CLASS_EXTERNAL_URL,
    appEnv: process.env.EXPO_PUBLIC_APP_ENV,
    isDev: typeof __DEV__ !== 'undefined' && __DEV__,
  });
}
