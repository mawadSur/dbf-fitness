import { moveKitBySlug, moveKitExercises } from './catalog';
import { LICENSED_CLIPS, LICENSED_SLUGS } from './licensedPack.generated';
import {
  DEFAULT_ALLOW_EVALUATION_PREVIEWS,
  EVALUATION_PREVIEWS,
  type EvaluationPreview,
  hasLicensedClip,
  moveKitPurchaseUrl,
  resolveMoveKitMedia,
  resolveMoveKitMediaWith,
} from './media';

/**
 * A fixture preview table. It uses an example host on purpose: this file
 * exercises the gate, and must not put a real preview URL anywhere in the repo.
 */
const FIXTURE_PREVIEWS: ReadonlyMap<string, EvaluationPreview> = new Map([
  ['2-to-1-landing', { videoUrl: 'https://example.test/clip.mp4', posterUrl: 'https://example.test/clip.webp' }],
  ['barbell-hip-thrust', { videoUrl: 'https://example.test/hip.mp4', posterUrl: 'https://example.test/hip.webp' }],
]);

const LOCKED_SLUG = '2-to-1-landing';
const LICENSED_SLUG = 'barbell-hip-thrust';

describe('licensed clips come first', () => {
  it.each(LICENSED_SLUGS)('resolves %s to a bundled licensed clip', (slug) => {
    const clip = LICENSED_CLIPS[slug];
    expect(resolveMoveKitMedia(slug)).toEqual({
      kind: 'licensed',
      slug: clip.slug,
      video: clip.video,
      poster: clip.poster,
      durationSeconds: clip.durationSeconds,
    });
  });

  it('bundles exactly the licensed rows of the catalogue, no more and no fewer', () => {
    const licensedInCatalogue = moveKitExercises()
      .filter((exercise) => exercise.access === 'licensed')
      .map((exercise) => exercise.slug)
      .sort();
    expect([...LICENSED_SLUGS].sort()).toEqual(licensedInCatalogue);
  });

  it('still returns the licensed clip when previews are allowed', () => {
    expect(resolveMoveKitMediaWith(LICENSED_SLUG, { allowEvaluationPreviews: true }, FIXTURE_PREVIEWS).kind).toBe(
      'licensed',
    );
  });

  it('reports whether a licensed clip is bundled', () => {
    expect(hasLicensedClip(LICENSED_SLUG)).toBe(true);
    expect(hasLicensedClip(LOCKED_SLUG)).toBe(false);
  });
});

describe('a locked exercise with previews disallowed', () => {
  it('resolves to none, reason locked', () => {
    expect(resolveMoveKitMedia(LOCKED_SLUG)).toEqual({ kind: 'none', slug: LOCKED_SLUG, reason: 'locked' });
  });

  it('is still none, reason locked, when previews are explicitly switched off', () => {
    expect(resolveMoveKitMedia(LOCKED_SLUG, { allowEvaluationPreviews: false })).toEqual({
      kind: 'none',
      slug: LOCKED_SLUG,
      reason: 'locked',
    });
  });

  it('treats every locked exercise as none, reason locked, which is the normal path', () => {
    const locked = moveKitExercises().filter((exercise) => exercise.access === 'locked');
    expect(locked).toHaveLength(699);
    for (const exercise of locked) {
      expect(resolveMoveKitMedia(exercise.slug)).toEqual({ kind: 'none', slug: exercise.slug, reason: 'locked' });
    }
  });
});

describe('an unknown slug', () => {
  it.each(['no-such-exercise', '', 'constructor', '__proto__', 'toString'])(
    'resolves %p to none, reason unknown',
    (slug) => {
      expect(resolveMoveKitMedia(slug)).toEqual({ kind: 'none', slug, reason: 'unknown' });
    },
  );

  it('does not treat a prototype key as a licensed clip', () => {
    expect(hasLicensedClip('constructor')).toBe(false);
    expect(hasLicensedClip('__proto__')).toBe(false);
  });
});

describe('the evaluation-preview licence gate', () => {
  it('pins the production default to false', () => {
    expect(DEFAULT_ALLOW_EVALUATION_PREVIEWS).toBe(false);
  });

  it('does not return a preview by default, even when a preview exists for the slug', () => {
    expect(resolveMoveKitMediaWith(LOCKED_SLUG, {}, FIXTURE_PREVIEWS)).toEqual({
      kind: 'none',
      slug: LOCKED_SLUG,
      reason: 'locked',
    });
  });

  it('does not depend on the __DEV__ global, so a dev build cannot flip the default', () => {
    const globals = globalThis as { __DEV__?: boolean };
    const original = globals.__DEV__;
    try {
      globals.__DEV__ = true;
      expect(resolveMoveKitMediaWith(LOCKED_SLUG, {}, FIXTURE_PREVIEWS).kind).toBe('none');
      globals.__DEV__ = false;
      expect(resolveMoveKitMediaWith(LOCKED_SLUG, {}, FIXTURE_PREVIEWS).kind).toBe('none');
    } finally {
      globals.__DEV__ = original;
    }
  });

  it('returns a preview only when the caller explicitly opts in', () => {
    expect(resolveMoveKitMediaWith(LOCKED_SLUG, { allowEvaluationPreviews: true }, FIXTURE_PREVIEWS)).toEqual({
      kind: 'preview',
      slug: LOCKED_SLUG,
      videoUrl: 'https://example.test/clip.mp4',
      posterUrl: 'https://example.test/clip.webp',
    });
  });

  it('never returns a preview for a slug with no preview, even when opted in', () => {
    expect(
      resolveMoveKitMediaWith('burpee', { allowEvaluationPreviews: true }, FIXTURE_PREVIEWS),
    ).toEqual({ kind: 'none', slug: 'burpee', reason: 'locked' });
  });

  it('ships no evaluation preview URLs at all', () => {
    expect(EVALUATION_PREVIEWS.size).toBe(0);
  });

  it('never returns a preview for any catalogue slug with the shipped table, even when opted in', () => {
    for (const exercise of moveKitExercises()) {
      expect(resolveMoveKitMedia(exercise.slug, { allowEvaluationPreviews: true }).kind).not.toBe('preview');
    }
  });

  it('only ever shows a preview when opted in, across every catalogue slug', () => {
    for (const exercise of moveKitExercises()) {
      const defaults = resolveMoveKitMediaWith(exercise.slug, {}, FIXTURE_PREVIEWS);
      const explicitlyOff = resolveMoveKitMediaWith(exercise.slug, { allowEvaluationPreviews: false }, FIXTURE_PREVIEWS);
      expect(defaults.kind).not.toBe('preview');
      expect(explicitlyOff.kind).not.toBe('preview');
    }
  });

  it('keeps a licensed clip ahead of a preview for the same slug', () => {
    expect(resolveMoveKitMediaWith(LICENSED_SLUG, { allowEvaluationPreviews: true }, FIXTURE_PREVIEWS).kind).toBe(
      'licensed',
    );
  });
});

describe('moveKitPurchaseUrl', () => {
  it('links a locked exercise to its MoveKit page', () => {
    expect(moveKitPurchaseUrl(LOCKED_SLUG)).toBe('https://movekit.com/exercises/2-to-1-landing');
  });

  it('gives every locked exercise a link, so the unlock affordance never dead-ends', () => {
    const locked = moveKitExercises().filter((exercise) => exercise.access === 'locked');
    for (const exercise of locked) {
      expect(moveKitPurchaseUrl(exercise.slug)).toBe(moveKitBySlug(exercise.slug)?.purchaseUrl);
    }
  });

  it('returns null for an exercise whose clip is already licensed', () => {
    expect(moveKitPurchaseUrl(LICENSED_SLUG)).toBeNull();
  });

  it('returns null for an unknown slug or a prototype key', () => {
    expect(moveKitPurchaseUrl('no-such-exercise')).toBeNull();
    expect(moveKitPurchaseUrl('constructor')).toBeNull();
  });
});
