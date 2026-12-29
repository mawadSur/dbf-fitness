/**
 * The interactive 3D Coach Haleem viewer: the scene surface plus every control
 * the member drives it with.
 *
 * WHY A REAL-TIME 3D COACH AND NOT JUST MOVEKIT'S CLIPS — MoveKit's previews
 * are pre-rendered MP4s of a generic grey mannequin at one fixed angle, and
 * only twelve of the 711 are licensed for this account anyway (see
 * `src/features/movekit/media.ts`). A procedural scene fixes both at once: it
 * is COACH HALEEM rather than a mannequin, it can be orbited to the angle that
 * actually answers the member's question ("where are my knees meant to be?"),
 * it can be slowed to half speed, and because `src/features/coach3d/resolve.ts`
 * maps any catalogue row onto one of twenty movements, EVERY exercise has a
 * demonstration — not just the twelve with a clip. That is why this is the
 * DEFAULT view on the exercise screens and the video is the alternative.
 *
 * WHAT IS SHARED AND WHAT IS SPLIT — all of the chrome below is written once;
 * only the host for the HTML document is platform-split, into
 * `./coachSurface.native.tsx` (WebView) and `./coachSurface.web.tsx` (sandboxed
 * iframe). See `./coachSurface.tsx` for that contract.
 *
 * WHY THE DOCUMENT IS NOT REBUILT ON EVERY CONTROL PRESS — `coachSceneHtml` is
 * memoised on the exercise alone, and play/pause, speed and camera are pushed
 * into the LIVE scene over its message channel. Rebuilding the document would
 * remount the host, discard a warm canvas and flash a blank frame every time
 * someone tapped 1.5x. `reloadKey` is what tells the surface that this time the
 * document really did change.
 *
 * NO SYNCHRONISING EFFECTS — this component holds NOTHING that mirrors a prop.
 * Two consequences worth spelling out, because the obvious implementations of
 * both are wrong:
 *
 *  1. `playing` and `camera` are DERIVED from a nullable override
 *     (`override ?? the default`) rather than seeded into state and then reset
 *     by an effect. Seeding was actually broken, not merely unfashionable:
 *     `useReducedMotion()` resolves ASYNCHRONOUSLY (it awaits
 *     `AccessibilityInfo.isReduceMotionEnabled`), so a `useState(!reduceMotion)`
 *     captures `true` on the first render and never hears that the member had
 *     the setting on all along. Deriving means the answer corrects itself the
 *     moment it arrives, and the member's own later choice still wins.
 *  2. `ready`/`failed` are keyed by `reloadKey` instead of being cleared in an
 *     effect, so a new document starts in its loading state by construction and
 *     a stale `ready: true` from the previous document cannot leak through.
 *
 * A NEW EXERCISE is a fresh viewer: `ExerciseDemo` passes `key={animationId}`,
 * which is React's own answer to "reset all of this component's state when that
 * prop changes" and costs one remount rather than five setState calls.
 */

import { useCallback, useMemo, useState } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';

import {
  getCoachAnimation,
  type CoachAnimationId,
  type CoachCamera,
  type CoachProp,
} from '../../features/coach3d/animations';
import { coachSceneHtml } from '../../features/coach3d/scene';
import { useOptionalTheme, useReducedMotion } from '../../theme/ThemeProvider';
import { Button } from '../ui/Button';
import { SegmentedControl, type SegmentedOption } from '../ui/SegmentedControl';
import { Text } from '../ui/Typography';
import { CoachSurface } from './coachSurface';

/** 16:9-ish but a little taller, so a standing figure is not cropped at the knees. */
export const COACH_VIEWER_HEIGHT = 300;

/** The three playback speeds, as the segmented control's values. */
export const COACH_SPEEDS = ['0.5', '1', '1.5'] as const;
export type CoachSpeed = (typeof COACH_SPEEDS)[number];

const SPEED_OPTIONS: readonly SegmentedOption<CoachSpeed>[] = [
  { value: '0.5', label: '0.5x' },
  { value: '1', label: '1x' },
  { value: '1.5', label: '1.5x' },
];

const CAMERA_OPTIONS: readonly SegmentedOption<CoachCamera>[] = [
  { value: 'three-quarter', label: '3/4' },
  { value: 'front', label: 'Front' },
  { value: 'side', label: 'Side' },
];

/** Which document a load result belongs to, so a stale `ready` cannot leak. */
type LoadState = { key: string; ready: boolean; failed: boolean };

export type CoachModel3DProps = {
  /** Which movement to perform; from `resolveCoachAnimation`. */
  animationId: CoachAnimationId;
  /**
   * Props to build, overriding the animation's own defaults.
   *
   * The resolver derives these from the exercise's real `equipment`, so a
   * "Dumbbell Bench Press" gets a bench and dumbbells where the generic
   * `bench-press` animation would have built a barbell.
   */
  props?: readonly CoachProp[];
  /** Named in the caption under the scene, so the member knows what they are watching. */
  exerciseName?: string;
  height?: number;
  /** False embeds the scene with no controls (a list preview). */
  showControls?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
};

export function CoachModel3D({
  animationId,
  props,
  exerciseName,
  height = COACH_VIEWER_HEIGHT,
  showControls = true,
  style,
  testID,
}: CoachModel3DProps) {
  const { colors, tokens, scheme } = useOptionalTheme();
  const reduceMotion = useReducedMotion();
  const animation = getCoachAnimation(animationId);

  /*
   * `null` means "no choice made yet, use the default". See the header note:
   * this is what lets a late-arriving `reduceMotion` still take effect while
   * keeping the member's explicit choice once they have made one.
   */
  const [playingOverride, setPlayingOverride] = useState<boolean | null>(null);
  const [cameraOverride, setCameraOverride] = useState<CoachCamera | null>(null);
  const [speed, setSpeed] = useState<CoachSpeed>('1');
  /**
   * Whether the member has touched any control.
   *
   * It gates the message channel: a scene is BUILT with its opening state, so
   * posting that same state back the instant it mounts is a wasted round trip
   * and, on a slow WebView, can arrive before the listener is installed. It is
   * tracked explicitly rather than inferred from the overrides, because
   * "changed the speed to 1.5x and back to 1x" is still an interaction and must
   * not silently stop the channel.
   */
  const [interacted, setInteracted] = useState(false);

  const playing = playingOverride ?? !reduceMotion;
  const camera = cameraOverride ?? animation.camera;

  const sceneProps = useMemo(
    () => (props && props.length > 0 ? props : animation.props),
    [props, animation.props],
  );

  // The document depends ONLY on things that require a reload. Play/pause,
  // speed and camera are intentionally absent: they travel over the message
  // channel instead. `background` and `scheme` are in, because a theme switch
  // genuinely has to repaint the scene.
  const html = useMemo(
    () =>
      coachSceneHtml({
        animationId,
        props: sceneProps,
        camera: animation.camera,
        playing: !reduceMotion,
        speed: 1,
        background: colors.bgSoft,
        scheme,
        reduceMotion,
      }),
    [animationId, sceneProps, animation.camera, reduceMotion, colors.bgSoft, scheme],
  );

  const reloadKey = `${animationId}:${scheme}:${sceneProps.join(',')}`;

  const [loadState, setLoadState] = useState<LoadState>({
    key: reloadKey,
    ready: false,
    failed: false,
  });
  // Keyed, not reset: a result that belongs to a previous document is ignored
  // rather than cleared after the fact.
  const ready = loadState.key === reloadKey && loadState.ready;
  const failed = loadState.key === reloadKey && loadState.failed;

  // `null` until the member actually changes something — see `interacted`.
  const message = useMemo(
    () =>
      interacted
        ? JSON.stringify({ playing, speed: Number(speed), camera, animationId, reduceMotion })
        : null,
    [interacted, playing, speed, camera, animationId, reduceMotion],
  );

  const onReady = useCallback(
    () => setLoadState({ key: reloadKey, ready: true, failed: false }),
    [reloadKey],
  );
  const onFailure = useCallback(
    () => setLoadState({ key: reloadKey, ready: false, failed: true }),
    [reloadKey],
  );

  const togglePlaying = useCallback(() => {
    setInteracted(true);
    setPlayingOverride((current) => !(current ?? !reduceMotion));
  }, [reduceMotion]);

  const changeSpeed = useCallback((next: CoachSpeed) => {
    setInteracted(true);
    setSpeed(next);
  }, []);

  const changeCamera = useCallback((next: CoachCamera) => {
    setInteracted(true);
    setCameraOverride(next);
  }, []);

  const label = exerciseName
    ? `${animation.description} Shown for ${exerciseName}.`
    : animation.description;

  return (
    <View testID={testID ?? 'coach-3d'} style={[{ gap: tokens.space.md }, style]}>
      <View>
        {failed ? (
          <View
            testID="coach-3d-failed"
            accessible
            accessibilityRole="image"
            accessibilityLabel={label}
            style={{
              height,
              borderRadius: tokens.radii.lg,
              borderWidth: 1,
              borderColor: colors.borderSoft,
              backgroundColor: colors.bgSoft,
              alignItems: 'center',
              justifyContent: 'center',
              padding: tokens.space.lg,
              gap: tokens.space.sm,
            }}
          >
            <Text role="label" align="center">
              {animation.label}
            </Text>
            <Text role="bodySm" tone="muted" align="center">
              The 3D view could not start on this device. The written cues below still describe the
              movement.
            </Text>
          </View>
        ) : (
          <CoachSurface
            html={html}
            reloadKey={reloadKey}
            message={message}
            onReady={onReady}
            onFailure={onFailure}
            accessibilityLabel={label}
            height={height}
            background={colors.bgSoft}
            testID="coach-3d-surface"
          />
        )}

        {/*
          The loading veil sits OVER the surface rather than replacing it, so the
          document keeps loading underneath instead of being unmounted and
          restarted. It is hidden from assistive tech because the surface it
          covers already carries the one meaningful label.
        */}
        {!ready && !failed ? (
          <View
            testID="coach-3d-loading"
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            pointerEvents="none"
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
              borderRadius: tokens.radii.lg,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: colors.bgSoft,
            }}
          >
            <Text role="bodySm" tone="muted">
              Loading Coach Haleem…
            </Text>
          </View>
        ) : null}
      </View>

      {showControls ? (
        <View style={{ gap: tokens.space.sm }} testID="coach-3d-controls">
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: tokens.space.sm }}>
            <Button
              label={playing ? 'Pause' : 'Play'}
              leadingIcon={playing ? 'pause' : 'play'}
              variant="secondary"
              size="sm"
              onPress={togglePlaying}
              accessibilityLabel={
                playing ? 'Pause the 3D demonstration' : 'Play the 3D demonstration'
              }
              testID="coach-3d-play"
            />
            <SegmentedControl<CoachSpeed>
              options={SPEED_OPTIONS}
              value={speed}
              onChange={changeSpeed}
              accessibilityLabel="Playback speed"
              testID="coach-3d-speed"
              style={{ flex: 1 }}
            />
          </View>
          <SegmentedControl<CoachCamera>
            options={CAMERA_OPTIONS}
            value={camera}
            onChange={changeCamera}
            accessibilityLabel="Camera angle"
            testID="coach-3d-camera"
          />
          <Text role="caption" tone="muted">
            Drag the model to orbit the camera.
          </Text>
        </View>
      ) : null}
    </View>
  );
}
