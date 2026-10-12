/**
 * Dynamic layer over app.json. Everything static stays in app.json; this file only adds the
 * pieces that depend on the BUILD machine's environment, so a plain local `expo start` (no
 * secrets, no Firebase file) resolves to exactly the app.json config.
 *
 * Nothing here may hard-code `ios.buildNumber` / `android.versionCode`: eas.json uses
 * `appVersionSource: "remote"` + `autoIncrement`, and a literal here would fight it.
 */

/** Trimmed env value, or undefined when unset/blank. */
function envValue(env, name) {
  const value = env[name];
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed ? trimmed : undefined;
}

/**
 * `@sentry/react-native` config plugin entry, or null when the build cannot upload.
 *
 * The plugin rewrites the iOS "Bundle React Native code" phase and applies sentry.gradle so
 * release builds upload source maps + debug symbols through sentry-cli. Without an auth token
 * that upload fails, and depending on the step it either fails the build or (with
 * SENTRY_ALLOW_FAILURE) is skipped in a phase that also produces the JS bundle. Leaving the
 * plugin out entirely when the upload credentials are absent is the one option that cannot
 * break a build: the SDK itself is autolinked and reports crashes either way, they are just not
 * symbolicated. The token is an EAS secret env var — never put it in eas.json or here.
 *
 * organization/project come from SENTRY_ORG / SENTRY_PROJECT and are required alongside the
 * token: a token with no org/project cannot upload either, and sentry-cli would fail inside
 * the same bundle phase, so it gets the same treatment.
 */
function sentryPlugin(env) {
  const authToken = envValue(env, 'SENTRY_AUTH_TOKEN');
  const organization = envValue(env, 'SENTRY_ORG');
  const project = envValue(env, 'SENTRY_PROJECT');
  if (!authToken || !organization || !project) return null;
  // Never pass authToken: the plugin would write it into sentry.properties. sentry-cli reads
  // SENTRY_AUTH_TOKEN from the environment on its own.
  const props = { organization, project };
  const url = envValue(env, 'SENTRY_URL');
  if (url) props.url = url;
  return ['@sentry/react-native', props];
}

/**
 * Pure so Jest can cover it without touching process.env: takes app.json's `expo` object and
 * an env map, returns the resolved config.
 */
function resolveAppConfig(config, env) {
  const plugins = (config.plugins ?? []).filter((plugin) => {
    const name = Array.isArray(plugin) ? plugin[0] : plugin;
    return name !== '@sentry/react-native';
  });
  const sentry = sentryPlugin(env);
  if (sentry) plugins.push(sentry);

  const android = { ...config.android };
  // EAS "file" env var: on the build worker GOOGLE_SERVICES_JSON is a path to the uploaded
  // google-services.json (FCM credentials for Android push). The file is git-ignored and
  // absent locally, so only point at it when the variable is actually set.
  const googleServicesFile = envValue(env, 'GOOGLE_SERVICES_JSON');
  if (googleServicesFile) android.googleServicesFile = googleServicesFile;
  else delete android.googleServicesFile;

  return { ...config, android, plugins };
}

module.exports = ({ config }) => resolveAppConfig(config, process.env);
module.exports.resolveAppConfig = resolveAppConfig;
