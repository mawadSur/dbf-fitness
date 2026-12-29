/**
 * Joins DBF's own exercises to MoveKit's catalogue, so a coach's exercise can
 * show MoveKit's audited cues.
 *
 * WHY A MATCHER AT ALL — DBF stores exercises as free text a coach typed
 * ("3 x slow incline push ups"). Nothing in DBF's row identifies the movement
 * reliably: `name` is free text, `exercise_key` is derived from that text by a
 * trigger (see below), and `image_key` names a drawing rather than a movement.
 * The join therefore has to be inferred, and an inferred join can be wrong.
 *
 * WHY NULL OVER A GUESS — a wrong exercise's cues are worse than none. A coach
 * who sees "Barbell Squat" cues under a goblet squat will coach the wrong
 * thing, and nothing on the screen tells them it happened. So every step either
 * returns exactly one exercise or gives up. When two candidates tie, the answer
 * is null, never the first one in the list.
 *
 * ORDER — when the coach's name is present, the name decides: exact name,
 * normalised name, normalised alias, then a fuzzy pass. Each step is stricter
 * than the one after it, and the `reason` tells the caller how much weight the
 * match can bear.
 *
 * WHY THE STORED KEYS DO NOT OVERRIDE A NAME — when the app does not supply an
 * `exercise_key`, a database trigger derives one from the name with substring
 * rules (`exercise_key_from_name` in the exercise-prescription migration). A
 * name containing the word "squat" that no earlier rule caught gets
 * `bodyweight-squat`, so "Barbell Back Squat" and "Decline Push-Up" both carry a
 * key naming a different MoveKit movement. A key that outranked the name would
 * attach that movement's cues at full confidence. The key adds nothing the name
 * does not already say, so it is consulted only when there is no name at all.
 * `image_key` names a drawing, so it gets the same treatment.
 *
 * THE FUZZY PASS — deliberately conservative. A candidate (a MoveKit name or
 * alias) qualifies only when ALL of these hold:
 *
 *  - every word of the candidate is present in the coach's text, so "Push-Up"
 *    cannot match a coach's "Push-Up with a band" on the strength of a
 *    shorter overlap;
 *  - at least MOVEKIT_FUZZY_THRESHOLDS.minShared words are shared, so a
 *    one-word overlap ("press") cannot qualify on its own;
 *  - at least MOVEKIT_FUZZY_THRESHOLDS.minCoverage of the coach's own words are
 *    explained by the candidate. This is what keeps "Barbell Push Up" from
 *    matching the bodyweight "Push-Up": the coach's extra word is not explained;
 *  - words may differ by one typo only when both are at least
 *    `typoMinLength` letters long, so "dumbell" finds "dumbbell" while "push"
 *    never finds "pull" (four letters, exact match only).
 *
 * Coaching noise ("3 x", "slow", "with", bare numbers) is removed from both
 * sides first, and the usual shorthand is expanded ("db" to "dumbbell"). The
 * best-scoring exercise must be unique: two exercises tying at the top is a
 * null, not a coin toss. Concretely, "push up" does not match "pull up": the
 * only shared word is "up", one word is below the minimum, and the coverage
 * of "pull up" by the coach's "push up" is zero.
 *
 * CONFIDENCE — the numbers are an ordering for the caller, not probabilities.
 * They are 1 for a stored key used without a name, 0.95 for a name (or an image
 * key used without a name), 0.9 for an alias, and the fuzzy pass lands between
 * about 0.76 (minimum coverage) and 0.85 (full).
 */

import { moveKitExercises } from './catalog';
import { foldMoveKitText, MOVEKIT_ABBREVIATIONS, normalizeMoveKitText } from './search';
import type { MoveKitExercise } from './types';

export type MoveKitMatchReason = 'key' | 'slug' | 'name' | 'alias' | 'fuzzy';

export type MoveKitMatch = {
  readonly exercise: MoveKitExercise;
  readonly reason: MoveKitMatchReason;
  /** An ordering for the caller, not a probability. See the header. */
  readonly confidence: number;
};

/**
 * What DBF has about an exercise. Every field is optional because old rows lack
 * them. The two keys are used only when `name` is blank; see the header.
 */
export type MoveKitMatchInput = {
  readonly name?: string | null;
  /** DBF's `exercise_key`, a kebab-case key derived from the name. Used only without a name. */
  readonly exerciseKey?: string | null;
  /** DBF's `image_key`, which names a drawing; tried as a slug only without a name. */
  readonly imageKey?: string | null;
};

/** The fuzzy-pass thresholds, exported so the policy is documented in code and pinned by tests. */
export const MOVEKIT_FUZZY_THRESHOLDS = {
  /** Words the candidate and the coach's text must share, at minimum. */
  minShared: 2,
  /** Fraction of the coach's own words the candidate must explain. */
  minCoverage: 0.75,
  /** Typo tolerance applies only when both words are at least this long. */
  typoMinLength: 6,
  /** 1 - (edit distance / longer length) must reach this for a typo to count. */
  typoMinSimilarity: 0.8,
} as const;

const CONFIDENCE = {
  key: 1,
  slug: 0.95,
  name: 0.95,
  alias: 0.9,
  fuzzyBase: 0.5,
  fuzzySpan: 0.35,
} as const;

/**
 * Coaching words that do not change which movement is meant. They are removed
 * from both sides of the fuzzy comparison only. The exact steps never strip
 * them, so "Slow Squat" can still match a MoveKit name exactly.
 */
const FUZZY_NOISE: ReadonlySet<string> = new Set([
  'with',
  'and',
  'the',
  'on',
  'a',
  'an',
  'of',
  'using',
  'at',
  'to',
  'for',
  'each',
  'slow',
  'fast',
  'controlled',
  'explosive',
  'strict',
  'tempo',
  'pause',
  'paused',
]);

/** A leading "3 x " or "3x" sets-by-reps prefix, which DBF's own rows use. */
const SETS_PREFIX = /^\s*\d+\s*[x×](?![a-z])\s*/i;

/* ------------------------------------------------------ text helpers ---- */

/** Removes the leading "3 x" prefix so the rest of the name can be compared. */
function stripSetsPrefix(name: string): string {
  return name.replace(SETS_PREFIX, '');
}

function isNoise(token: string): boolean {
  return token.length < 2 || /^\d/.test(token) || FUZZY_NOISE.has(token);
}

/** Tokens for the fuzzy pass: normalised, shorthand expanded, noise removed. */
function fuzzyTokens(text: string): readonly string[] {
  return normalizeMoveKitText(text)
    .split(' ')
    .filter((token) => token.length > 0)
    .map((token) => MOVEKIT_ABBREVIATIONS.get(token) ?? token)
    .filter((token) => !isNoise(token));
}

/** Levenshtein distance over two strings, using two rolling rows. */
function editDistance(a: string, b: string): number {
  let previous = Array.from({ length: b.length + 1 }, (_, column) => column);
  for (let row = 1; row <= a.length; row += 1) {
    const current = [row];
    for (let column = 1; column <= b.length; column += 1) {
      const substitution = previous[column - 1] + (a[row - 1] === b[column - 1] ? 0 : 1);
      current[column] = Math.min(previous[column] + 1, current[column - 1] + 1, substitution);
    }
    previous = current;
  }
  return previous[b.length];
}

function tokensAlike(a: string, b: string): boolean {
  if (a === b) return true;
  const shorter = Math.min(a.length, b.length);
  if (shorter < MOVEKIT_FUZZY_THRESHOLDS.typoMinLength) return false;
  const longer = Math.max(a.length, b.length);
  return 1 - editDistance(a, b) / longer >= MOVEKIT_FUZZY_THRESHOLDS.typoMinSimilarity;
}

/* ----------------------------------------------------------- the index ---- */

type FuzzyCandidate = {
  readonly exercise: MoveKitExercise;
  readonly tokens: readonly string[];
};

type MatchIndex = {
  readonly bySlug: ReadonlyMap<string, MoveKitExercise>;
  /** Names compared strictly, with no singularising. */
  readonly byFoldedName: ReadonlyMap<string, readonly MoveKitExercise[]>;
  /** Names compared after singularising, so "Lunges" can find "Lunge". */
  readonly byName: ReadonlyMap<string, readonly MoveKitExercise[]>;
  readonly byAlias: ReadonlyMap<string, readonly MoveKitExercise[]>;
  readonly fuzzyCandidates: readonly FuzzyCandidate[];
};

function addUnique(map: Map<string, MoveKitExercise[]>, key: string, exercise: MoveKitExercise): void {
  if (key.length === 0) return;
  const list = map.get(key) ?? [];
  if (!list.includes(exercise)) list.push(exercise);
  map.set(key, list);
}

function buildIndex(exercises: readonly MoveKitExercise[]): MatchIndex {
  const bySlug = new Map<string, MoveKitExercise>();
  const byFoldedName = new Map<string, MoveKitExercise[]>();
  const byName = new Map<string, MoveKitExercise[]>();
  const byAlias = new Map<string, MoveKitExercise[]>();
  const fuzzyCandidates: FuzzyCandidate[] = [];

  for (const exercise of exercises) {
    if (!bySlug.has(exercise.slug)) bySlug.set(exercise.slug, exercise);
    addUnique(byFoldedName, foldMoveKitText(exercise.name), exercise);
    addUnique(byName, normalizeMoveKitText(exercise.name), exercise);
    fuzzyCandidates.push({ exercise, tokens: fuzzyTokens(exercise.name) });
    for (const alias of exercise.aliases) {
      addUnique(byAlias, normalizeMoveKitText(alias), exercise);
      fuzzyCandidates.push({ exercise, tokens: fuzzyTokens(alias) });
    }
  }

  return {
    bySlug,
    byFoldedName,
    byName,
    byAlias,
    fuzzyCandidates: fuzzyCandidates.filter((c) => c.tokens.length >= 2),
  };
}

/* ------------------------------------------------------- matching steps ---- */

/** The fraction of the coach's words a candidate explains, or null if it does not qualify. */
function coverageOf(candidate: readonly string[], coach: readonly string[]): number | null {
  const candidateMatched = candidate.filter((token) => coach.some((word) => tokensAlike(token, word))).length;
  if (candidateMatched !== candidate.length || candidateMatched < MOVEKIT_FUZZY_THRESHOLDS.minShared) return null;

  const coachMatched = coach.filter((word) => candidate.some((token) => tokensAlike(token, word))).length;
  const coverage = coachMatched / coach.length;
  return coverage >= MOVEKIT_FUZZY_THRESHOLDS.minCoverage ? coverage : null;
}

function fuzzyMatch(index: MatchIndex, coach: readonly string[]): MoveKitMatch | null {
  if (coach.length < MOVEKIT_FUZZY_THRESHOLDS.minShared) return null;

  let bestCoverage = 0;
  let winners: MoveKitExercise[] = [];
  for (const candidate of index.fuzzyCandidates) {
    const coverage = coverageOf(candidate.tokens, coach);
    if (coverage === null) continue;
    if (coverage > bestCoverage) {
      bestCoverage = coverage;
      winners = [candidate.exercise];
    } else if (coverage === bestCoverage && !winners.includes(candidate.exercise)) {
      winners.push(candidate.exercise);
    }
  }

  // A tie between different exercises is ambiguous, so it is no match at all.
  if (winners.length !== 1) return null;
  return {
    exercise: winners[0],
    reason: 'fuzzy',
    confidence: CONFIDENCE.fuzzyBase + CONFIDENCE.fuzzySpan * bestCoverage,
  };
}

/** A slug-shaped string ("Push_Up", " push-up ") normalised to kebab case, then looked up. */
function slugHit(index: MatchIndex, raw: string | null | undefined): MoveKitExercise | null {
  if (typeof raw !== 'string') return null;
  const slug = raw.trim().toLowerCase().replace(/[\s_]+/g, '-').replace(/-+/g, '-');
  if (slug.length === 0) return null;
  return index.bySlug.get(slug) ?? null;
}

function matchWith(index: MatchIndex, input: MoveKitMatchInput): MoveKitMatch | null {
  const name = typeof input.name === 'string' ? stripSetsPrefix(input.name) : '';
  if (foldMoveKitText(name).length === 0) return matchByStoredKeys(index, input);
  return matchByName(index, name);
}

/** With no name to compare, the stored keys are the only evidence there is. */
function matchByStoredKeys(index: MatchIndex, input: MoveKitMatchInput): MoveKitMatch | null {
  const byKey = slugHit(index, input.exerciseKey);
  if (byKey !== null) return { exercise: byKey, reason: 'key', confidence: CONFIDENCE.key };

  const bySlug = slugHit(index, input.imageKey);
  if (bySlug !== null) return { exercise: bySlug, reason: 'slug', confidence: CONFIDENCE.slug };

  return null;
}

/** Matches a non-blank name: exact, then normalised, then alias, then fuzzy. */
function matchByName(index: MatchIndex, name: string): MoveKitMatch | null {
  // Exact-name and alias hits that name more than one exercise are ambiguous.
  // They stop the matcher rather than falling through, because the next step
  // could pick a different exercise and make the ambiguity look resolved.
  // The strict comparison goes first: a coach who types a name exactly as
  // MoveKit spells it must get that exercise, even when singularising would
  // make it collide with a near-identical name ("Barbell Lunges" and
  // "Barbell Lunge" are two exercises).
  const strictHits = index.byFoldedName.get(foldMoveKitText(name)) ?? [];
  if (strictHits.length > 0) {
    return strictHits.length === 1 ? { exercise: strictHits[0], reason: 'name', confidence: CONFIDENCE.name } : null;
  }

  const normalized = normalizeMoveKitText(name);

  const nameHits = index.byName.get(normalized) ?? [];
  if (nameHits.length > 0) {
    return nameHits.length === 1 ? { exercise: nameHits[0], reason: 'name', confidence: CONFIDENCE.name } : null;
  }

  const aliasHits = index.byAlias.get(normalized) ?? [];
  if (aliasHits.length > 0) {
    return aliasHits.length === 1 ? { exercise: aliasHits[0], reason: 'alias', confidence: CONFIDENCE.alias } : null;
  }

  return fuzzyMatch(index, fuzzyTokens(name));
}

/**
 * A matcher over a fixed list of exercises. The index is built once, so a
 * caller that matches many rows pays for the catalogue once. Exported so the
 * ambiguity and threshold rules can be tested with hand-built fixtures.
 */
export function createMoveKitMatcher(
  exercises: readonly MoveKitExercise[],
): (input: MoveKitMatchInput) => MoveKitMatch | null {
  const index = buildIndex(exercises);
  return (input) => matchWith(index, input);
}

/** Matches a DBF exercise against the bundled MoveKit catalogue, or returns null. */
export const matchMoveKitExercise: (input: MoveKitMatchInput) => MoveKitMatch | null = createMoveKitMatcher(
  moveKitExercises(),
);
