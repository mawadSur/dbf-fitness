/**
 * Which MoveKit clip, if any, an exercise may show, and the licence line that
 * decides it.
 *
 * THE LICENCE IN ONE PARAGRAPH — MoveKit's METADATA is CC BY 4.0 and ships with
 * the app (see `./catalog.ts`). MoveKit's MEDIA is not licensed for shipping.
 * The catalogue's own licence note says the MoveKit preview host is "for local
 * development, staging and evaluation only". The only clips a production build
 * may show are the ones this account is licensed for, which the importer
 * downloads and `./licensedPack.generated.ts` bundles as local assets.
 *
 * THE ORDER OF CHOICE —
 *   1. a bundled licensed clip, always preferred. It is local, offline and
 *      instant, and it is the only kind of clip a production build may ship;
 *   2. an evaluation preview, returned ONLY when the caller passes
 *      `allowEvaluationPreviews: true`;
 *   3. otherwise `none`, with a reason: `locked` when the catalogue knows the
 *      exercise, `unknown` when it does not.
 *
 * WHY THE PREVIEW DEFAULT IS `false`, NOT `__DEV__` — the tempting default is
 * `__DEV__`: dev builds show previews and release builds do not. It was
 * rejected for two reasons. First, the licence names "staging" as a permitted
 * use, and a staging build is usually a release-mode build, so a `__DEV__`
 * default would be silently wrong for exactly the environment the licence
 * names. Second, a flag that flips with the build mode is a flag nobody reads
 * when they review what a shipped build does. An explicit `false` means a
 * caller has to write `allowEvaluationPreviews: true` on purpose, where the
 * decision can be reviewed. `media.test.ts` pins the default.
 *
 * WHY THE PREVIEW TABLE SHIPS EMPTY — the catalogue sync drops every preview
 * URL (`scripts/sync-movekit-catalog.ts`), so the repository contains no
 * preview URL to use. `EVALUATION_PREVIEWS` is therefore empty, and a test
 * asserts that it stays empty. The variant exists in the type so the gate and
 * its tests exist before a development source does, and so nothing downstream
 * needs to change when one is added.
 *
 * WHAT `none` MEANS — it is not an error. 699 of the 711 exercises are locked,
 * and for those the app shows everything about the movement and demonstrates
 * it with the 3D Coach. Every caller must treat `none` as the normal path.
 */

import type { ImageSourcePropType } from 'react-native';

import { moveKitBySlug } from './catalog';
import { LICENSED_CLIPS, type LicensedClip } from './licensedPack.generated';

export type MoveKitLicensedMedia = {
  readonly kind: 'licensed';
  readonly slug: string;
  /** Bundled MP4. Pass straight to `useVideoPlayer`. */
  readonly video: number;
  readonly poster: ImageSourcePropType | null;
  readonly durationSeconds: number | null;
};

/** An evaluation-only clip. Never returned unless the caller opts in. */
export type MoveKitPreviewMedia = {
  readonly kind: 'preview';
  readonly slug: string;
  readonly videoUrl: string;
  readonly posterUrl: string;
};

export type MoveKitNoMedia = {
  readonly kind: 'none';
  readonly slug: string;
  /** `locked`: the catalogue knows it and no licensed clip is bundled. `unknown`: it does not. */
  readonly reason: 'locked' | 'unknown';
};

export type MoveKitMediaSource = MoveKitLicensedMedia | MoveKitPreviewMedia | MoveKitNoMedia;

export type MoveKitMediaOptions = {
  /**
   * Opt in to an evaluation-only clip when no licensed clip exists. Defaults to
   * `DEFAULT_ALLOW_EVALUATION_PREVIEWS`, which is `false` for every build.
   */
  readonly allowEvaluationPreviews?: boolean;
};

/** The licence-safe default. A caller must write `true` to see an evaluation preview. */
export const DEFAULT_ALLOW_EVALUATION_PREVIEWS = false;

export type EvaluationPreview = {
  readonly videoUrl: string;
  readonly posterUrl: string;
};

/**
 * Evaluation-only clips, keyed by slug. Empty on purpose: see the header. A
 * development source would populate this, and it must never be a committed
 * table in a shipping build.
 */
export const EVALUATION_PREVIEWS: ReadonlyMap<string, EvaluationPreview> = new Map<string, EvaluationPreview>();

function licensedClipFor(slug: string): LicensedClip | null {
  // An own-property check, not `LICENSED_CLIPS[slug]`: a route param of
  // `constructor` must not resolve to Object.prototype.constructor.
  return Object.prototype.hasOwnProperty.call(LICENSED_CLIPS, slug) ? LICENSED_CLIPS[slug] : null;
}

/** True when a bundled, licensed clip exists for this slug. */
export function hasLicensedClip(slug: string): boolean {
  return licensedClipFor(slug) !== null;
}

/**
 * The resolver with its preview table passed in. The public function always
 * uses `EVALUATION_PREVIEWS`. This seam exists so a test can show the preview
 * branch is gated, without any preview URL being shipped.
 */
export function resolveMoveKitMediaWith(
  slug: string,
  options: MoveKitMediaOptions,
  previews: ReadonlyMap<string, EvaluationPreview>,
): MoveKitMediaSource {
  const clip = licensedClipFor(slug);
  if (clip !== null) {
    return {
      kind: 'licensed',
      slug: clip.slug,
      video: clip.video,
      poster: clip.poster,
      durationSeconds: clip.durationSeconds,
    };
  }

  const allowPreviews = options.allowEvaluationPreviews ?? DEFAULT_ALLOW_EVALUATION_PREVIEWS;
  if (allowPreviews) {
    const preview = previews.get(slug);
    if (preview !== undefined) {
      return { kind: 'preview', slug, videoUrl: preview.videoUrl, posterUrl: preview.posterUrl };
    }
  }

  return { kind: 'none', slug, reason: moveKitBySlug(slug) !== null ? 'locked' : 'unknown' };
}

/** The clip an exercise may show, using the licence order in the header. */
export function resolveMoveKitMedia(slug: string, options: MoveKitMediaOptions = {}): MoveKitMediaSource {
  return resolveMoveKitMediaWith(slug, options, EVALUATION_PREVIEWS);
}

/**
 * The MoveKit page for a locked exercise, for the "unlock this clip" link.
 * Null when the clip is already licensed (there is nothing to unlock) and when
 * the catalogue does not know the slug. Never a price: prices vary by country,
 * so the link goes to MoveKit, which shows the right one.
 */
export function moveKitPurchaseUrl(slug: string): string | null {
  if (hasLicensedClip(slug)) return null;
  return moveKitBySlug(slug)?.purchaseUrl ?? null;
}
