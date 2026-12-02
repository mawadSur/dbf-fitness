/**
 * Exercise illustrations: Coach Haleem's photo where there is one, the vector
 * drawing otherwise.
 *
 * Screens import `ExercisePictogram` and, where they need to know which drawing
 * an exercise maps to before rendering it, `resolveExerciseImageKey` (and
 * `exercisePhotoFor` to ask whether that key has a photo).
 */

export {
  ExercisePictogram,
  HERO_MAX_WIDTH,
  THUMB_SIZE,
  type ExercisePictogramProps,
} from './ExercisePictogram';
export {
  resolveExerciseImageKey,
  type ResolveExerciseImageInput,
} from '../../features/exercises/resolve';
export { type PictogramKey } from '../../features/exercises/pictograms';
export { exercisePhotoFor, type ExercisePhotoKey } from '../../features/exercises/photos';
