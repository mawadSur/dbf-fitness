import { isPlaceholder } from '../../config/env';

export type ExternalJoinUrlInput = {
  /** EXPO_PUBLIC_LIVE_CLASS_EXTERNAL_URL */
  url: string | undefined;
  /** EXPO_PUBLIC_APP_ENV as set per eas.json profile. */
  appEnv: string | undefined;
};

/**
 * The TEMPORARY live-class override: on an ad-hoc preview build with no Agora app id, Join
 * opens a real meeting link instead of the "video unavailable" tile.
 *
 * It must never take effect in a store build — a production Join that leaves the app for an
 * arbitrary meeting URL would bypass the server-side entitlement check the Agora token mint
 * enforces, and is not what review saw. So `production` ignores it outright, whatever eas.json
 * or an EAS env var says, and only an http(s) URL that is not a `REPLACE_…` template counts.
 */
export function externalJoinUrl(input: ExternalJoinUrlInput): string | null {
  if (input.appEnv?.trim() === 'production') return null;
  const url = input.url?.trim();
  if (!url || isPlaceholder(url)) return null;
  return /^https?:\/\//i.test(url) ? url : null;
}

/** Reads the build's own environment. Called at render so tests can flip the env vars. */
export function currentExternalJoinUrl(): string | null {
  return externalJoinUrl({
    url: process.env.EXPO_PUBLIC_LIVE_CLASS_EXTERNAL_URL,
    appEnv: process.env.EXPO_PUBLIC_APP_ENV,
  });
}
