import easJson from '../../eas.json';
import {
  appEnv,
  checkServicesConfig,
  checkSupabaseConfig,
  DEFAULT_REVENUECAT_ENTITLEMENT,
  isLocalUrl,
  isPlaceholder,
  pushMode,
  revenueCatConfig,
  shouldWarnPushDisabled,
  videoAvailability,
} from './env';

describe('isPlaceholder', () => {
  it.each(['REPLACE_WITH_PROD_ANON_KEY', 'https://REPLACE_PROD_REF.supabase.co', 'TODO_OWNER: fill in'])(
    'flags %s',
    (value) => {
      expect(isPlaceholder(value)).toBe(true);
    }
  );

  it.each([undefined, '', '   ', 'https://abcdefg.supabase.co', 'sb_publishable_realkey'])(
    'does not flag %s',
    (value) => {
      expect(isPlaceholder(value)).toBe(false);
    }
  );
});

describe('isLocalUrl', () => {
  it.each(['http://127.0.0.1:54321', 'http://localhost:54321', 'http://10.0.2.2:54321', 'http://0.0.0.0:54321'])(
    'flags %s',
    (value) => {
      expect(isLocalUrl(value)).toBe(true);
    }
  );

  it('does not flag a hosted project URL', () => {
    expect(isLocalUrl('https://abcdefg.supabase.co')).toBe(false);
  });
});

describe('checkSupabaseConfig', () => {
  const good = { url: 'https://abcdefg.supabase.co', anonKey: 'sb_publishable_realkey' };

  it('passes a real hosted configuration in a release build', () => {
    expect(checkSupabaseConfig({ ...good, isDev: false })).toEqual({ blocked: false, problems: [] });
  });

  it('blocks a release build with no URL', () => {
    const verdict = checkSupabaseConfig({ url: undefined, anonKey: good.anonKey, isDev: false });
    expect(verdict.blocked).toBe(true);
    expect(verdict.problems).toEqual(['missing_url']);
  });

  it('blocks a release build pointed at localhost', () => {
    const verdict = checkSupabaseConfig({ url: 'http://127.0.0.1:54321', anonKey: good.anonKey, isDev: false });
    expect(verdict.blocked).toBe(true);
    expect(verdict.problems).toEqual(['local_url']);
  });

  it('blocks a release build still carrying eas.json placeholders', () => {
    const verdict = checkSupabaseConfig({
      url: 'https://REPLACE_PROD_REF.supabase.co',
      anonKey: 'REPLACE_WITH_PROD_ANON_KEY',
      isDev: false,
    });
    expect(verdict.blocked).toBe(true);
    expect(verdict.problems).toEqual(['placeholder_url', 'placeholder_key']);
  });

  it('blocks a release build missing only the key', () => {
    const verdict = checkSupabaseConfig({ url: good.url, anonKey: '  ', isDev: false });
    expect(verdict.blocked).toBe(true);
    expect(verdict.problems).toEqual(['missing_key']);
  });

  it('never blocks in dev, even against the local stack', () => {
    const verdict = checkSupabaseConfig({ url: 'http://127.0.0.1:54321', anonKey: '', isDev: true });
    expect(verdict.blocked).toBe(false);
    expect(verdict.problems).toEqual(['local_url', 'missing_key']);
  });
});

describe('videoAvailability', () => {
  it('is live with a real app id on a phone', () => {
    expect(videoAvailability({ appId: 'agora123', isDev: false, os: 'ios' })).toBe('live');
    expect(videoAvailability({ appId: 'agora123', isDev: false, os: 'android' })).toBe('live');
  });

  it('is mock on web even with an app id (Agora native is unavailable there)', () => {
    expect(videoAvailability({ appId: 'agora123', isDev: false, os: 'web' })).toBe('mock');
  });

  it('is mock in dev without an app id', () => {
    expect(videoAvailability({ appId: undefined, isDev: true, os: 'ios' })).toBe('mock');
  });

  it('is unavailable in a release native build with no app id', () => {
    expect(videoAvailability({ appId: undefined, isDev: false, os: 'ios' })).toBe('unavailable');
    expect(videoAvailability({ appId: '', isDev: false, os: 'android' })).toBe('unavailable');
  });

  it('treats a placeholder app id as missing in a release build', () => {
    expect(videoAvailability({ appId: 'REPLACE_WITH_AGORA_APP_ID', isDev: false, os: 'ios' })).toBe('unavailable');
  });
});

describe('pushMode / shouldWarnPushDisabled', () => {
  it('is real when the flag is on for a native build', () => {
    expect(pushMode({ realPushFlag: 'true', isDev: false, os: 'android' })).toBe('real');
    expect(shouldWarnPushDisabled({ realPushFlag: 'true', isDev: false, os: 'android' })).toBe(false);
  });

  it('warns in a release native build with push off', () => {
    expect(pushMode({ realPushFlag: 'false', isDev: false, os: 'ios' })).toBe('disabled');
    expect(shouldWarnPushDisabled({ realPushFlag: 'false', isDev: false, os: 'ios' })).toBe(true);
    expect(shouldWarnPushDisabled({ realPushFlag: undefined, isDev: false, os: 'ios' })).toBe(true);
  });

  it('stays silent in dev and on web', () => {
    expect(shouldWarnPushDisabled({ realPushFlag: 'false', isDev: true, os: 'ios' })).toBe(false);
    expect(shouldWarnPushDisabled({ realPushFlag: 'false', isDev: false, os: 'web' })).toBe(false);
  });
});

describe('checkServicesConfig', () => {
  const good = {
    sentryDsn: 'https://key@o0.ingest.sentry.io/1',
    agoraAppId: 'agora-real-id',
    easProjectId: 'acb60519-34ed-4281-aa4f-55751ce4f3b9',
    revenueCatIosKey: 'appl_realkey',
    revenueCatAndroidKey: 'goog_realkey',
    appEnv: 'production',
    os: 'ios',
    isDev: false,
  };

  it('passes a fully configured production build', () => {
    expect(checkServicesConfig(good)).toEqual({ blocked: false, problems: [] });
  });

  it('treats an unset Sentry DSN / Agora id as legitimate (feature off), not a block', () => {
    const verdict = checkServicesConfig({ ...good, sentryDsn: undefined, agoraAppId: '' });
    expect(verdict).toEqual({ blocked: false, problems: [] });
  });

  it('blocks any release build carrying a REPLACE_ placeholder service key', () => {
    const verdict = checkServicesConfig({
      ...good,
      appEnv: 'preview',
      sentryDsn: 'REPLACE_WITH_SENTRY_DSN',
      agoraAppId: 'REPLACE_WITH_AGORA_APP_ID',
      easProjectId: 'REPLACE_WITH_EAS_PROJECT_ID',
      revenueCatIosKey: 'REPLACE_WITH_REVENUECAT_IOS_API_KEY',
    });
    expect(verdict.blocked).toBe(true);
    expect(verdict.problems).toEqual([
      'placeholder_sentry_dsn',
      'placeholder_agora_app_id',
      'placeholder_eas_project_id',
      'placeholder_revenuecat_key',
    ]);
  });

  it('requires the running platform\'s RevenueCat key in production only', () => {
    expect(checkServicesConfig({ ...good, revenueCatIosKey: undefined }).problems).toEqual(['missing_revenuecat_key']);
    expect(checkServicesConfig({ ...good, os: 'android', revenueCatAndroidKey: ' ' }).problems).toEqual([
      'missing_revenuecat_key',
    ]);
    // The other platform's key is irrelevant to this binary.
    expect(checkServicesConfig({ ...good, revenueCatAndroidKey: undefined }).blocked).toBe(false);
    // Preview / internal builds degrade gracefully instead.
    expect(checkServicesConfig({ ...good, appEnv: 'preview', revenueCatIosKey: undefined }).blocked).toBe(false);
  });

  it.each([undefined, '', 'Production', ' PRODUCTION ', 'staging'])(
    'a release build with APP_ENV %p resolves to production and still needs the key',
    (raw) => {
      const verdict = checkServicesConfig({ ...good, appEnv: raw, revenueCatIosKey: undefined });
      expect(verdict).toEqual({ blocked: true, problems: ['missing_revenuecat_key'] });
      // The resolved value ConfigGate now passes behaves the same.
      expect(checkServicesConfig({ ...good, appEnv: appEnv(raw, false), revenueCatIosKey: undefined }).blocked).toBe(true);
    },
  );

  it('an unset APP_ENV in a dev bundle is development: no key required', () => {
    expect(checkServicesConfig({ ...good, appEnv: undefined, isDev: true, revenueCatIosKey: undefined }).problems).toEqual([]);
  });

  it('ignores RevenueCat on web, which never ships to a store', () => {
    const verdict = checkServicesConfig({ ...good, os: 'web', revenueCatIosKey: 'REPLACE_X', revenueCatAndroidKey: undefined });
    expect(verdict.blocked).toBe(false);
  });

  it('never blocks in dev', () => {
    const verdict = checkServicesConfig({ ...good, isDev: true, sentryDsn: 'REPLACE_WITH_SENTRY_DSN', revenueCatIosKey: '' });
    expect(verdict.blocked).toBe(false);
    expect(verdict.problems).toEqual(['placeholder_sentry_dsn', 'missing_revenuecat_key']);
  });

  it.each(['ios', 'android'])('blocks the eas.json production profile as committed (%s)', (os) => {
    const env = easJson.build.production.env as Record<string, string | undefined>;
    const verdict = checkServicesConfig({
      sentryDsn: env.EXPO_PUBLIC_SENTRY_DSN,
      agoraAppId: env.EXPO_PUBLIC_AGORA_APP_ID,
      easProjectId: env.EXPO_PUBLIC_EAS_PROJECT_ID,
      revenueCatIosKey: env.EXPO_PUBLIC_REVENUECAT_IOS_API_KEY,
      revenueCatAndroidKey: env.EXPO_PUBLIC_REVENUECAT_ANDROID_API_KEY,
      appEnv: env.EXPO_PUBLIC_APP_ENV,
      os,
      isDev: false,
    });
    expect(verdict.blocked).toBe(true);
    expect(verdict.problems).toContain('placeholder_revenuecat_key');
  });

  it('does not block the eas.json preview profile on service keys', () => {
    const env = easJson.build.preview.env as Record<string, string | undefined>;
    const verdict = checkServicesConfig({
      sentryDsn: env.EXPO_PUBLIC_SENTRY_DSN,
      agoraAppId: env.EXPO_PUBLIC_AGORA_APP_ID,
      easProjectId: env.EXPO_PUBLIC_EAS_PROJECT_ID,
      revenueCatIosKey: env.EXPO_PUBLIC_REVENUECAT_IOS_API_KEY,
      revenueCatAndroidKey: env.EXPO_PUBLIC_REVENUECAT_ANDROID_API_KEY,
      appEnv: env.EXPO_PUBLIC_APP_ENV,
      os: 'ios',
      isDev: false,
    });
    expect(verdict).toEqual({ blocked: false, problems: [] });
  });
});

describe('appEnv', () => {
  it.each(['development', 'preview', 'production', ' Production '])('accepts %s', (raw) => {
    expect(appEnv(raw, false)).toBe(raw.trim().toLowerCase());
  });

  it('falls back by __DEV__, and never relaxes a release build', () => {
    expect(appEnv(undefined, true)).toBe('development');
    expect(appEnv(undefined, false)).toBe('production');
    expect(appEnv('staging', false)).toBe('production');
  });
});

describe('revenueCatConfig', () => {
  const keys = { iosKey: 'appl_ios', androidKey: 'goog_android', entitlement: undefined };

  it('picks the key for the running platform', () => {
    expect(revenueCatConfig({ ...keys, os: 'ios' }).apiKey).toBe('appl_ios');
    expect(revenueCatConfig({ ...keys, os: 'android' }).apiKey).toBe('goog_android');
  });

  it('has no key on web, when unset, or when still a REPLACE_ template', () => {
    expect(revenueCatConfig({ ...keys, os: 'web' }).apiKey).toBeNull();
    expect(revenueCatConfig({ ...keys, iosKey: '  ', os: 'ios' }).apiKey).toBeNull();
    expect(revenueCatConfig({ ...keys, iosKey: 'REPLACE_WITH_RC_IOS_KEY', os: 'ios' }).apiKey).toBeNull();
  });

  it('defaults the entitlement to "member"', () => {
    expect(DEFAULT_REVENUECAT_ENTITLEMENT).toBe('member');
    expect(revenueCatConfig({ ...keys, os: 'ios' }).entitlement).toBe('member');
    expect(revenueCatConfig({ ...keys, entitlement: 'pro', os: 'ios' }).entitlement).toBe('pro');
  });
});
