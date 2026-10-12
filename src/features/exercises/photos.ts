/**
 * Photographic demonstrations: one short sequence per movement, in the same
 * order and frame count as the vector `pictograms` registry.
 *
 * One athlete, one studio, one camera (exact side profile, facing right), so
 * the set reads as a single family. The pictogram of the same key still
 * supplies the alt sentence, the category fallbacks and the frame count; a key
 * with no entry here simply keeps its vector drawing.
 *
 * Provenance: AI-generated with Higgsfield (gpt_image_2_5, high quality) from
 * one base character image, 2026-09-27. The athlete is Coach Haleem, founder
 * of DBFfitness, depicted at his own direction (relayed by the project owner);
 * the identity reference is the public profile photo on his own Instagram.
 * Regenerate rather than hand-edit: hero = 640px full scene, thumb = 168px
 * crop on the figure.
 */

import type { ImageSourcePropType } from 'react-native';

import type { PictogramKey } from './pictograms';

export type ExercisePhotoFrame = {
  /** 640px square, the whole scene, so every frame of a sequence shares one ground line and scale. */
  hero: ImageSourcePropType;
  /** 168px square cropped tight on the figure, for the 56pt list tile. */
  thumb: ImageSourcePropType;
};

export const exercisePhotos: Partial<Record<PictogramKey, readonly ExercisePhotoFrame[]>> = {
  'bodyweight-squat': [
    {
      hero: require('../../../assets/exercises/bodyweight-squat-0.webp'),
      thumb: require('../../../assets/exercises/bodyweight-squat-0-thumb.webp'),
    },
    {
      hero: require('../../../assets/exercises/bodyweight-squat-1.webp'),
      thumb: require('../../../assets/exercises/bodyweight-squat-1-thumb.webp'),
    },
  ],
};

export function getExercisePhotos(key: PictogramKey): readonly ExercisePhotoFrame[] | undefined {
  return exercisePhotos[key];
}
