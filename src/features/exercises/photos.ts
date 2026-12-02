/**
 * Coach Haleem's exercise photos.
 *
 * The app has a single coach, and for the exercises he has been photographed
 * doing, a real person demonstrating the movement beats any drawing. Every
 * photo is a bundled asset (768 x 768, side-on, white studio background), so
 * nothing is fetched: the image is on the device the moment the screen is.
 *
 * WHY THE LOOKUP TAKES A `PictogramKey`, NOT A NAME — the free-text resolver in
 * `./resolve.ts` already turns "3 x slow incline push ups", "Mountain climbing"
 * or a stored `image_key` into one registry key. Looking photos up by that
 * RESOLVED key means every path that reaches a drawing reaches the photo too,
 * with no second matcher to drift out of step with the first. Resolution stays
 * in `resolve.ts`, unchanged.
 *
 * Eight keys have a photo: every specific exercise in the registry. Only the
 * four category fallbacks (`cardio`, `strength`, `core`, `mobility`) and
 * `default` have none and keep their vector drawing, which is why
 * `exercisePhotoFor` returns `null` rather than throwing. `jumping-jack` shares
 * `default`'s star-jump drawing but is its own key precisely so that the photo
 * goes on jumping jacks only, never on every name the resolver does not know.
 */

import type { ImageSourcePropType } from 'react-native';

import { getPictogram, type PictogramKey } from './pictograms';

/** The one coach the photos show; used in the screen-reader label. */
export const EXERCISE_PHOTO_COACH = 'Coach Haleem';

/** The registry keys that have a photo. Anything else falls back to the drawing. */
export type ExercisePhotoKey = Extract<
  PictogramKey,
  | 'bodyweight-squat'
  | 'burpee'
  | 'high-knees'
  | 'jumping-jack'
  | 'mountain-climber'
  | 'plank'
  | 'push-up'
  | 'walking-lunge'
>;

/*
 * Metro resolves an image `require` to an asset reference at bundle time;
 * there is no ESM form, and the path must be a string literal for the bundler
 * to see it, which is why this is a literal table rather than a template.
 */
export const EXERCISE_PHOTOS: Readonly<Record<ExercisePhotoKey, ImageSourcePropType>> = {
  'bodyweight-squat': require('../../../assets/coach/haleem/exercises/bodyweight-squat.jpg'),
  burpee: require('../../../assets/coach/haleem/exercises/burpee.jpg'),
  'high-knees': require('../../../assets/coach/haleem/exercises/high-knees.jpg'),
  'jumping-jack': require('../../../assets/coach/haleem/exercises/jumping-jack.jpg'),
  'mountain-climber': require('../../../assets/coach/haleem/exercises/mountain-climber.jpg'),
  plank: require('../../../assets/coach/haleem/exercises/plank.jpg'),
  'push-up': require('../../../assets/coach/haleem/exercises/push-up.jpg'),
  'walking-lunge': require('../../../assets/coach/haleem/exercises/walking-lunge.jpg'),
};

export const EXERCISE_PHOTO_KEYS = Object.keys(EXERCISE_PHOTOS) as ExercisePhotoKey[];

export function hasExercisePhoto(key: PictogramKey): key is ExercisePhotoKey {
  return Object.prototype.hasOwnProperty.call(EXERCISE_PHOTOS, key);
}

/** The bundled photo for a RESOLVED pictogram key, or `null` to draw instead. */
export function exercisePhotoFor(key: PictogramKey): ImageSourcePropType | null {
  return hasExercisePhoto(key) ? EXERCISE_PHOTOS[key] : null;
}

/**
 * What a screen reader says for the hero photo.
 *
 * The movement description is the pictogram's own alt text, so the photo and
 * the drawing describe an exercise in the same words; the prefix says it is a
 * photo of the coach, which the drawing's "Illustration:" prefix did not.
 */
export function exercisePhotoLabel(key: PictogramKey): string {
  const { label, alt } = getPictogram(key);
  return `Photo: ${EXERCISE_PHOTO_COACH} demonstrating the ${label.toLowerCase()}. ${alt}`;
}
