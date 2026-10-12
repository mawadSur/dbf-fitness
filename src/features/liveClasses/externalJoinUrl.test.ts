import { currentExternalJoinUrl, externalJoinUrl } from './externalJoinUrl';

const MEET = 'https://meet.example.com/dbf-class';

describe('externalJoinUrl', () => {
  it('is ignored in production, whatever the URL', () => {
    expect(externalJoinUrl({ url: MEET, appEnv: 'production' })).toBeNull();
    expect(externalJoinUrl({ url: MEET, appEnv: ' production ' })).toBeNull();
  });

  it.each(['preview', 'development', undefined])('applies outside production (%s)', (appEnv) => {
    expect(externalJoinUrl({ url: `  ${MEET} `, appEnv })).toBe(MEET);
  });

  it.each([undefined, '', '   ', 'https://REPLACE_WITH_MEETING_URL', 'javascript:alert(1)', 'meet.example.com'])(
    'is off for an unset, placeholder or non-http value (%s)',
    (url) => {
      expect(externalJoinUrl({ url, appEnv: 'preview' })).toBeNull();
    },
  );
});

describe('currentExternalJoinUrl', () => {
  const OLD_URL = process.env.EXPO_PUBLIC_LIVE_CLASS_EXTERNAL_URL;
  const OLD_ENV = process.env.EXPO_PUBLIC_APP_ENV;

  afterEach(() => {
    if (OLD_URL === undefined) delete process.env.EXPO_PUBLIC_LIVE_CLASS_EXTERNAL_URL;
    else process.env.EXPO_PUBLIC_LIVE_CLASS_EXTERNAL_URL = OLD_URL;
    if (OLD_ENV === undefined) delete process.env.EXPO_PUBLIC_APP_ENV;
    else process.env.EXPO_PUBLIC_APP_ENV = OLD_ENV;
  });

  it('reads both env vars, and production wins', () => {
    process.env.EXPO_PUBLIC_LIVE_CLASS_EXTERNAL_URL = MEET;
    process.env.EXPO_PUBLIC_APP_ENV = 'preview';
    expect(currentExternalJoinUrl()).toBe(MEET);
    process.env.EXPO_PUBLIC_APP_ENV = 'production';
    expect(currentExternalJoinUrl()).toBeNull();
  });
});
