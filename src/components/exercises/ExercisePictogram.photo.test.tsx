import { screen } from '@testing-library/react-native';

import { pictograms } from '../../features/exercises/pictograms';
import { colorsFor, flattenStyle, INCLUDING_HIDDEN, renderInTheme } from '../ui/testing';
import { ExercisePictogram, THUMB_SIZE } from './ExercisePictogram';

// A controlled registry: only the squat is "photographed", so the fallback to
// the vector drawing stays testable however many real photos ship.
const mockSquatPhotos = [
  { hero: { uri: 'squat-hero-0' }, thumb: { uri: 'squat-thumb-0' } },
  { hero: { uri: 'squat-hero-1' }, thumb: { uri: 'squat-thumb-1' } },
];

jest.mock('../../features/exercises/photos', () => ({
  getExercisePhotos: (key: string) => (key === 'bodyweight-squat' ? mockSquatPhotos : undefined),
}));

describe('ExercisePictogram — photographed sequence', () => {
  it('draws one photo per frame from the registry instead of the vector figure', async () => {
    await renderInTheme(<ExercisePictogram name="Squats" variant="hero" />);

    const first = screen.getByTestId('exercise-photo-frame-0', INCLUDING_HIDDEN);
    const second = screen.getByTestId('exercise-photo-frame-1', INCLUDING_HIDDEN);
    expect(first.props.source).toEqual(mockSquatPhotos[0].hero);
    expect(second.props.source).toEqual(mockSquatPhotos[1].hero);
    expect(screen.queryByTestId('exercise-photo-frame-2', INCLUDING_HIDDEN)).toBeNull();
    expect(screen.queryByTestId('exercise-pictogram-frame-0', INCLUDING_HIDDEN)).toBeNull();

    // The step numbers and the single arrow between two frames are unchanged.
    expect(screen.getByText('1')).toBeTruthy();
    expect(screen.getByText('2')).toBeTruthy();
    expect(screen.getAllByTestId('icon-chevron-right', INCLUDING_HIDDEN)).toHaveLength(1);
  });

  it('names the sequence as a demonstration, with the same alt sentence', async () => {
    await renderInTheme(<ExercisePictogram name="Squats" variant="hero" />);
    expect(screen.getByRole('image').props.accessibilityLabel).toBe(
      `Demonstration: ${pictograms['bodyweight-squat'].alt}`,
    );
  });

  it('keeps every photo in an aspect-ratio cell, so the hero never jumps', async () => {
    await renderInTheme(<ExercisePictogram name="Squats" variant="hero" />);

    for (const index of [0, 1]) {
      const cell = flattenStyle(
        screen.getByTestId(`exercise-pictogram-cell-${index}`, INCLUDING_HIDDEN).props.style,
      );
      expect(cell.aspectRatio).toBe(1);
      expect(cell.width).toBe('100%');

      const photo = flattenStyle(
        screen.getByTestId(`exercise-photo-frame-${index}`, INCLUDING_HIDDEN).props.style,
      );
      expect([photo.width, photo.height]).toEqual(['100%', '100%']);
    }
  });

  it.each(['light', 'dark'] as const)('outlines each photo in the %s theme border', async (scheme) => {
    await renderInTheme(<ExercisePictogram name="Squats" variant="hero" />, scheme);
    const photo = flattenStyle(
      screen.getByTestId('exercise-photo-frame-0', INCLUDING_HIDDEN).props.style,
    );
    expect(photo.borderColor).toBe(colorsFor(scheme).borderSoft);
    expect(photo.borderWidth).toBe(1);
  });

  it('exempts photos from iOS Smart Invert', async () => {
    await renderInTheme(<ExercisePictogram name="Squats" variant="hero" />);
    expect(
      screen.getByTestId('exercise-photo-frame-0', INCLUDING_HIDDEN).props
        .accessibilityIgnoresInvertColors,
    ).toBe(true);
  });

  it('shows the key frame (the last one) cropped in the 56pt thumbnail', async () => {
    await renderInTheme(<ExercisePictogram name="Squats" variant="thumb" />);

    const photo = screen.getByTestId('exercise-photo-frame-1', INCLUDING_HIDDEN);
    expect(photo.props.source).toEqual(mockSquatPhotos[1].thumb);
    expect(flattenStyle(photo.props.style)).toMatchObject({ width: THUMB_SIZE, height: THUMB_SIZE });
    expect(screen.queryByTestId('exercise-photo-frame-0', INCLUDING_HIDDEN)).toBeNull();
    expect(screen.queryByTestId('exercise-pictogram-frame-0', INCLUDING_HIDDEN)).toBeNull();
  });

  it('keeps the thumbnail decorative: the exercise name always sits beside it', async () => {
    await renderInTheme(<ExercisePictogram name="Squats" variant="thumb" />);
    const tile = screen.getByTestId('exercise-pictogram-thumb', INCLUDING_HIDDEN);
    expect(tile.props.accessibilityElementsHidden).toBe(true);
    expect(tile.props.importantForAccessibility).toBe('no-hide-descendants');
  });

  it('falls back to the vector drawing for a key with no photos', async () => {
    await renderInTheme(<ExercisePictogram name="Push-Ups" variant="hero" />);

    expect(screen.getByTestId('exercise-pictogram-frame-0', INCLUDING_HIDDEN)).toBeTruthy();
    expect(screen.queryByTestId('exercise-photo-frame-0', INCLUDING_HIDDEN)).toBeNull();
    expect(screen.getByRole('image').props.accessibilityLabel).toBe(
      `Illustration: ${pictograms['push-up'].alt}`,
    );
  });

  it('falls back to the vector tile in the thumbnail too', async () => {
    await renderInTheme(<ExercisePictogram name="Push-Ups" variant="thumb" />);
    expect(screen.getByTestId('exercise-pictogram-frame-0', INCLUDING_HIDDEN)).toBeTruthy();
    expect(screen.queryByTestId('exercise-photo-frame-1', INCLUDING_HIDDEN)).toBeNull();
  });
});
