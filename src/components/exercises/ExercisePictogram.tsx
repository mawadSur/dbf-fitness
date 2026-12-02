import { Fragment } from 'react';
import { Image, View, type ImageSourcePropType, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';

import {
  keyFrameIndex,
  pictogramDrawing,
  pictogramPalette,
  type FrameDrawing,
  type PictogramPalette,
} from '../../features/exercises/drawing';
import { exercisePhotoFor, exercisePhotoLabel } from '../../features/exercises/photos';
import type { PictogramKey } from '../../features/exercises/pictograms';
import { resolveExerciseImageKey } from '../../features/exercises/resolve';
import { useOptionalTheme } from '../../theme/ThemeProvider';
import { svgAccessibilityProps } from '../ui/a11y';
import { HeroPanel } from '../ui/HeroPanel';
import { Icon } from '../ui/Icon';
import { Text } from '../ui/Typography';

/** The 56pt tile beside a checklist row (design system §3 touch rhythm). */
export const THUMB_SIZE = 56;
/** Design system §3: content never stretches past 640. */
export const HERO_MAX_WIDTH = 640;
/** Gap between a frame and the arrow that follows it. */
const FRAME_GAP = 4;
/** The smallest a hero frame is allowed to get before it stops being readable. */
export const HERO_FRAME_MIN_SIZE = 56;
/**
 * How far the thumb photo is zoomed past `cover`. The photos are full-body and
 * side-on with the figure already spanning most of its long axis, so a big
 * zoom would cut off a head or a pair of feet; 8% trims the bare studio wall
 * and floor at the edges and nothing that identifies the movement. One fixed
 * number for every photo, so a list of thumbs is framed identically.
 */
export const THUMB_PHOTO_SCALE = 1.08;
/** The rounded clip the hero photo sits in, inside the panel's own padding. */
export const HERO_PHOTO_RADIUS = 12;

export type ExercisePictogramProps = {
  /** A stored pictogram key; ignored when it is not one the registry knows. */
  imageKey?: string | null;
  /** The exercise name as the coach typed it. */
  name: string;
  /** `hero` = the sequence on the detail screen; `thumb` = the 56pt list tile. */
  variant: 'hero' | 'thumb';
  style?: StyleProp<ViewStyle>;
  testID?: string;
};

/** One posed frame. Purely decorative: the variant above names the whole thing. */
function Frame({
  frame,
  palette,
  size,
  viewBox,
  testID,
}: {
  frame: FrameDrawing;
  palette: PictogramPalette;
  /** A fixed side in points, or `'100%'` to fill an aspect-ratio'd cell. */
  size: number | string;
  viewBox: string;
  testID: string;
}) {
  return (
    <Svg width={size} height={size} viewBox={viewBox} testID={testID} {...svgAccessibilityProps()}>
      {frame.shapes.map((shape, index) => {
        const color = shape.role === 'ground' ? palette.ground : palette[shape.role];
        const opacity =
          shape.role === 'far'
            ? palette.farOpacity
            : shape.role === 'ground'
              ? palette.groundOpacity
              : 1;
        return shape.kind === 'circle' ? (
          <Circle
            key={index}
            cx={shape.cx}
            cy={shape.cy}
            r={shape.r}
            fill={color}
            fillOpacity={opacity}
          />
        ) : (
          <Path
            key={index}
            d={shape.d}
            stroke={color}
            strokeOpacity={opacity}
            strokeWidth={shape.width}
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
          />
        );
      })}
    </Svg>
  );
}

/** The thumb's single key frame, for an exercise with no photo. */
function ThumbDrawing({ drawingKey }: { drawingKey: PictogramKey }) {
  const { colors, scheme } = useOptionalTheme();
  const drawing = pictogramDrawing(drawingKey);
  const frame = drawing.frames[keyFrameIndex(drawing.frames.length)];
  return (
    <Frame
      frame={frame}
      palette={pictogramPalette(colors, scheme)}
      size={THUMB_SIZE}
      // Cropped to the figure: the full 100-unit box left a plank as a
      // smudge in the middle of an otherwise empty 56pt tile.
      viewBox={frame.croppedViewBox}
      testID="exercise-pictogram-frame-0"
    />
  );
}

/**
 * The thumb's photo: the whole tile, `cover`, nudged in by `THUMB_PHOTO_SCALE`.
 * The tile's own `overflow: hidden` + radius is the clip, so the zoom never
 * spills past the rounded corners. Decorative like the drawing: the tile above
 * already hides it from assistive tech, and `accessible={false}` keeps it from
 * becoming a focus stop on its own.
 */
function ThumbPhoto({ source }: { source: ImageSourcePropType }) {
  return (
    <Image
      testID="exercise-photo-thumb"
      source={source}
      accessible={false}
      resizeMode="cover"
      style={{
        width: THUMB_SIZE,
        height: THUMB_SIZE,
        transform: [{ scale: THUMB_PHOTO_SCALE }],
      }}
    />
  );
}

/**
 * The visual for an exercise: Coach Haleem's photo first, a drawing otherwise.
 *
 * PHOTOS FIRST — the name (or stored `imageKey`) is resolved to ONE registry
 * key exactly as before, and `exercisePhotoFor` is asked whether that key has a
 * bundled photo of the coach. "3 x slow incline push ups" and a stored
 * `push-up` key therefore land on the same photo, because they already landed
 * on the same drawing. Photos are bundled `require()` assets, so nothing is
 * fetched; the photo's box is sized from the layout alone (a fixed 56pt tile,
 * or `aspectRatio: 1` in the hero), so the space is reserved before the pixels
 * decode and nothing jumps when they do. The photos are shot on white: they
 * always sit inside a rounded clip on the themed tile or panel and are never
 * inverted, so in dark mode they read as a lit photo on a dark card rather
 * than as a hole in the screen.
 *
 * DRAWING FALLBACK — names without a photo (the category fallbacks and
 * `default`, i.e. anything the resolver does not know as a specific exercise)
 * keep the vector illustration. Every figure comes from
 * one mannequin with fixed limb lengths (`src/features/exercises/geometry.ts`),
 * so the whole set looks like one family, and an unknown exercise name degrades
 * to a category drawing rather than to a blank box. This is synchronous vector
 * output, so there is no skeleton and no layout jump when a list scrolls.
 */
export function ExercisePictogram({ imageKey, name, variant, style, testID }: ExercisePictogramProps) {
  const { colors, scheme } = useOptionalTheme();
  const key = resolveExerciseImageKey({ imageKey, name });
  const photo = exercisePhotoFor(key);

  if (variant === 'thumb') {
    return (
      <View
        testID={testID ?? 'exercise-pictogram-thumb'}
        // Decorative: the exercise name always sits next to the tile, so
        // announcing the drawing (or the photo) as well would read the row
        // out twice.
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={[
          {
            width: THUMB_SIZE,
            height: THUMB_SIZE,
            borderRadius: 12,
            overflow: 'hidden',
            borderWidth: 1,
            borderColor: colors.borderSoft,
            backgroundColor: colors.bgSoft,
            alignItems: 'center',
            justifyContent: 'center',
          },
          style,
        ]}
      >
        {photo ? <ThumbPhoto source={photo} /> : <ThumbDrawing drawingKey={key} />}
      </View>
    );
  }

  if (photo) {
    return (
      <HeroPanel
        padding={16}
        testID={testID ?? 'exercise-pictogram-hero'}
        style={[{ maxWidth: HERO_MAX_WIDTH, width: '100%' }, style]}
      >
        {/*
          One square photo rather than a frame sequence. Its box is
          `width: 100%` + `aspectRatio: 1`, so the height follows from the panel
          width in the SAME layout pass — the same no-jump rule the drawing
          cells below follow — and a bundled asset needs no loading state.
        */}
        <View
          testID="exercise-photo-hero-clip"
          style={{
            width: '100%',
            borderRadius: HERO_PHOTO_RADIUS,
            overflow: 'hidden',
            borderWidth: 1,
            borderColor: colors.borderSoft,
            backgroundColor: colors.bgSoft,
          }}
        >
          <Image
            testID="exercise-photo-hero"
            source={photo}
            accessible
            accessibilityRole="image"
            accessibilityLabel={exercisePhotoLabel(key)}
            resizeMode="cover"
            style={{ width: '100%', aspectRatio: 1 }}
          />
        </View>
      </HeroPanel>
    );
  }

  const drawing = pictogramDrawing(key);
  const palette = pictogramPalette(colors, scheme);
  const count = drawing.frames.length;

  return (
    <HeroPanel
      padding={16}
      testID={testID ?? 'exercise-pictogram-hero'}
      style={[{ maxWidth: HERO_MAX_WIDTH, width: '100%' }, style]}
    >
      {/*
        The frames used to be drawn at a placeholder 96pt until `onLayout`
        reported the panel width, then re-drawn at the real size — a visible
        jump of the whole hero on every exercise screen. Now each frame is a
        flex cell with `aspectRatio: 1`, so its height follows from its width
        in the SAME layout pass: the space is reserved before anything is
        painted and nothing moves afterwards (design system §8).
      */}
      <View
        accessible
        accessibilityRole="image"
        accessibilityLabel={`Illustration: ${drawing.alt}`}
        style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center' }}
      >
        {drawing.frames.map((frame, index) => (
          <Fragment key={index}>
            {index > 0 ? (
              // Arrows sit OUTSIDE the flex cells so every frame gets the same
              // width; inside them the first frame would be one arrow wider.
              <View style={{ paddingHorizontal: FRAME_GAP, alignSelf: 'center' }}>
                <Icon name="chevron-right" size={20} color={colors.textMuted} />
              </View>
            ) : null}
            <View style={{ flex: 1, alignItems: 'center' }}>
              <View
                testID={`exercise-pictogram-cell-${index}`}
                style={{ width: '100%', aspectRatio: 1, minWidth: HERO_FRAME_MIN_SIZE }}
              >
                <Frame
                  frame={frame}
                  palette={palette}
                  size="100%"
                  viewBox={`0 0 ${drawing.viewBox} ${drawing.viewBox}`}
                  testID={`exercise-pictogram-frame-${index}`}
                />
              </View>
              {count > 1 ? (
                <Text role="caption" color={colors.textMuted}>
                  {index + 1}
                </Text>
              ) : null}
            </View>
          </Fragment>
        ))}
      </View>
    </HeroPanel>
  );
}
