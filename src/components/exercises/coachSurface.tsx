/**
 * The platform-split SURFACE the 3D Coach scene is drawn on — and the default
 * (neither-native-nor-web) implementation.
 *
 * WHY THE SPLIT IS HERE AND NOT IN `CoachModel3D` — the chrome around the scene
 * (the segmented camera buttons, play/pause, the speed control, the loading and
 * failure states, the screen-reader description) is identical on every
 * platform and is a lot of code. Only the HOST for the document differs:
 *
 *   - `coachSurface.native.tsx` → `react-native-webview`, which is a native
 *     view and does not exist on web at all.
 *   - `coachSurface.web.tsx`    → a plain `<iframe srcDoc>`, because
 *     react-native-web has no WebView and an iframe is the browser's own
 *     sandbox for exactly this.
 *
 * Splitting only the surface means `CoachModel3D.tsx` is written once and
 * neither platform bundles the other's host. It is the same pattern
 * `src/services/video/agoraModule.ts` / `.native.ts` already uses for the
 * native Agora module, for the same reason.
 *
 * THIS file is the fallback Metro picks when a platform matches neither
 * `.native` nor `.web`, and it is also what TypeScript resolves `./coachSurface`
 * to — so the types below are the contract both real implementations must
 * satisfy. Its own render is a deliberate, styled "3D is not available here"
 * panel rather than a crash or an empty box: a surface that cannot host a
 * document should still tell the member what they are missing.
 */

import { View } from 'react-native';

import { useOptionalTheme } from '../../theme/ThemeProvider';
import { Text } from '../ui/Typography';

/** What the host tells the surface. The document itself is already built. */
export type CoachSurfaceProps = {
  /** A complete, self-contained HTML document from `coachSceneHtml`. */
  html: string;
  /**
   * Bumped by the host whenever `html` is rebuilt for a NEW exercise.
   *
   * The scene applies play/pause/speed/camera changes in place over its message
   * channel, so re-mounting for those would throw away a warm canvas and flash.
   * Changing the exercise is the one case where the document genuinely has to
   * be reloaded, and this key is how the host says so.
   */
  reloadKey: string;
  /** Serialised `{playing, speed, camera, animationId, reduceMotion}` partial. */
  message: string | null;
  /** Fired once the scene has drawn its first frame. */
  onReady: () => void;
  /** Fired when the host could not load or run the document at all. */
  onFailure: () => void;
  /** Read in place of the canvas — the movement in words. */
  accessibilityLabel: string;
  height: number;
  /** Themed page colour, passed through so the document matches the app. */
  background: string;
  testID?: string;
};

export function CoachSurface({ accessibilityLabel, height, background, testID }: CoachSurfaceProps) {
  const { colors, tokens } = useOptionalTheme();

  return (
    <View
      testID={testID ?? 'coach-surface-unsupported'}
      accessible
      accessibilityRole="image"
      accessibilityLabel={accessibilityLabel}
      style={{
        height,
        borderRadius: tokens.radii.lg,
        overflow: 'hidden',
        alignItems: 'center',
        justifyContent: 'center',
        padding: tokens.space.lg,
        backgroundColor: background,
        borderWidth: 1,
        borderColor: colors.borderSoft,
      }}
    >
      <Text role="bodySm" tone="muted" align="center">
        The 3D coach needs a browser view, which this platform does not provide. The video and photo
        views still work.
      </Text>
    </View>
  );
}
