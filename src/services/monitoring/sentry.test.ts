import {
  initSentry,
  resetSentryForTests,
  scrubBreadcrumb,
  scrubEvent,
  sentryDsn,
  sentryEnvironment,
  sentryOptions,
  setSentryUser,
  useSentryUser,
  wrapRootComponent,
} from './sentry';
import { renderHook } from '@testing-library/react-native';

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

describe('placeholder DSN', () => {
  it('treats an eas.json REPLACE_ template as unset, so the SDK never sees it', () => {
    process.env.EXPO_PUBLIC_SENTRY_DSN = 'REPLACE_WITH_SENTRY_DSN';
    expect(sentryDsn()).toBeUndefined();
    const init = jest.fn();
    initSentry(init);
    expect(init).not.toHaveBeenCalled();
  });
});

describe('sentryEnvironment', () => {
  it.each(['development', 'preview', 'production'])('uses EXPO_PUBLIC_APP_ENV=%s', (env) => {
    expect(sentryEnvironment(env, false)).toBe(env);
    expect(sentryEnvironment(` ${env} `, true)).toBe(env);
  });

  it('falls back on the build type for an unset or unknown value', () => {
    expect(sentryEnvironment(undefined, true)).toBe('development');
    expect(sentryEnvironment(undefined, false)).toBe('production');
    expect(sentryEnvironment('staging', false)).toBe('production');
  });
});

describe('sentryOptions (privacy posture)', () => {
  const options = sentryOptions('https://key@o0.ingest.sentry.io/1');

  it('never sends default PII, screenshots, view hierarchy or replays', () => {
    expect(options).toEqual(
      expect.objectContaining({
        sendDefaultPii: false,
        attachScreenshot: false,
        attachViewHierarchy: false,
        replaysSessionSampleRate: 0,
        replaysOnErrorSampleRate: 0,
        enableCaptureFailedRequests: false,
      }),
    );
    expect(options.integrations).toBeUndefined();
  });

  it('does not override release/dist (the native default matches the uploaded source maps)', () => {
    expect(options).not.toHaveProperty('release');
    expect(options).not.toHaveProperty('dist');
  });

  it('tags the environment from EXPO_PUBLIC_APP_ENV', () => {
    const original = process.env.EXPO_PUBLIC_APP_ENV;
    process.env.EXPO_PUBLIC_APP_ENV = 'preview';
    expect(sentryOptions('dsn').environment).toBe('preview');
    if (original === undefined) delete process.env.EXPO_PUBLIC_APP_ENV;
    else process.env.EXPO_PUBLIC_APP_ENV = original;
  });

  it('wires the scrubbers into every outbound path', () => {
    expect(options.beforeBreadcrumb).toBe(scrubBreadcrumb);
    expect(options.beforeSend).toEqual(expect.any(Function));
    expect(options.beforeSendTransaction).toEqual(expect.any(Function));
  });
});

describe('scrubBreadcrumb', () => {
  it('drops console breadcrumbs outright', () => {
    expect(scrubBreadcrumb({ category: 'console', message: 'note: knee pain since Tuesday' })).toBeNull();
  });

  it('keeps only method/status and a query-less URL on HTTP breadcrumbs', () => {
    const scrubbed = scrubBreadcrumb({
      category: 'fetch',
      type: 'http',
      data: {
        method: 'POST',
        status_code: 500,
        url: 'https://ref.supabase.co/rest/v1/notes?body=ilike.*knee*',
        request_body: '{"transcript":"secret"}',
        response_body: '{"note":"secret"}',
      },
    });
    expect(scrubbed).toEqual({
      category: 'fetch',
      type: 'http',
      data: { method: 'POST', status_code: 500, url: 'https://ref.supabase.co/rest/v1/notes' },
    });
  });

  it('keeps navigation route names but drops route params', () => {
    const scrubbed = scrubBreadcrumb({
      category: 'navigation',
      data: { from: 'notes/index', to: 'notes/[recordingId]', params: { recordingId: 'r1' } },
    });
    expect(scrubbed?.data).toEqual({ from: 'notes/index', to: 'notes/[recordingId]' });
  });

  it('drops free text from touch breadcrumbs', () => {
    const scrubbed = scrubBreadcrumb({ category: 'touch', message: 'Touch event within element: My knee hurts' });
    expect(scrubbed).not.toHaveProperty('message');
  });
});

describe('scrubEvent', () => {
  it('reduces the user to an id and strips request bodies, cookies, headers and query', () => {
    const scrubbed = scrubEvent({
      type: undefined,
      user: { id: 'u-1', email: 'member@example.com', username: 'Jordan Lee', ip_address: '1.2.3.4' },
      request: {
        method: 'POST',
        url: 'https://ref.supabase.co/functions/v1/transcribe?x=1#y',
        data: { transcript: 'secret' },
        cookies: { sb: 'token' },
        headers: { Authorization: 'Bearer secret' },
        query_string: 'x=1',
      },
      extra: { note: 'secret' },
      breadcrumbs: [
        { category: 'console', message: 'secret' },
        { category: 'navigation', data: { to: 'home' } },
      ],
    });
    expect(scrubbed.user).toEqual({ id: 'u-1' });
    expect(scrubbed.request).toEqual({ method: 'POST', url: 'https://ref.supabase.co/functions/v1/transcribe' });
    expect(scrubbed).not.toHaveProperty('extra');
    expect(scrubbed.breadcrumbs).toEqual([{ category: 'navigation', data: { to: 'home' } }]);
    expect(JSON.stringify(scrubbed)).not.toMatch(/secret|example\.com|Jordan|1\.2\.3\.4/);
  });

  it('drops a user with no id entirely', () => {
    expect(scrubEvent({ type: undefined, user: { email: 'member@example.com' } }).user).toBeUndefined();
  });

  it('strips query strings from transaction spans', () => {
    const scrubbed = scrubEvent({
      type: 'transaction',
      spans: [
        {
          span_id: 's',
          trace_id: 't',
          start_timestamp: 0,
          description: 'GET https://ref.supabase.co/rest/v1/notes?body=eq.secret',
          data: { 'http.query': 'body=eq.secret', url: 'https://ref.supabase.co/rest/v1/notes?body=eq.secret' },
        },
      ],
    });
    expect(JSON.stringify(scrubbed)).not.toContain('secret');
    expect(scrubbed.spans?.[0]?.description).toBe('GET https://ref.supabase.co/rest/v1/notes');
  });
});

describe('setSentryUser / useSentryUser', () => {
  it('is a no-op until Sentry was initialised', () => {
    delete process.env.EXPO_PUBLIC_SENTRY_DSN;
    const setUser = jest.fn();
    setSentryUser('user-1', setUser);
    expect(setUser).not.toHaveBeenCalled();
  });

  it('sets the id only, and clears with null', () => {
    process.env.EXPO_PUBLIC_SENTRY_DSN = 'https://key@o0.ingest.sentry.io/1';
    initSentry(jest.fn());
    const setUser = jest.fn();
    setSentryUser('user-1', setUser);
    setSentryUser(null, setUser);
    expect(setUser.mock.calls).toEqual([[{ id: 'user-1' }], [null]]);
  });

  it('sets the user on sign-in and clears it on sign-out and on an account switch', async () => {
    const set = jest.fn();
    const hook = await renderHook(({ id }: { id: string | null }) => useSentryUser(id, set), {
      initialProps: { id: 'user-1' as string | null },
    });
    expect(set.mock.calls).toEqual([['user-1']]);

    await hook.rerender({ id: 'user-2' });
    expect(set.mock.calls).toEqual([['user-1'], [null], ['user-2']]);

    await hook.unmount();
    expect(set).toHaveBeenLastCalledWith(null);
  });

  it('does nothing without a user', async () => {
    const set = jest.fn();
    await renderHook(() => useSentryUser(null, set));
    expect(set).not.toHaveBeenCalled();
  });
});
