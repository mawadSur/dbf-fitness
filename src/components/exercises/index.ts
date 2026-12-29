/**
 * How an exercise is SHOWN to a member, in rising order of fidelity: the vector
 * drawing, Coach Haleem's photo where there is one, MoveKit's licensed clip,
 * and the real-time 3-D coach.
 *
 * MOST SCREENS WANT `ExerciseDemo`. It owns the choice between those surfaces,
 * including which are available for a given exercise, and defaults to the 3-D
 * coach because that is the only one covering all 711 catalogue entries. Reach
 * past it for `CoachModel3D` or `MoveKitVideo` only to pin one surface
 * deliberately.
 *
 * `coachSurface` is intentionally NOT re-exported: it is the per-platform
 * WebView/iframe host that `CoachModel3D` wraps, and importing it directly
 * would skip the viewer chrome, the reduced-motion handling and the failure
 * fallback.
 */

export {
  ExercisePictogram,
  HERO_MAX_WIDTH,
  THUMB_SIZE,
  type ExercisePictogramProps,
} from './ExercisePictogram';
export { ExerciseDemo, type ExerciseDemoProps } from './ExerciseDemo';
export { CoachModel3D, type CoachModel3DProps } from './CoachModel3D';
export { MoveKitVideo, type MoveKitVideoProps } from './MoveKitVideo';
export { MoveKitAttribution, type MoveKitAttributionProps } from './MoveKitAttribution';
export { MuscleMap, type MuscleMapProps } from './MuscleMap';
export {
  resolveExerciseImageKey,
  type ResolveExerciseImageInput,
} from '../../features/exercises/resolve';
export { type PictogramKey } from '../../features/exercises/pictograms';
export { exercisePhotoFor, type ExercisePhotoKey } from '../../features/exercises/photos';
