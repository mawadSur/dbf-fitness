/**
 * iOS/Android host for the 3D Coach scene: a `react-native-webview` fed a
 * self-contained HTML document.
 *
 * See `./coachSurface.tsx` for why only the surface is platform-split and for
 * the prop contract this file implements.
 *
 * WHY A WEBVIEW AT ALL, RATHER THAN A NATIVE 3D VIEW — the alternatives were
 * `expo-gl` + `three` (a large native dependency plus a renderer that has to
 * be bundled, and `expo-gl` is a config-plugin rebuild) or a React Native
 * Skia canvas (another native dependency). A WebView is a small, well-trodden
 * dependency, needs no shader toolchain, and — crucially — lets the whole
 * scene be ONE string with no network fetch, which is what makes the viewer
 * work in aeroplane mode. `scene.ts` deliberately draws with the 2-D canvas
 * API rather than WebGL for the same robustness reason, which is documented
 * there.
 *
 * KEY DECISIONS ENCODED BELOW
 *
 * `source={{ html }}` with `originWhitelist={['about:blank']}` — the document
 * is inline and must never navigate. Anything that tries to leave `about:blank`
 * (there is nothing in the scene that would, but a WebView is an execution
 * surface and should be pinned regardless) is refused by the whitelist rather
 * than trusted not to try.
 *
 * `key={reloadKey}` — only the EXERCISE changes the document. Play/pause,
 * speed and camera are pushed over `postMessage` into the already-running
 * scene, because remounting for those would drop a warm canvas, re-run setup
 * and flash a blank frame on every tap of a speed button.
 *
 * `androidLayerType="hardware"` — the software layer path renders a 2-D canvas
 * animation at a visibly lower frame rate on mid-range Android; the hardware
 * layer is what keeps the loop smooth.
 *
 * `onError`/`onHttpError` → `onFailure` — if the WebView itself cannot run the
 * document, the host swaps in its own themed fallback. The scene has its own
 * internal fallback for "canvas unavailable"; this one is for "the WebView
 * never got there at all", which the document cannot report on its own.
 */

import { useEffect, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { WebView } from 'react-native-webview';

import { useOptionalTheme } from '../../theme/ThemeProvider';
import type { CoachSurfaceProps } from './coachSurface';

/** Inline document only — the scene has no reason to navigate anywhere. */
const ORIGIN_WHITELIST = ['about:blank'] as const;

export function CoachSurface({
  html,
  reloadKey,
  message,
  onReady,
  onFailure,
  accessibilityLabel,
  height,
  background,
  testID,
}: CoachSurfaceProps) {
  const { colors, tokens } = useOptionalTheme();
  const webviewRef = useRef<WebView>(null);

  // Push state changes into the running scene instead of rebuilding it. `null`
  // means "nothing to say yet", which is the first render.
  useEffect(() => {
    if (message === null) return;
    webviewRef.current?.postMessage(message);
  }, [message]);

  return (
    <View
      testID={testID ?? 'coach-surface'}
      // ONE accessibility node for the whole surface: the canvas inside is
      // pixels, so the movement is described in words here and the WebView's
      // own subtree is hidden rather than announced as an unlabelled document.
      accessible
      accessibilityRole="image"
      accessibilityLabel={accessibilityLabel}
      style={{
        height,
        borderRadius: tokens.radii.lg,
        overflow: 'hidden',
        backgroundColor: background,
        borderWidth: 1,
        borderColor: colors.borderSoft,
      }}
    >
      <WebView
        ref={webviewRef}
        key={reloadKey}
        testID="coach-surface-webview"
        source={{ html }}
        originWhitelist={[...ORIGIN_WHITELIST]}
        onMessage={(event) => {
          // The scene posts `{"type":"ready"}` after its first drawn frame.
          // Parsing is guarded: a malformed payload must not take the screen
          // down, it should just leave the loading state up.
          try {
            const payload: unknown = JSON.parse(event.nativeEvent.data);
            if (
              typeof payload === 'object' &&
              payload !== null &&
              (payload as { type?: unknown }).type === 'ready'
            ) {
              onReady();
            }
          } catch {
            // Not JSON: nothing the host can act on.
          }
        }}
        onError={onFailure}
        onHttpError={onFailure}
        javaScriptEnabled
        // No storage, no cookies: the scene is stateless between mounts.
        domStorageEnabled={false}
        // The canvas fills the box and the page must not scroll or rubber-band,
        // or a drag-to-orbit gesture would fight the scroll view it sits in.
        scrollEnabled={false}
        bounces={false}
        // Nothing opens a window; refusing them removes the surface entirely.
        setSupportMultipleWindows={false}
        androidLayerType="hardware"
        style={[StyleSheet.absoluteFill, { backgroundColor: background }]}
      />
    </View>
  );
}
