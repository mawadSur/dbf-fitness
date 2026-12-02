/**
 * Coach Haleem's avatar photo.
 *
 * The app is single-coach (migration 20261201100000): one coach, Coach Haleem, set server-side
 * as `app_settings.sole_coach_id` and readable through `sole_coach_id()` / `useSoleCoachId()`.
 * His face is a bundled asset (256 x 256, dark background), so the avatar is on the device the
 * moment the screen is — nothing is fetched and nothing can fail to load.
 *
 * WHY THE PHOTO IS KEYED ON `soleCoachId`, NOT ON A NAME OR A ROLE — the database still holds
 * other coaches (the seed's "Coach Dana Reyes" and "Coach Marcus Bell", and anyone left from the
 * multi-coach era). Showing Haleem's face for whoever happens to be "a coach" would put a real
 * person's photo on somebody else's account. The server names exactly one coach; only that id
 * gets the photo, everyone else keeps their initials. When the setting is cleared (multi-coach
 * again), `soleCoachId` is null and nobody gets it.
 */

import type { ImageSourcePropType } from 'react-native';

/*
 * Metro resolves an image `require` to an asset reference at bundle time; there is no ESM form,
 * and the path must be a string literal for the bundler to see it.
 */
export const SOLE_COACH_AVATAR: ImageSourcePropType = require('../../../assets/coach/haleem/avatar.jpg');

/**
 * The bundled photo for `coachId`, or `undefined` when that person is not the sole coach (or
 * either id is unknown yet). Returns `undefined` rather than `null` so it can be passed straight
 * to `<Avatar photo={…} />`.
 */
export function coachPhotoFor(
  coachId: string | null | undefined,
  soleCoachId: string | null | undefined,
): ImageSourcePropType | undefined {
  if (!coachId || !soleCoachId) return undefined;
  return coachId === soleCoachId ? SOLE_COACH_AVATAR : undefined;
}
