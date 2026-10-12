import { act, render, screen } from '@testing-library/react-native';
import { Appearance, Platform } from 'react-native';

// The root layout is an expo-router route, so this test lives under src/: any *.test.* file
// inside app/ is picked up by Metro's require.context and bundled into the native app.
import RootLayout from '../../../app/_layout';
import { bindAuthAutoRefresh } from '../../services/supabase/autoRefresh';
import { holdAuthRouting, releaseAuthRouting } from './authRoutingHold';
import { supabase } from '../../services/supabase/client';
import { brandFonts } from '../../theme/fonts';
import * as SplashScreen from 'expo-splash-screen';
import { useFonts } from 'expo-font';

// The layout must not touch the router at all: it uses declarative route guards. The expo-router
// mock therefore exports NO useRouter/useSegments/router — if the imperative redirect-in-effect
// (the bug that logged "Can't perform a React state update on a component that hasn't mounted yet")
// ever comes back, the layout throws on the missing export and these tests go red.
const mockGuards: boolean[] = [];
const mockScreenOptions: Record<string, Record<string, unknown> | undefined> = {};

jest.mock('../../../global.css', () => ({}));
jest.mock('expo-router', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { View } = require('react-native');
  function Stack({ children }: { children?: unknown }) {
    return <View testID="stack">{children as never}</View>;
  }
  Stack.Screen = function Screen({
    name,
    options,
  }: {
    name: string;
    options?: Record<string, unknown>;
  }) {
    mockScreenOptions[name] = options;
    return <View testID={`screen-${name}`} />;
  };
  // Mirrors expo-router: children of a guarded-out <Stack.Protected> are not registered.
  Stack.Protected = function Protected({ guard, children }: { guard: boolean; children?: unknown }) {
    mockGuards.push(guard);
    return guard ? (children as never) : null;
  };
  return { Stack };
});
jest.mock('expo-status-bar', () => ({
  StatusBar: ({ style }: { style: string }) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { View } = require('react-native');
    return <View testID={`status-bar-${style}`} />;
  },
}));
jest.mock('expo-font', () => ({ useFonts: jest.fn(() => [true, null]) }));
// The root layout mounts <ThemeProvider>: keep its two side effects out of the test.
jest.mock('nativewind', () => ({ colorScheme: { set: jest.fn() } }));
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(() => Promise.resolve(null)),
  setItem: jest.fn(() => Promise.resolve()),
}));
jest.mock('expo-splash-screen', () => ({
  preventAutoHideAsync: jest.fn(() => Promise.resolve()),
  hideAsync: jest.fn(() => Promise.resolve()),
}));
jest.mock('react-native-safe-area-context', () => ({ SafeAreaProvider: ({ children }: { children: never }) => children }));
jest.mock('../../services/supabase/autoRefresh', () => ({ bindAuthAutoRefresh: jest.fn(() => jest.fn()) }));
// The per-session side effects (push registration, notification taps, timezone
// sync) have their own tests and the tap subscriber is the ONE thing in the
// tree that touches the router — stubbing it here keeps this file's guarantee
// that the LAYOUT itself never does.
jest.mock('./SessionEffects', () => ({
  SessionEffects: ({ userId }: { userId: string | null }) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { View } = require('react-native');
    return <View testID={`session-effects-${userId ?? 'none'}`} />;
  },
}));
jest.mock('../../services/supabase/client', () => ({
  supabase: {
    auth: { getSession: jest.fn(), onAuthStateChange: jest.fn() },
    // RoleProvider reads `profiles.role` once the session gate opens.
    from: jest.fn(() => {
      const builder: Record<string, unknown> = {};
      builder.select = () => builder;
      builder.eq = () => builder;
      builder.maybeSingle = () => Promise.resolve({ data: { role: 'member' }, error: null });
      return builder;
    }),
  },
}));

const getSession = supabase.auth.getSession as jest.Mock;
const onAuthStateChange = supabase.auth.onAuthStateChange as jest.Mock;
const hideAsync = SplashScreen.hideAsync as jest.Mock;
const bind = bindAuthAutoRefresh as jest.Mock;
const useFontsMock = useFonts as jest.Mock;
const unsubscribe = jest.fn();
const originalOS = Platform.OS;

function setOS(os: string) {
  Object.defineProperty(Platform, 'OS', { configurable: true, get: () => os });
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.useFakeTimers();
  mockGuards.length = 0;
  setOS('ios');
  useFontsMock.mockReturnValue([true, null]);
  onAuthStateChange.mockReturnValue({ data: { subscription: { unsubscribe } } });
});

afterEach(() => {
  releaseAuthRouting();
  jest.useRealTimers();
  setOS(originalOS);
});

const SESSION = { user: { id: 'u1' } };

describe('RootLayout session gate', () => {
  it('renders nothing on native and keeps the splash while the session is unresolved', async () => {
    getSession.mockReturnValue(new Promise(() => undefined));
    await render(<RootLayout />);
    expect(screen.queryByTestId('stack')).toBeNull();
    expect(hideAsync).not.toHaveBeenCalled();
  });

  it('shows the stack, hides the splash and exposes only the auth screens to a signed-out user', async () => {
    getSession.mockResolvedValue({ data: { session: null } });
    await render(<RootLayout />);
    expect(await screen.findByTestId('stack')).toBeTruthy();
    expect(hideAsync).toHaveBeenCalled();
    expect(screen.getByTestId('screen-(auth)')).toBeTruthy();
    expect(screen.queryByTestId('screen-(tabs)')).toBeNull();
    expect(screen.queryByTestId('screen-calendar')).toBeNull();
  });

  it('exposes only the signed-in screens (never (auth)) to a signed-in user', async () => {
    getSession.mockResolvedValue({ data: { session: SESSION } });
    await render(<RootLayout />);
    await screen.findByTestId('stack');
    for (const name of [
      '(tabs)',
      'calendar',
      'effort',
      'effort-review',
      'notes/index',
      'notes/upload',
      'notes/[recordingId]',
      'coach/pick',
      'coach/profile',
    ]) {
      expect(screen.getByTestId(`screen-${name}`)).toBeTruthy();
    }
    expect(screen.queryByTestId('screen-(auth)')).toBeNull();
  });

  it('never mounts the guards before the session resolves (nothing can navigate an unmounted navigator)', async () => {
    getSession.mockReturnValue(new Promise(() => undefined));
    await render(<RootLayout />);
    expect(screen.queryByTestId('stack')).toBeNull();
    expect(mockGuards).toEqual([]);
  });

  it('flips the guards when the session changes: sign-in swaps to the app, sign-out back to (auth)', async () => {
    getSession.mockResolvedValue({ data: { session: null } });
    await render(<RootLayout />);
    await screen.findByTestId('stack');
    expect(screen.getByTestId('screen-(auth)')).toBeTruthy();

    const listener = onAuthStateChange.mock.calls[0][0];
    await act(async () => {
      listener('SIGNED_IN', SESSION);
    });
    expect(screen.getByTestId('screen-(tabs)')).toBeTruthy();
    expect(screen.queryByTestId('screen-(auth)')).toBeNull();

    await act(async () => {
      listener('SIGNED_OUT', null);
    });
    expect(screen.getByTestId('screen-(auth)')).toBeTruthy();
    expect(screen.queryByTestId('screen-(tabs)')).toBeNull();
  });

  it('keeps (auth) mounted while a flow holds routing, even though a session exists', async () => {
    // Forgot password: verifyOtp('recovery') signs the user in BEFORE the new password is saved.
    // Routing on the bare session would bounce them into the app with the form gone.
    getSession.mockResolvedValue({ data: { session: null } });
    await render(<RootLayout />);
    await screen.findByTestId('stack');

    const listener = onAuthStateChange.mock.calls[0][0];
    await act(async () => {
      holdAuthRouting();
      listener('PASSWORD_RECOVERY', SESSION);
    });
    expect(screen.getByTestId('screen-(auth)')).toBeTruthy();
    expect(screen.queryByTestId('screen-(tabs)')).toBeNull();
    // No per-session side effects (push registration, RevenueCat identity) for a half-made session.
    expect(screen.queryByTestId('session-effects-u1')).toBeNull();

    await act(async () => {
      releaseAuthRouting();
    });
    expect(screen.getByTestId('screen-(tabs)')).toBeTruthy();
    expect(screen.queryByTestId('screen-(auth)')).toBeNull();
    expect(screen.getByTestId('session-effects-u1')).toBeTruthy();
  });

  it('a hold with no session changes nothing: the user stays on (auth)', async () => {
    getSession.mockResolvedValue({ data: { session: null } });
    await render(<RootLayout />);
    await screen.findByTestId('stack');
    await act(async () => {
      holdAuthRouting();
    });
    expect(screen.getByTestId('screen-(auth)')).toBeTruthy();
    await act(async () => {
      releaseAuthRouting();
    });
    expect(screen.getByTestId('screen-(auth)')).toBeTruthy();
  });

  it('releases the splash and falls through to sign-in when getSession rejects', async () => {
    getSession.mockRejectedValue(new Error('storage unavailable'));
    await render(<RootLayout />);
    expect(await screen.findByTestId('stack')).toBeTruthy();
    expect(hideAsync).toHaveBeenCalled();
    expect(screen.getByTestId('screen-(auth)')).toBeTruthy();
  });

  it('releases the splash after a timeout when getSession never resolves', async () => {
    getSession.mockReturnValue(new Promise(() => undefined));
    await render(<RootLayout />);
    expect(hideAsync).not.toHaveBeenCalled();
    await act(async () => {
      jest.advanceTimersByTime(8100);
    });
    expect(await screen.findByTestId('stack')).toBeTruthy();
    expect(hideAsync).toHaveBeenCalled();
    expect(screen.getByTestId('screen-(auth)')).toBeTruthy();
  });

  it('becomes ready from an auth state change even if getSession is still pending', async () => {
    getSession.mockReturnValue(new Promise(() => undefined));
    await render(<RootLayout />);
    const listener = onAuthStateChange.mock.calls[0][0];
    await act(async () => {
      listener('SIGNED_IN', SESSION);
    });
    expect(await screen.findByTestId('stack')).toBeTruthy();
  });

  it('unsubscribes from auth changes on unmount', async () => {
    getSession.mockResolvedValue({ data: { session: null } });
    const view = await render(<RootLayout />);
    await screen.findByTestId('stack');
    await view.unmount();
    expect(unsubscribe).toHaveBeenCalled();
  });
});

describe('RootLayout font gate', () => {
  it('loads exactly the six brand weights', async () => {
    getSession.mockResolvedValue({ data: { session: null } });
    await render(<RootLayout />);
    expect(useFontsMock).toHaveBeenCalledWith(brandFonts);
    expect(Object.keys(brandFonts)).toEqual([
      'Manrope_700Bold',
      'Manrope_800ExtraBold',
      'Inter_400Regular',
      'Inter_500Medium',
      'Inter_600SemiBold',
      'Inter_700Bold',
    ]);
  });

  it('keeps the splash up while the fonts are still loading, then drops it', async () => {
    useFontsMock.mockReturnValue([false, null]);
    getSession.mockResolvedValue({ data: { session: null } });
    await render(<RootLayout />);
    // The tree is mounted behind the splash, but the splash stays up.
    expect(await screen.findByTestId('stack')).toBeTruthy();
    expect(hideAsync).not.toHaveBeenCalled();

    useFontsMock.mockReturnValue([true, null]);
    const listener = onAuthStateChange.mock.calls[0][0];
    await act(async () => {
      listener('SIGNED_IN', SESSION);
    });
    expect(hideAsync).toHaveBeenCalled();
  });

  it('falls through to system fonts after the 4s timeout instead of holding the splash', async () => {
    useFontsMock.mockReturnValue([false, null]);
    getSession.mockResolvedValue({ data: { session: null } });
    await render(<RootLayout />);
    expect(hideAsync).not.toHaveBeenCalled();
    await act(async () => {
      jest.advanceTimersByTime(4100);
    });
    expect(hideAsync).toHaveBeenCalled();
  });

  it('never lets a font failure hold the splash', async () => {
    useFontsMock.mockReturnValue([false, new Error('font download failed')]);
    getSession.mockResolvedValue({ data: { session: null } });
    await render(<RootLayout />);
    expect(hideAsync).toHaveBeenCalled();
    expect(await screen.findByTestId('stack')).toBeTruthy();
  });
});

describe('RootLayout status bar', () => {
  // The Appearance spy below must not leak into the rest of the file.
  afterEach(() => jest.restoreAllMocks());

  it('uses dark status bar content under the light theme', async () => {
    getSession.mockResolvedValue({ data: { session: null } });
    await render(<RootLayout />);
    expect(screen.getByTestId('status-bar-dark')).toBeTruthy();
  });

  /*
   * The style follows what the SCREEN paints. That used to mean pinning it to
   * dark glyphs even in night mode, because every screen still painted the
   * hard-coded white legacy page and white-on-white made the clock, wifi and
   * battery disappear (the measured top band of the Android home screen was
   * 100% (255,255,255)). Stage 2 migrated the screens, so the page really is
   * dark in night mode now and the glyphs must be LIGHT to stay legible —
   * pinning them dark would recreate the same bug with the colours swapped.
   */
  it('uses light status bar content when the OS is in dark mode', async () => {
    jest.spyOn(Appearance, 'getColorScheme').mockReturnValue('dark');
    getSession.mockResolvedValue({ data: { session: null } });
    await render(<RootLayout />);
    expect(screen.getByTestId('status-bar-light')).toBeTruthy();
    expect(screen.queryByTestId('status-bar-dark')).toBeNull();
  });

  /**
   * The native stack header is the ONE piece of chrome that cannot read
   * `useTheme()`, so a route that turns it on gets a hard-white bar in dark
   * mode whatever the page behind it paints. Calendar was the last such route:
   * its band measured rgb(255,255,255) over the dark-emerald page, and the
   * light status-bar glyphs this layout asks for vanished into it (a 100%
   * white 90px band with no clock, wifi or battery). Every route now draws its
   * own themed `ScreenHeader` inside a `ScreenShell`.
   */
  it('turns the native stack header OFF on every route', async () => {
    getSession.mockResolvedValue({ data: { session: SESSION } });
    await render(<RootLayout />);
    await screen.findByTestId('stack');
    for (const [name, options] of Object.entries(mockScreenOptions)) {
      expect({ name, headerShown: options?.headerShown }).toEqual({
        name,
        headerShown: undefined,
      });
    }
    // The calendar is still a modal — only its header is gone.
    expect(mockScreenOptions.calendar).toEqual({ presentation: 'modal' });
  });
});

describe('RootLayout auto-refresh wiring', () => {
  it('binds auth auto-refresh with the current platform', async () => {
    getSession.mockResolvedValue({ data: { session: null } });
    await render(<RootLayout />);
    expect(bind).toHaveBeenCalledTimes(1);
    expect(bind.mock.calls[0][0]).toBe(supabase.auth);
    expect(bind.mock.calls[0][2]).toBe('ios');
  });

  it('runs the cleanup returned by the binding on unmount', async () => {
    const cleanup = jest.fn();
    bind.mockReturnValueOnce(cleanup);
    getSession.mockResolvedValue({ data: { session: null } });
    const view = await render(<RootLayout />);
    await view.unmount();
    expect(cleanup).toHaveBeenCalled();
  });
});

describe('RootLayout web fallback', () => {
  it('shows a spinner (not a blank page) on web while the session is unresolved', async () => {
    setOS('web');
    getSession.mockReturnValue(new Promise(() => undefined));
    await render(<RootLayout />);
    expect(screen.queryByTestId('stack')).toBeNull();
    expect(screen.getByTestId('session-spinner')).toBeTruthy();
  });

  it('replaces the web spinner with the stack once the session resolves', async () => {
    setOS('web');
    getSession.mockResolvedValue({ data: { session: null } });
    await render(<RootLayout />);
    expect(await screen.findByTestId('stack')).toBeTruthy();
    expect(screen.queryByTestId('session-spinner')).toBeNull();
  });
});
