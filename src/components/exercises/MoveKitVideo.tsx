/**
 * MoveKit's own 16:9 looping 3D clip for an exercise.
 *
 * WHY THIS IS THE SECOND VIEW AND NOT THE FIRST — MoveKit's clips are excellent
 * but they are pre-rendered MP4s of a generic grey mannequin at a fixed angle,
 * and `src/features/movekit/media.ts` can only hand back the twelve this
 * account actually licensed. The 3D Coach covers all 711 and is Coach Haleem,
 * so it leads; this is here for the member who wants to see MoveKit's studio
 * render of a movement they own.
 *
 * HOW THE CLIP IS PLAYED — straight off the rules in MoveKit's own React Native
 * guide, because each one is there for a reason:
 *
 *  - 16:9, enforced with `aspectRatio` rather than a fixed height. A square
 *    player crops the figure; these are landscape renders.
 *  - POSTER FIRST, video underneath. The poster covers the surface until the
 *    player reports it is actually playing, so there is never a black frame on
 *    the way in and never a blank box if the file fails to decode.
 *  - Muted, looping, inline, `audioMixingMode: 'mixWithOthers'`. The clips are
 *    silent, and a member training to their own music must not have it ducked
 *    or stopped by a silent exercise demo.
 *  - REDUCED MOTION keeps the poster up until the member taps. It does not
 *    remove the clip; it removes the autoplay. Same bargain `CoachModel3D`
 *    strikes.
 *  - `active` lets a list mount exactly one player and leave every other row on
 *    its poster, which is the difference between a smooth library scroll and a
 *    dozen decoders competing.
 *
 * WHAT IT DOES NOT DO — it never reaches the network. The only sources it will
 * play are the bundled `require()` assets in `licensedPack.generated.ts`. A
 * caller that gets `kind: 'none'` from the resolver should render the 3D Coach
 * or the locked notice instead, which is what `ExerciseDemo` does.
 */

import { useEvent } from 'expo';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useEffect, useState } from 'react';
import { Image, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import type { MoveKitLicensedMedia } from '../../features/movekit/media';
import { useOptionalTheme, useReducedMotion } from '../../theme/ThemeProvider';
import { PressableBase } from '../ui/PressableBase';
import { Text } from '../ui/Typography';

export type MoveKitVideoProps = {
  /** A LICENSED clip. Locked exercises never reach this component. */
  media: MoveKitLicensedMedia;
  /** The exercise's display name, for the accessibility label. */
  name: string;
  /** False keeps the player paused on its poster — one live player per list. */
  active?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
};

export function MoveKitVideo({ media, name, active = true, style, testID }: MoveKitVideoProps) {
  const { colors, tokens } = useOptionalTheme();
  const reduceMotion = useReducedMotion();
  const [tapped, setTapped] = useState(false);

  const player = useVideoPlayer(media.video, (instance) => {
    instance.loop = true;
    instance.muted = true;
    // Keeps the member's own music playing underneath a silent demo.
    instance.audioMixingMode = 'mixWithOthers';
  });

  const { status } = useEvent(player, 'statusChange', { status: player.status });
  const { isPlaying } = useEvent(player, 'playingChange', { isPlaying: player.playing });

  const failed = status === 'error';
  const shouldPlay = active && !failed && (!reduceMotion || tapped);

  useEffect(() => {
    // Wrapped: a player whose native view has already been released throws on
    // `play()`, and an unmounting list row must not take the screen with it.
    try {
      if (shouldPlay) player.play();
      else player.pause();
    } catch {
      // The player is gone; there is nothing to drive.
    }
  }, [shouldPlay, player]);

  // The poster stays on top until the clip is genuinely playing — and comes
  // back if it ever errors — so the box is never black and never empty.
  const showPoster = !isPlaying || failed;

  const hint = reduceMotion && !tapped ? ' Double tap to play.' : '';

  return (
    <PressableBase
      testID={testID ?? 'movekit-video'}
      onPress={reduceMotion && !tapped ? () => setTapped(true) : undefined}
      pressFeedback={reduceMotion && !tapped ? 'ds' : 'none'}
      accessible
      accessibilityRole="image"
      accessibilityLabel={`MoveKit 3D demonstration of the ${name.toLowerCase()}.${hint}`}
      // Layout NEVER goes in a style callback — see `PressableBase`.
      style={[
        {
          width: '100%',
          aspectRatio: 16 / 9,
          borderRadius: tokens.radii.lg,
          overflow: 'hidden',
          borderWidth: 1,
          borderColor: colors.borderSoft,
          backgroundColor: colors.bgSoft,
        },
        style,
      ]}
    >
      {failed ? null : (
        <VideoView
          player={player}
          style={StyleSheet.absoluteFill}
          nativeControls={false}
          contentFit="contain"
          testID="movekit-video-surface"
          // The wrapper above is the single accessibility node.
          accessible={false}
        />
      )}

      {showPoster ? (
        media.poster ? (
          <Image
            testID="movekit-video-poster"
            source={media.poster}
            accessible={false}
            resizeMode="contain"
            style={StyleSheet.absoluteFill}
          />
        ) : (
          <View
            testID="movekit-video-placeholder"
            style={[
              StyleSheet.absoluteFill,
              {
                alignItems: 'center',
                justifyContent: 'center',
                padding: tokens.space.lg,
                backgroundColor: colors.bgSoft,
              },
            ]}
          >
            <Text role="bodySm" tone="muted" align="center">
              {failed ? `${name} — this clip could not be played.` : name}
            </Text>
          </View>
        )
      ) : null}
    </PressableBase>
  );
}
