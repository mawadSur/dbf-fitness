import { moveKitExercises } from './catalog';
import {
  createMoveKitMatcher,
  matchMoveKitExercise,
  MOVEKIT_FUZZY_THRESHOLDS,
  type MoveKitMatchReason,
} from './match';
import type { MoveKitExercise } from './types';

/** A hand-built exercise. Only the fields matching cares about need overriding. */
function ex(partial: Pick<MoveKitExercise, 'slug' | 'name'> & Partial<MoveKitExercise>): MoveKitExercise {
  return {
    id: partial.slug,
    aliases: [],
    primaryMuscles: [],
    secondaryMuscles: [],
    equipment: [],
    implementsNeeded: null,
    movementPattern: [],
    difficulty: 'beginner',
    durationSeconds: null,
    access: 'locked',
    purchaseUrl: null,
    description: null,
    instructions: [],
    commonMistakes: [],
    ...partial,
  };
}

const pushUp = ex({ slug: 'push-up', name: 'Push-Up' });
const pullUp = ex({ slug: 'pull-up', name: 'Pull-Up' });
const inclinePushUp = ex({ slug: 'incline-push-up', name: 'Incline Push-Up', aliases: ['Incline Pushup'] });
const dbBench = ex({ slug: 'dumbbell-bench-press', name: 'Dumbbell Bench Press', aliases: ['DB Bench Press'] });
const barbellBench = ex({ slug: 'barbell-bench-press', name: 'Barbell Bench Press', aliases: ['Bench Press'] });
const hipThrust = ex({ slug: 'barbell-hip-thrust', name: 'Barbell Hip Thrust', aliases: ['Hip Thrust'] });
const curlA = ex({ slug: 'curl-a', name: 'Curl', aliases: ['Bicep Curl'] });
const curlB = ex({ slug: 'curl-b', name: 'Curl', aliases: ['Bicep Curl'] });

const FIXTURES = [pushUp, pullUp, inclinePushUp, dbBench, barbellBench, hipThrust, curlA, curlB];
const match = createMoveKitMatcher(FIXTURES);

describe('the exact steps', () => {
  it('matches an exercise key to a slug, reason "key", confidence 1, when there is no name', () => {
    expect(match({ exerciseKey: 'dumbbell-bench-press' })).toEqual({
      exercise: dbBench,
      reason: 'key',
      confidence: 1,
    });
  });

  it('normalises the exercise key before comparing it', () => {
    expect(match({ exerciseKey: '  Dumbbell_Bench Press ' })?.exercise).toBe(dbBench);
  });

  it('lets the name decide when the exercise key names a different exercise', () => {
    expect(match({ name: 'Pull Up', exerciseKey: 'push-up' })).toMatchObject({ exercise: pullUp, reason: 'name' });
  });

  it('falls through to the name when the key is not a slug', () => {
    expect(match({ name: 'Pull Up', exerciseKey: 'not-a-slug' })).toMatchObject({ exercise: pullUp, reason: 'name' });
  });

  it('tries the image key as a slug when there is no name, reason "slug"', () => {
    expect(match({ imageKey: 'incline-push-up' })).toMatchObject({
      exercise: inclinePushUp,
      reason: 'slug',
      confidence: 0.95,
    });
  });

  it('matches a name after normalising case, accents and punctuation', () => {
    expect(match({ name: '  barbell-bench PRESS!! ' })).toMatchObject({ exercise: barbellBench, reason: 'name' });
  });

  it('strips a leading "3 x" sets prefix before matching the name', () => {
    expect(match({ name: '3 x Pull Up' })).toMatchObject({ exercise: pullUp, reason: 'name', confidence: 0.95 });
  });

  it('matches a stored alias, reason "alias", confidence 0.9', () => {
    expect(match({ name: 'DB Bench Press' })).toMatchObject({ exercise: dbBench, reason: 'alias', confidence: 0.9 });
    expect(match({ name: 'Bench Press' })).toMatchObject({ exercise: barbellBench, reason: 'alias' });
  });

  it('prefers the spelling that matches exactly over one that only matches after singularising', () => {
    const lunge = ex({ slug: 'barbell-lunge', name: 'Barbell Lunge' });
    const lunges = ex({ slug: 'barbell-forward-lunges', name: 'Barbell Lunges' });
    const matcherFor = createMoveKitMatcher([lunge, lunges]);
    expect(matcherFor({ name: 'Barbell Lunges' })?.exercise).toBe(lunges);
    expect(matcherFor({ name: 'barbell lunge!' })?.exercise).toBe(lunge);
  });

  it('matches a plural to its singular name when nothing matches exactly', () => {
    const lunge = ex({ slug: 'barbell-lunge', name: 'Barbell Lunge' });
    expect(createMoveKitMatcher([lunge])({ name: 'Barbell Lunges' })).toMatchObject({
      exercise: lunge,
      reason: 'name',
    });
  });

  it('returns null rather than choosing between two exercises with the same name', () => {
    expect(match({ name: 'Curl' })).toBeNull();
  });

  it('returns null rather than choosing between two exercises sharing an alias', () => {
    expect(match({ name: 'Bicep Curl' })).toBeNull();
  });

  it('returns null when nothing is given, or only blank text', () => {
    expect(match({})).toBeNull();
    expect(match({ name: '' })).toBeNull();
    expect(match({ name: null, exerciseKey: null, imageKey: null })).toBeNull();
    expect(match({ name: '   ' })).toBeNull();
  });

  it('returns null for an unknown name with no shared words', () => {
    expect(match({ name: 'Random made-up exercise' })).toBeNull();
  });
});

describe('stored keys never override the name', () => {
  // DBF's exercise_key is derived from the name by a substring rule, and its
  // image_key is a drawing. Neither is an independent identity for a movement.
  const bodyweightSquat = ex({ slug: 'bodyweight-squat', name: 'Bodyweight Squat' });
  const squatMatcher = createMoveKitMatcher([bodyweightSquat, pushUp]);

  it('does not attach a key-named movement to a differently named exercise', () => {
    expect(squatMatcher({ name: 'Barbell Back Squat', exerciseKey: 'bodyweight-squat' })).toBeNull();
    expect(squatMatcher({ name: 'Decline Push-Up', imageKey: 'push-up' })).toBeNull();
    expect(squatMatcher({ name: 'Decline Push-Up', exerciseKey: 'push-up' })).toBeNull();
  });

  it('uses the key only when there is no name to compare', () => {
    expect(match({ name: '   ', exerciseKey: 'push-up' })).toMatchObject({ exercise: pushUp, reason: 'key' });
    expect(match({ imageKey: 'push-up' })).toMatchObject({ exercise: pushUp, reason: 'slug' });
  });

  it('keeps the real catalogue from following a derived key into the wrong movement', () => {
    expect(matchMoveKitExercise({ name: 'Decline Push-Up', exerciseKey: 'push-up' })?.exercise.slug).toBe(
      'decline-push-up',
    );
    expect(matchMoveKitExercise({ name: 'Barbell Back Squat', exerciseKey: 'bodyweight-squat' })?.exercise.slug).not.toBe(
      'bodyweight-squat',
    );
  });
});

describe('the fuzzy pass', () => {
  it('matches a coach\'s noisy text to a name, dropping "3 x" and tempo words', () => {
    expect(match({ name: '3 x slow incline push ups' })).toMatchObject({
      exercise: inclinePushUp,
      reason: 'fuzzy',
    });
  });

  it('gives a full-coverage fuzzy match the top of the fuzzy band, 0.85', () => {
    const result = match({ name: 'Incline Push Ups 3 x 10' });
    expect(result?.reason).toBe('fuzzy');
    expect(result?.confidence).toBeCloseTo(0.85, 5);
  });

  it('expands shorthand on the coach side ("DB" to "dumbbell")', () => {
    expect(match({ name: 'DB Bench Press Heavy' })).toMatchObject({ exercise: dbBench, reason: 'fuzzy' });
  });

  it('forgives a single typo in a word of six or more letters', () => {
    expect(match({ name: 'Dumbell Bench Press' })).toMatchObject({ exercise: dbBench, reason: 'fuzzy' });
  });

  it('does not forgive two typos in an eight-letter word', () => {
    expect(match({ name: 'Dumbel Bench Press' })).toBeNull();
  });

  it('accepts a match that explains exactly the minimum coverage (3 of 4 words)', () => {
    expect(match({ name: 'Heavy Dumbbell Bench Press' })).toMatchObject({ exercise: dbBench, reason: 'fuzzy' });
  });

  it('rejects a match that explains less than the minimum coverage (3 of 5 words)', () => {
    expect(match({ name: 'Heavy Dumbbell Bench Press Lift' })).toBeNull();
  });

  it('rejects an extra coach word that changes the movement ("Barbell Push Up")', () => {
    expect(createMoveKitMatcher([pushUp])({ name: 'Barbell Push Up' })).toBeNull();
    expect(match({ name: 'Barbell Push Up' })).toBeNull();
  });

  it('needs at least two shared words, so one word cannot qualify on its own', () => {
    expect(createMoveKitMatcher([pushUp])({ name: 'Push' })).toBeNull();
    expect(createMoveKitMatcher([pullUp])({ name: 'Heavy Pull' })).toBeNull();
  });

  it('returns null when the coach text is only noise', () => {
    expect(match({ name: '3 x slow' })).toBeNull();
  });

  it('returns null when two different exercises tie at the best coverage', () => {
    // Different word order, so neither is an exact name hit. Each explains the
    // same three of the coach's four words, so the fuzzy pass cannot choose.
    const spellingA = ex({ slug: 'spelling-a', name: 'Cable Row Machine' });
    const spellingB = ex({ slug: 'spelling-b', name: 'Machine Cable Row' });
    expect(createMoveKitMatcher([spellingA, spellingB])({ name: 'Cable Row Machine Pull' })).toBeNull();
  });

  it('returns null when two exercises share a name, rather than falling through to fuzzy', () => {
    const twinA = ex({ slug: 'twin-a', name: 'Seated Row' });
    const twinB = ex({ slug: 'twin-b', name: 'Seated Row' });
    expect(createMoveKitMatcher([twinA, twinB])({ name: 'Seated Row' })).toBeNull();
  });
});

describe('the push-up / pull-up pair stays apart', () => {
  it('does not match "push up" to "pull up" when only the pull-up exists', () => {
    expect(createMoveKitMatcher([pullUp])({ name: 'Push Up' })).toBeNull();
  });

  it('does not match "push ups" to "pull ups" with a set prefix', () => {
    expect(createMoveKitMatcher([pullUp])({ name: '3 x push ups' })).toBeNull();
  });

  it('does not match "push up with a band" to the pull-up', () => {
    expect(createMoveKitMatcher([pullUp])({ name: 'Push Up with a band' })).toBeNull();
  });

  it('matches "push up" to the push-up, not the pull-up, when both exist', () => {
    expect(match({ name: 'Push Up' })?.exercise).toBe(pushUp);
    expect(match({ name: '3 x push ups' })?.exercise).toBe(pushUp);
  });

  it('matches "pull up" to the pull-up, not the push-up, when both exist', () => {
    expect(match({ name: 'Pull Up' })?.exercise).toBe(pullUp);
  });
});

describe('confidence and reasons', () => {
  it('orders the reasons from strongest to weakest', () => {
    const results: Record<MoveKitMatchReason, number | undefined> = {
      key: match({ exerciseKey: 'push-up' })?.confidence,
      slug: match({ imageKey: 'push-up' })?.confidence,
      name: match({ name: 'Push-Up' })?.confidence,
      alias: match({ name: 'Hip Thrust' })?.confidence,
      fuzzy: match({ name: 'Incline Push Ups 3 x 10' })?.confidence,
    };
    expect(results.key).toBe(1);
    expect(results.slug).toBeGreaterThan(results.alias ?? 0);
    expect(results.name).toBeGreaterThan(results.alias ?? 0);
    expect(results.alias).toBeGreaterThan(results.fuzzy ?? 0);
  });

  it('pins the fuzzy thresholds, so a change to the policy is a visible test change', () => {
    expect(MOVEKIT_FUZZY_THRESHOLDS).toEqual({
      minShared: 2,
      minCoverage: 0.75,
      typoMinLength: 6,
      typoMinSimilarity: 0.8,
    });
  });
});

describe('the bundled catalogue', () => {
  it('matches a coach\'s noisy incline push-up to the real exercise', () => {
    expect(matchMoveKitExercise({ name: '3 x slow incline push ups' })?.exercise.slug).toBe('incline-push-up');
  });

  it('matches a common alias to the real exercise', () => {
    expect(matchMoveKitExercise({ name: 'Hip Thrust' })?.exercise.slug).toBe('barbell-hip-thrust');
  });

  it('matches "Push Up" to a push-up and never to a pull-up', () => {
    const result = matchMoveKitExercise({ name: 'Push Up' });
    expect(result).not.toBeNull();
    expect(result?.exercise.slug).not.toMatch(/pull/);
  });

  it('returns null for "Barbell Push Up", which is not in the catalogue', () => {
    expect(matchMoveKitExercise({ name: 'Barbell Push Up' })).toBeNull();
  });

  it('returns null for "Lunge", which names several exercises', () => {
    expect(matchMoveKitExercise({ name: 'Lunge' })).toBeNull();
  });

  it('matches every exercise by its own name to itself, so no exact name is shadowed', () => {
    for (const exercise of moveKitExercises()) {
      const result = matchMoveKitExercise({ name: exercise.name });
      expect(result?.exercise).toBe(exercise);
      expect(result?.reason).toBe('name');
    }
  });
});
