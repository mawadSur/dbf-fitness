import { screen } from '@testing-library/react-native';

import { pictogramPalette } from '../../features/exercises/drawing';
import {
  EXERCISE_PHOTO_KEYS,
  EXERCISE_PHOTOS,
  exercisePhotoLabel,
  hasExercisePhoto,
} from '../../features/exercises/photos';
import { pictograms, PICTOGRAM_KEYS } from '../../features/exercises/pictograms';
import type { ThemeName } from '../../theme/tokens';
import {
  BOTH_THEMES,
  colorsFor,
  flattenStyle,
  INCLUDING_HIDDEN,
  layoutTo,
  renderInTheme,
  svgFills,
  svgStrokes,
} from '../ui/testing';
import {
  ExercisePictogram,
  HERO_FRAME_MIN_SIZE,
  HERO_MAX_WIDTH,
  HERO_PHOTO_RADIUS,
  THUMB_PHOTO_SCALE,
  THUMB_SIZE,
} from './ExercisePictogram';

/*
 * The drawing tests below use names that resolve to a CATEGORY drawing
 * (a hamstring stretch -> mobility, a shoulder press -> strength), because every
 * specific exercise now has a photo of Coach Haleem and a photographed exercise
 * no longer draws at all. The photo path has its own block further down.
 */
describe('ExercisePictogram — hero', () => {
  it('names the drawing for a screen reader with the full alt sentence', async () => {
    await renderInTheme(<ExercisePictogram name="Hamstring Stretch" variant="hero" />);
    const image = screen.getByRole('image');
    expect(image.props.accessibilityLabel).toBe(
      `Illustration: ${pictograms.mobility.alt}`,
    );
    expect(image.props.accessibilityLabel).toMatch(/front knee bent about 90 degrees/);
  });

  it('draws one frame per pose with a step number and an arrow between them', async () => {
    await renderInTheme(
      <ExercisePictogram name="Dumbbell Shoulder Press" variant="hero" />,
      'light',
    );
    expect(pictograms.strength.frames).toHaveLength(2);
    expect(screen.getByTestId('exercise-pictogram-frame-0', INCLUDING_HIDDEN)).toBeTruthy();
    expect(screen.getByTestId('exercise-pictogram-frame-1', INCLUDING_HIDDEN)).toBeTruthy();
    expect(screen.queryByTestId('exercise-pictogram-frame-2', INCLUDING_HIDDEN)).toBeNull();
    expect(screen.getByText('1')).toBeTruthy();
    expect(screen.getByText('2')).toBeTruthy();
    // One arrow for two frames.
    expect(screen.getAllByTestId('icon-chevron-right', INCLUDING_HIDDEN)).toHaveLength(1);
  });

  it('never stretches past the 640 content width', async () => {
    await renderInTheme(<ExercisePictogram name="Plank Hold" variant="hero" />);
    expect(flattenStyle(screen.getByTestId('exercise-pictogram-hero').props.style).maxWidth).toBe(
      HERO_MAX_WIDTH,
    );
  });

  it('reserves each frame by aspect ratio, so the hero never jumps on measure', async () => {
    await renderInTheme(<ExercisePictogram name="Dumbbell Shoulder Press" variant="hero" />);

    // The cell derives its HEIGHT from its width in the same layout pass; the
    // frames used to be drawn at a placeholder 96pt and resized afterwards.
    for (const index of [0, 1]) {
      const cell = flattenStyle(
        screen.getByTestId(`exercise-pictogram-cell-${index}`, INCLUDING_HIDDEN).props.style,
      );
      expect(cell.aspectRatio).toBe(1);
      expect(cell.width).toBe('100%');
      expect(cell.minWidth).toBe(HERO_FRAME_MIN_SIZE);
    }

    // The svg fills its cell, so the size is settled by the cell, not by a
    // measurement that arrives a frame later.
    const frame = screen.getByTestId('exercise-pictogram-frame-0', INCLUDING_HIDDEN);
    expect([frame.props.width, frame.props.height]).toEqual(['100%', '100%']);

    // And there is nothing left to re-measure: no onLayout means no second
    // pass, which is what removes the jump rather than merely hiding it.
    expect(screen.getByRole('image').props.onLayout).toBeUndefined();
    await expect(layoutTo(screen.getByRole('image'), 296, 120)).rejects.toThrow(
      'no onLayout handler',
    );
  });

  it('splits the row evenly between the frames, with the arrows outside the cells', async () => {
    // Equal flex cells: inside them, frame 0 would be one arrow wider.
    await renderInTheme(<ExercisePictogram name="Dumbbell Shoulder Press" variant="hero" />);
    for (const index of [0, 1]) {
      const cell = screen.getByTestId(`exercise-pictogram-cell-${index}`, INCLUDING_HIDDEN);
      expect(flattenStyle(cell.parent?.props.style).flex).toBe(1);
    }
  });

  it.each(BOTH_THEMES)('uses only theme colours in %s', async (scheme: ThemeName) => {
    const colors = colorsFor(scheme);
    const palette = pictogramPalette(colors, scheme);
    await renderInTheme(
      <ExercisePictogram name="Hamstring Stretch" variant="hero" />,
      scheme,
    );
    const frame = screen.getByTestId('exercise-pictogram-frame-0', INCLUDING_HIDDEN);
    const allowed = new Set([palette.near, palette.far, palette.ground].map((c) => c.toUpperCase()));
    for (const stroke of svgStrokes(frame)) {
      if (stroke) expect(allowed).toContain(stroke.toUpperCase());
    }
    for (const fill of svgFills(frame)) {
      if (fill && fill !== '#000000') expect(allowed).toContain(fill.toUpperCase());
    }
  });

  it('hides the individual frames from assistive tech (the wrapper is the image)', async () => {
    await renderInTheme(<ExercisePictogram name="Dumbbell Shoulder Press" variant="hero" />);
    const frame = screen.getByTestId('exercise-pictogram-frame-0', INCLUDING_HIDDEN);
    expect(frame.props.accessibilityElementsHidden ?? frame.props['aria-hidden']).toBeTruthy();
  });
});

describe('ExercisePictogram — thumb', () => {
  it('is a 56pt tile and is decorative, because the name sits beside it', async () => {
    await renderInTheme(
      <ExercisePictogram name="Mountain Climbers" variant="thumb" />,
    );
    const tile = screen.getByTestId('exercise-pictogram-thumb', INCLUDING_HIDDEN);
    const style = flattenStyle(tile.props.style);
    expect(style.width).toBe(THUMB_SIZE);
    expect(style.height).toBe(THUMB_SIZE);
    expect(style.borderRadius).toBe(12);
    expect(tile.props.accessibilityElementsHidden).toBe(true);
    expect(tile.props.importantForAccessibility).toBe('no-hide-descendants');
  });

  it('shows the key frame, cropped to the figure', async () => {
    await renderInTheme(
      <ExercisePictogram name="Hamstring Stretch" variant="thumb" />,
    );
    const frame = screen.getByTestId('exercise-pictogram-frame-0', INCLUDING_HIDDEN);
    expect(frame.props.viewBox).not.toBe('0 0 100 100');
    // A thumbnail is one frame, never the sequence.
    expect(screen.queryByTestId('exercise-pictogram-frame-1', INCLUDING_HIDDEN)).toBeNull();
  });

  it.each(BOTH_THEMES)('sits on a themed tile in %s', async (scheme: ThemeName) => {
    const colors = colorsFor(scheme);
    await renderInTheme(
      <ExercisePictogram name="Plank Hold" variant="thumb" />,
      scheme,
    );
    const style = flattenStyle(screen.getByTestId('exercise-pictogram-thumb', INCLUDING_HIDDEN).props.style);
    expect(style.backgroundColor).toBe(colors.bgSoft);
    expect(style.borderColor).toBe(colors.borderSoft);
  });
});

describe('ExercisePictogram — unknown names', () => {
  it('falls back to a category drawing rather than rendering nothing', async () => {
    await renderInTheme(
      <ExercisePictogram name="Dumbbell Shoulder Press" variant="hero" />,
    );
    expect(screen.getByRole('image').props.accessibilityLabel).toBe(
      `Illustration: ${pictograms.strength.alt}`,
    );
  });

  it('falls back to the default drawing when a name carries no signal', async () => {
    await renderInTheme(<ExercisePictogram name="Coach special" variant="hero" />);
    expect(screen.getByRole('image').props.accessibilityLabel).toBe(
      `Illustration: ${pictograms.default.alt}`,
    );
  });

  it.each([
    ['', 'default'],
    ['   ', 'default'],
    ['🏋️', 'default'],
  ] as const)('renders for the empty-ish name %p', async (name, key) => {
    await renderInTheme(<ExercisePictogram name={name} variant="hero" />);
    expect(screen.getByRole('image').props.accessibilityLabel).toBe(
      `Illustration: ${pictograms[key].alt}`,
    );
  });

  it('prefers a stored imageKey over the name', async () => {
    await renderInTheme(
      <ExercisePictogram imageKey="mobility" name="Dumbbell Shoulder Press" variant="hero" />,
    );
    expect(screen.getByRole('image').props.accessibilityLabel).toBe(
      `Illustration: ${pictograms.mobility.alt}`,
    );
  });

  it('ignores an imageKey the registry does not know, without throwing', async () => {
    await renderInTheme(<ExercisePictogram imageKey="not-a-key" name="Dumbbell Shoulder Press" variant="hero" />);
    expect(screen.getByRole('image').props.accessibilityLabel).toBe(
      `Illustration: ${pictograms.strength.alt}`,
    );
  });
});

describe('ExercisePictogram — every registry key renders', () => {
  const cases = PICTOGRAM_KEYS.flatMap((key) =>
    BOTH_THEMES.flatMap((scheme) =>
      (['hero', 'thumb'] as const).map(
        (variant) => [key, scheme, variant] as [typeof key, ThemeName, 'hero' | 'thumb'],
      ),
    ),
  );

  it.each(cases)('%s renders in %s as a %s', async (key, scheme, variant) => {
    await renderInTheme(<ExercisePictogram imageKey={key} name="" variant={variant} />, scheme);
    const testID = variant === 'hero' ? 'exercise-pictogram-hero' : 'exercise-pictogram-thumb';
    expect(screen.getByTestId(testID, INCLUDING_HIDDEN)).toBeTruthy();
    // Photo where there is one, the drawing otherwise — never both, never neither.
    const photo = screen.queryByTestId(`exercise-photo-${variant}`, INCLUDING_HIDDEN);
    const frame = screen.queryByTestId('exercise-pictogram-frame-0', INCLUDING_HIDDEN);
    if (hasExercisePhoto(key)) {
      expect(photo).not.toBeNull();
      expect(frame).toBeNull();
    } else {
      expect(photo).toBeNull();
      expect(frame).not.toBeNull();
    }
  });
});

describe('ExercisePictogram — Coach Haleem photos (hero)', () => {
  it.each(EXERCISE_PHOTO_KEYS)('shows the %s photo instead of the frame sequence', async (key) => {
    await renderInTheme(<ExercisePictogram imageKey={key} name="" variant="hero" />);
    const image = screen.getByRole('image');
    expect(image.props.testID).toBe('exercise-photo-hero');
    expect(image.props.source).toBe(EXERCISE_PHOTOS[key]);
    expect(screen.queryByTestId('exercise-pictogram-frame-0', INCLUDING_HIDDEN)).toBeNull();
    expect(screen.queryAllByTestId('icon-chevron-right', INCLUDING_HIDDEN)).toHaveLength(0);
  });

  it('is one labelled image naming the coach and describing the movement', async () => {
    await renderInTheme(<ExercisePictogram name="Push-Ups" variant="hero" />);
    const image = screen.getByTestId('exercise-photo-hero');
    expect(image.props.accessible).toBe(true);
    expect(image.props.accessibilityRole).toBe('image');
    expect(image.props.accessibilityLabel).toBe(exercisePhotoLabel('push-up'));
    expect(image.props.accessibilityLabel).toMatch(/^Photo: Coach Haleem demonstrating/);
    expect(image.props.accessibilityLabel).toContain(pictograms['push-up'].alt);
    // Exactly one image node for the screen reader: the photo itself.
    expect(screen.getAllByRole('image')).toHaveLength(1);
  });

  it('reserves a square by aspect ratio, so the hero never jumps when it decodes', async () => {
    await renderInTheme(<ExercisePictogram name="Plank Hold" variant="hero" />);
    const image = screen.getByTestId('exercise-photo-hero');
    const style = flattenStyle(image.props.style);
    expect(style.width).toBe('100%');
    expect(style.aspectRatio).toBe(1);
    expect(style.height).toBeUndefined();
    expect(image.props.resizeMode).toBe('cover');
    // Nothing is measured after the fact: no onLayout, no load-driven resize.
    expect(image.props.onLayout).toBeUndefined();
    expect(image.props.onLoad).toBeUndefined();
  });

  it('keeps the 640 content width and the panel', async () => {
    await renderInTheme(<ExercisePictogram name="Plank Hold" variant="hero" testID="hero" />);
    expect(flattenStyle(screen.getByTestId('hero').props.style).maxWidth).toBe(HERO_MAX_WIDTH);
    expect(screen.getByTestId('exercise-photo-hero')).toBeTruthy();
  });

  it.each(BOTH_THEMES)(
    'sits in a rounded clip on the panel, never inverted, in %s',
    async (scheme: ThemeName) => {
      const colors = colorsFor(scheme);
      await renderInTheme(<ExercisePictogram name="High Knees" variant="hero" />, scheme);
      const clip = flattenStyle(
        screen.getByTestId('exercise-photo-hero-clip', INCLUDING_HIDDEN).props.style,
      );
      expect(clip.borderRadius).toBe(HERO_PHOTO_RADIUS);
      expect(clip.overflow).toBe('hidden');
      expect(clip.borderColor).toBe(colors.borderSoft);
      // The white studio photo is shown as shot in both themes.
      const image = screen.getByTestId('exercise-photo-hero');
      expect(image.props.tintColor).toBeUndefined();
      expect(flattenStyle(image.props.style).tintColor).toBeUndefined();
      expect(flattenStyle(image.props.style).filter).toBeUndefined();
    },
  );

  it.each([
    ['3 x slow incline push ups', 'push-up'],
    ['Mountain climbing', 'mountain-climber'],
    ['Burpees', 'burpee'],
    ['Walking Lunges', 'walking-lunge'],
  ] as const)('reaches the photo from the free-text name %p', async (name, key) => {
    await renderInTheme(<ExercisePictogram name={name} variant="hero" />);
    expect(screen.getByTestId('exercise-photo-hero').props.source).toBe(EXERCISE_PHOTOS[key]);
  });

  it('reaches the photo from a stored image_key, whatever the name says', async () => {
    await renderInTheme(<ExercisePictogram imageKey="plank" name="Burpees" variant="hero" />);
    const image = screen.getByTestId('exercise-photo-hero');
    expect(image.props.source).toBe(EXERCISE_PHOTOS.plank);
    expect(image.props.accessibilityLabel).toBe(exercisePhotoLabel('plank'));
  });
});

describe('ExercisePictogram — Coach Haleem photos (thumb)', () => {
  it('fills the same decorative 56pt tile with the photo', async () => {
    await renderInTheme(<ExercisePictogram name="Mountain Climbers" variant="thumb" />);
    const tile = screen.getByTestId('exercise-pictogram-thumb', INCLUDING_HIDDEN);
    const tileStyle = flattenStyle(tile.props.style);
    expect([tileStyle.width, tileStyle.height]).toEqual([THUMB_SIZE, THUMB_SIZE]);
    expect(tileStyle.borderRadius).toBe(12);
    expect(tileStyle.overflow).toBe('hidden');
    expect(tile.props.accessibilityElementsHidden).toBe(true);
    expect(tile.props.importantForAccessibility).toBe('no-hide-descendants');

    const photo = screen.getByTestId('exercise-photo-thumb', INCLUDING_HIDDEN);
    expect(photo.props.source).toBe(EXERCISE_PHOTOS['mountain-climber']);
    expect(photo.props.resizeMode).toBe('cover');
    expect(photo.props.accessible).toBe(false);
    const style = flattenStyle(photo.props.style);
    expect([style.width, style.height]).toEqual([THUMB_SIZE, THUMB_SIZE]);
    expect(style.transform).toEqual([{ scale: THUMB_PHOTO_SCALE }]);
    expect(screen.queryByTestId('exercise-pictogram-frame-0', INCLUDING_HIDDEN)).toBeNull();
  });

  it('is invisible to a screen reader, because the name sits beside it', async () => {
    await renderInTheme(<ExercisePictogram name="Push-Ups" variant="thumb" />);
    expect(screen.queryByTestId('exercise-photo-thumb')).toBeNull();
    expect(screen.queryAllByRole('image')).toHaveLength(0);
  });

  it('keeps a caller testID on the tile', async () => {
    await renderInTheme(<ExercisePictogram name="Push-Ups" variant="thumb" testID="row-thumb" />);
    expect(screen.getByTestId('row-thumb', INCLUDING_HIDDEN)).toBeTruthy();
    expect(screen.getByTestId('exercise-photo-thumb', INCLUDING_HIDDEN)).toBeTruthy();
  });
});

describe('ExercisePictogram — exercises without a photo keep the drawing', () => {
  it.each([
    ['Hamstring Stretch', 'mobility'],
    ['Dumbbell Shoulder Press', 'strength'],
    ['Coach special', 'default'],
  ] as const)('%p draws the %s frames in both variants', async (name, key) => {
    await renderInTheme(<ExercisePictogram name={name} variant="hero" />);
    expect(screen.queryByTestId('exercise-photo-hero', INCLUDING_HIDDEN)).toBeNull();
    expect(screen.getByRole('image').props.accessibilityLabel).toBe(
      `Illustration: ${pictograms[key].alt}`,
    );
    expect(screen.getByTestId('exercise-pictogram-frame-0', INCLUDING_HIDDEN)).toBeTruthy();

    await renderInTheme(<ExercisePictogram name={name} variant="thumb" />);
    expect(screen.queryByTestId('exercise-photo-thumb', INCLUDING_HIDDEN)).toBeNull();
    expect(screen.getByTestId('exercise-pictogram-frame-0', INCLUDING_HIDDEN)).toBeTruthy();
  });
});
