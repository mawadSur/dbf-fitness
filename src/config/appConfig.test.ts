/**
 * Store identity + build-time config (app.json + app.config.js + eas.json).
 *
 * These are the values that decide WHICH store listing a build lands on. 2.0.0 ships as an
 * update to the legacy DBFfitness LLC apps, so a drift here would silently create a second
 * app (iOS) or be rejected outright (Android signing / package mismatch).
 */
import appJson from '../../app.json';
import easJson from '../../eas.json';

type ExpoConfig = typeof appJson.expo & {
  android: typeof appJson.expo.android & { googleServicesFile?: string };
  plugins: unknown[];
};
// app.config.js is CommonJS evaluated by the expo CLI; require keeps tsc out of it.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { resolveAppConfig } = require('../../app.config') as {
  resolveAppConfig: (config: typeof appJson.expo, env: Record<string, string | undefined>) => ExpoConfig;
};

const SENTRY_ENV = { SENTRY_AUTH_TOKEN: 'sntrys_test', SENTRY_ORG: 'dbf', SENTRY_PROJECT: 'dbf-app' };

function sentryEntries(config: ExpoConfig): unknown[] {
  return config.plugins.filter(
    (plugin) => (Array.isArray(plugin) ? plugin[0] : plugin) === '@sentry/react-native',
  );
}

describe('store identity (app.json)', () => {
  it('ships as an update to the legacy store apps', () => {
    expect(appJson.expo.ios.bundleIdentifier).toBe('dev.DBFFitness');
    expect(appJson.expo.android.package).toBe('com.dbffitness.app');
    expect(appJson.expo.version).toBe('2.0.0');
  });

  it('keeps iPad support, full-screen, so the update does not drop a device family', () => {
    // The live 1.x listing (App Store id 6754617123) runs on iPad, and App Store Connect
    // rejects an update that removes a device family. The app is portrait-only, and iPad
    // multitasking (Split View / Slide Over) would demand all four orientations, so the
    // iPad build opts out of it with UIRequiresFullScreen.
    expect(appJson.expo.ios.supportsTablet).toBe(true);
    expect(appJson.expo.ios.requireFullScreen).toBe(true);
    expect(appJson.expo.orientation).toBe('portrait');
    const resolved = resolveAppConfig(appJson.expo, SENTRY_ENV);
    expect(resolved.ios.supportsTablet).toBe(true);
    expect(resolved.ios.requireFullScreen).toBe(true);
  });

  it('keeps the EAS owner and project', () => {
    expect(appJson.expo.owner).toBe('kjjungle0');
    expect(appJson.expo.extra.eas.projectId).toBe('acb60519-34ed-4281-aa4f-55751ce4f3b9');
  });

  it('never hard-codes build numbers (eas.json owns them remotely)', () => {
    expect(easJson.cli.appVersionSource).toBe('remote');
    expect(easJson.build.production.autoIncrement).toBe(true);
    const resolved = resolveAppConfig(appJson.expo, {});
    expect(resolved.ios).not.toHaveProperty('buildNumber');
    expect(resolved.android).not.toHaveProperty('versionCode');
  });
});

describe('resolveAppConfig', () => {
  it('is app.json unchanged (minus build-only plugins) with an empty environment', () => {
    const resolved = resolveAppConfig(appJson.expo, {});
    expect(resolved.ios).toEqual(appJson.expo.ios);
    expect(resolved.android).toEqual(appJson.expo.android);
    expect(resolved.android.googleServicesFile).toBeUndefined();
    expect(sentryEntries(resolved)).toEqual([]);
  });

  it('points Android at the EAS-supplied google-services.json only when the file var is set', () => {
    const resolved = resolveAppConfig(appJson.expo, { GOOGLE_SERVICES_JSON: '/eas/tmp/google-services.json' });
    expect(resolved.android.googleServicesFile).toBe('/eas/tmp/google-services.json');
    expect(resolveAppConfig(appJson.expo, { GOOGLE_SERVICES_JSON: '  ' }).android.googleServicesFile).toBeUndefined();
  });

  it('does not mutate the input config', () => {
    const before = JSON.stringify(appJson.expo);
    resolveAppConfig(appJson.expo, { ...SENTRY_ENV, GOOGLE_SERVICES_JSON: '/x.json' });
    expect(JSON.stringify(appJson.expo)).toBe(before);
  });

  it('adds the Sentry plugin with org/project from env, and never the auth token', () => {
    const resolved = resolveAppConfig(appJson.expo, SENTRY_ENV);
    expect(sentryEntries(resolved)).toEqual([
      ['@sentry/react-native', { organization: 'dbf', project: 'dbf-app' }],
    ]);
    expect(JSON.stringify(resolved)).not.toContain('sntrys_test');
  });

  it.each(['SENTRY_AUTH_TOKEN', 'SENTRY_ORG', 'SENTRY_PROJECT'] as const)(
    'leaves the Sentry upload plugin out when %s is missing, so the build cannot fail on it',
    (missing) => {
      const env: Record<string, string | undefined> = { ...SENTRY_ENV, [missing]: undefined };
      expect(sentryEntries(resolveAppConfig(appJson.expo, env))).toEqual([]);
    },
  );

  it('never duplicates the Sentry plugin if app.json also lists it', () => {
    const withPlugin = { ...appJson.expo, plugins: [...appJson.expo.plugins, '@sentry/react-native'] };
    expect(sentryEntries(resolveAppConfig(withPlugin, SENTRY_ENV))).toHaveLength(1);
    expect(sentryEntries(resolveAppConfig(withPlugin, {}))).toHaveLength(0);
  });
});

describe('eas.json', () => {
  it('sets EXPO_PUBLIC_APP_ENV on every build profile', () => {
    expect(easJson.build.development.env.EXPO_PUBLIC_APP_ENV).toBe('development');
    expect(easJson.build.preview.env.EXPO_PUBLIC_APP_ENV).toBe('preview');
    expect(easJson.build.production.env.EXPO_PUBLIC_APP_ENV).toBe('production');
  });

  it('submits iOS to the legacy App Store record', () => {
    expect(easJson.submit.production.ios.ascAppId).toBe('6754617123');
  });

  it('never carries a Sentry auth token or the live-class override in a store profile', () => {
    for (const profile of [easJson.build.preview, easJson.build.production]) {
      expect(profile.env).not.toHaveProperty('SENTRY_AUTH_TOKEN');
    }
    expect(easJson.build.production.env).not.toHaveProperty('EXPO_PUBLIC_LIVE_CLASS_EXTERNAL_URL');
  });
});
