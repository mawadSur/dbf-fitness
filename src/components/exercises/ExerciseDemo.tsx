/**
 * The demonstration block on an exercise screen: one visual, and the switch
 * between the ways of showing it.
 *
 * WHY A SWITCH AT ALL, AND WHY 3D FIRST — DBF now has three genuinely different
 * demonstrations of a movement, and each is better than the others at something:
 *
 *   3D Coach    — Coach Haleem performing it in real time, orbitable, slowable.
 *                 Available for EVERY exercise, because
 *                 `src/features/coach3d/resolve.ts` maps all 711 catalogue rows
 *                 onto one of twenty animations. It leads for that reason: it
 *                 is the only view that is never missing.
 *   MoveKit Video — MoveKit's studio-rendered 16:9 clip. Sharper and more
 *                 anatomically exact than a procedural scene, but it is a
 *                 generic grey mannequin at one fixed angle, and only the
 *                 twelve clips this account licensed can be shown at all.
 *   Coach Photo  — the real photograph of Coach Haleem, for the eight DBF core
 *                 movements he has been shot doing. A real person beats any
 *                 render, but there are only eight and they are a single frame.
 *
 * So the order is availability-first: 3D always, then the two that are often
 * absent. A view with nothing behind it stays VISIBLE and DISABLED rather than
 * vanishing — see `SegmentedControl` — so the control does not reflow as the
 * member moves between exercises, and they can see that a MoveKit clip is a
 * thing that exists for some exercises even when this one has none.
 *
 * WHY THE SWITCH DISAPPEARS WHEN THERE IS ONLY ONE VIEW — a segmented control
 * with a single enabled option is noise. With no licensed clip and no photo,
 * which is the common case, the member just gets the 3D Coach.
 */

import { useCallback, useMemo, useState } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';

import type { CoachAnimationId, CoachProp } from '../../features/coach3d/animations';
import {
  exercisePhotoFor,
  hasExercisePhoto,
  resolveExerciseImageKey,
} from '../../features/exercises';
import { moveKitPurchaseUrl, resolveMoveKitMedia } from '../../features/movekit/media';
import { useOptionalTheme } from '../../theme/ThemeProvider';
import { couldNotOpenMessage, openExternal } from '../legal/openExternal';
import { Button } from '../ui/Button';
import { SegmentedControl, type SegmentedOption } from '../ui/SegmentedControl';
import { Text } from '../ui/Typography';
import { CoachModel3D } from './CoachModel3D';
import { ExercisePictogram } from './ExercisePictogram';
import { MoveKitVideo } from './MoveKitVideo';

export type ExerciseDemoView = 'coach3d' | 'video' | 'photo';

export type ExerciseDemoProps = {
  /** The exercise's display name, as the member sees it. */
  name: string;
  /** MoveKit slug, when this exercise has been matched to the catalogue. */
  slug?: string | null;
  /** Which 3D animation to perform; from `resolveCoachAnimation`. */
  animationId: CoachAnimationId;
  /** Props for the 3D scene; from `resolveCoachProps`. */
  coachProps?: readonly CoachProp[];
  /** DBF's stored pictogram key, which decides whether a coach photo exists. */
  imageKey?: string | null;
  height?: number;
  style?: StyleProp<ViewStyle>;
  testID?: string;
};

export function ExerciseDemo({
  name,
  slug,
  animationId,
  coachProps,
  imageKey,
  height,
  style,
  testID,
}: ExerciseDemoProps) {
  const { tokens } = useOptionalTheme();

  // Which views actually have something behind them. Both lookups are pure and
  // synchronous — a bundled clip table and a bundled photo table — so there is
  // no loading state to design around.
  const media = useMemo(() => (slug ? resolveMoveKitMedia(slug) : null), [slug]);
  const photoKey = useMemo(() => resolveExerciseImageKey({ imageKey, name }), [imageKey, name]);

  const hasVideo = media?.kind === 'licensed';
  const hasPhoto = hasExercisePhoto(photoKey) && exercisePhotoFor(photoKey) !== null;
  const purchaseUrl = slug && media?.kind === 'none' ? moveKitPurchaseUrl(slug) : null;

  const [view, setView] = useState<ExerciseDemoView>('coach3d');
  const [linkFailed, setLinkFailed] = useState(false);

  const options: readonly SegmentedOption<ExerciseDemoView>[] = useMemo(
    () => [
      { value: 'coach3d', label: '3D Coach' },
      { value: 'video', label: 'MoveKit Video', disabled: !hasVideo },
      { value: 'photo', label: 'Coach Photo', disabled: !hasPhoto },
    ],
    [hasPhoto, hasVideo],
  );

  // A control with one enabled option is noise, so it is not rendered.
  const switchable = hasVideo || hasPhoto;
  // Belt and braces: if the member had the video selected and then navigated to
  // an exercise with no clip, fall back rather than render an empty box.
  const effective: ExerciseDemoView =
    (view === 'video' && !hasVideo) || (view === 'photo' && !hasPhoto) ? 'coach3d' : view;

  const openPurchase = useCallback(() => {
    if (!purchaseUrl) return;
    // `openExternal` never throws and reports whether anything actually opened,
    // so a device with no browser gets the address in words rather than a dead
    // tap — the same contract every other outbound link in the app honours.
    void openExternal(purchaseUrl).then((opened) => setLinkFailed(!opened));
  }, [purchaseUrl]);

  return (
    <View testID={testID ?? 'exercise-demo'} style={[{ gap: tokens.space.md }, style]}>
      {switchable ? (
        <SegmentedControl<ExerciseDemoView>
          options={options}
          value={effective}
          onChange={setView}
          accessibilityLabel="How to view this exercise"
          testID="exercise-demo-switch"
        />
      ) : null}

      {effective === 'video' && media?.kind === 'licensed' ? (
        <MoveKitVideo media={media} name={name} testID="exercise-demo-video" />
      ) : null}

      {effective === 'photo' ? (
        <ExercisePictogram
          imageKey={imageKey}
          name={name}
          variant="hero"
          testID="exercise-demo-photo"
        />
      ) : null}

      {effective === 'coach3d' ? (
        <CoachModel3D
          // A new exercise is a FRESH viewer — React's own answer to "reset all
          // of that component's state when this prop changes", which is why
          // `CoachModel3D` needs no resetting effect of its own.
          key={animationId}
          animationId={animationId}
          props={coachProps}
          exerciseName={name}
          height={height}
          testID="exercise-demo-coach3d"
        />
      ) : null}

      {/*
        The honest note for the 699 exercises whose MoveKit clip this account
        does not own. It is a quiet line and a link out, never a price — MoveKit
        prices by country, so the app links to the page and lets it say.
      */}
      {purchaseUrl ? (
        <View style={{ gap: tokens.space.xs }}>
          <Text role="caption" tone="muted">
            MoveKit&apos;s studio clip for this movement is part of a pack DBF has not licensed. The
            3D Coach above demonstrates it either way.
          </Text>
          <Button
            label="View on MoveKit"
            variant="ghost"
            size="sm"
            trailingIcon="external-link"
            onPress={openPurchase}
            accessibilityLabel={`View ${name} on MoveKit, opens in your browser`}
            testID="exercise-demo-unlock"
          />
          {linkFailed ? (
            <Text role="caption" tone="warning" testID="exercise-demo-unlock-failed">
              {couldNotOpenMessage(purchaseUrl)}
            </Text>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}
