/**
 * Web host for the 3D Coach scene: a sandboxed `<iframe srcDoc>`.
 *
 * See `./coachSurface.tsx` for why only the surface is platform-split and for
 * the prop contract this file implements.
 *
 * WHY AN IFRAME RATHER THAN DRAWING INTO THE PAGE — the scene is one
 * self-contained document that owns a `<canvas>`, a `requestAnimationFrame`
 * loop and its own pointer handlers. Mounting it into the host page would mean
 * its global listeners and its loop live in the same window as the app, where a
 * stray handler can swallow a scroll or keep running after React unmounts the
 * view. An iframe gives it a real boundary: unmounting the element kills the
 * document, its loop and its listeners together, with nothing to clean up.
 *
 * `sandbox="allow-scripts"` and NOTHING ELSE — the scene needs to run its own
 * JavaScript and needs no other capability. Deliberately absent:
 *   - `allow-same-origin`, so the frame gets an opaque origin and cannot reach
 *     the parent's DOM, storage or cookies. Granting both `allow-scripts` and
 *     `allow-same-origin` to a same-origin `srcDoc` frame would let it remove
 *     its own sandbox, which defeats the point.
 *   - `allow-top-navigation`, `allow-popups`, `allow-forms`, `allow-modals`.
 * The consequence is handled rather than worked around: an opaque-origin frame
 * cannot `postMessage` to a named parent, so the READY handshake below accepts
 * a message whose `source` is this frame's own `contentWindow`, and the scene
 * posts with `parent.postMessage(payload, '*')` — safe because the payload is a
 * fixed, non-secret `{"type":"ready"}`.
 *
 * `srcDoc` and not a blob URL: a blob URL is a network-ish fetch the browser
 * can be configured to block, and it would leak an object URL per exercise.
 * `srcDoc` keeps the aeroplane-mode guarantee the whole feature rests on.
 */

import { useEffect, useRef } from 'react';
import { View } from 'react-native';

import { useOptionalTheme } from '../../theme/ThemeProvider';
import type { CoachSurfaceProps } from './coachSurface';

/** Scripts only. See the note above for every capability deliberately withheld. */
const SANDBOX = 'allow-scripts';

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
  const frameRef = useRef<HTMLIFrameElement | null>(null);

  // The scene's own ready signal. Scoped to THIS frame's window so another
  // iframe on the page (or the app itself) cannot spoof it.
  useEffect(() => {
    function handle(event: MessageEvent) {
      const frame = frameRef.current;
      if (!frame || event.source !== frame.contentWindow) return;
      try {
        const payload: unknown =
          typeof event.data === 'string' ? JSON.parse(event.data) : event.data;
        if (
          typeof payload === 'object' &&
          payload !== null &&
          (payload as { type?: unknown }).type === 'ready'
        ) {
          onReady();
        }
      } catch {
        // Not a scene message.
      }
    }
    window.addEventListener('message', handle);
    return () => window.removeEventListener('message', handle);
  }, [onReady]);

  // Push state changes into the running scene instead of rebuilding it. The
  // frame has an opaque origin, so `'*'` is the only usable target — the
  // payload is the viewer's own non-secret control state.
  useEffect(() => {
    if (message === null) return;
    frameRef.current?.contentWindow?.postMessage(message, '*');
  }, [message]);

  return (
    <View
      testID={testID ?? 'coach-surface'}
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
      {/*
        Rendered as a raw DOM element: this file only ever runs on web, where
        react-native-web passes unknown intrinsics straight through. The frame
        is `aria-hidden` because the `View` above already carries the one
        meaningful label — otherwise a screen reader would announce an
        unlabelled document inside a described image.
      */}
      <iframe
        ref={frameRef}
        key={reloadKey}
        data-testid="coach-surface-iframe"
        title={accessibilityLabel}
        aria-hidden
        srcDoc={html}
        sandbox={SANDBOX}
        onError={onFailure}
        style={{
          width: '100%',
          height: '100%',
          border: 'none',
          display: 'block',
          backgroundColor: background,
        }}
      />
    </View>
  );
}
