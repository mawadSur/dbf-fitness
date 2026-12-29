/**
 * The Exercise Library's query layer: text search, filters and facet counts.
 *
 * Everything here is pure and synchronous, because it runs on every keystroke
 * over 711 rows and the list must never lag behind the thumb. Each exercise is
 * normalised once and cached by object identity (a `WeakMap`), so typing a
 * second letter costs a few string scans rather than a re-normalisation of the
 * whole catalogue.
 *
 * WHY EVERY QUERY WORD MUST MATCH (AND), NOT THE WHOLE PHRASE — a coach types
 * "db press" or "push ups" in whatever order comes to mind. A contiguous
 * phrase match finds nothing for "press db", and a single-word OR floods the
 * list with every "press". Requiring each word to appear somewhere in the
 * name or aliases finds what was meant in any order. Substring WITHIN a word
 * is allowed so "press" finds "Pressdown"-style prefixes and "lunge" finds
 * "lunges" even before singularising.
 *
 * WHY THE SCORE TIERS ARE THIS ORDER — an exact name is what the coach meant;
 * a name that starts with the query is the next most likely; a name that
 * contains it comes after that; a match that only lands in an alias is the
 * weakest, because aliases are coaches' shorthand and frequently collide
 * ("Hip Thrust" is an alias of a barbell movement, and a plain word in other
 * names).
 *
 * WHY THE TIE-BREAK IS NAME, THEN SLUG, WITH PLAIN CODE-UNIT COMPARISON — the
 * FlatList re-renders on every query change. A sort that is stable only
 * "because the input happened to be in that order" reshuffles rows the moment
 * the input changes. `localeCompare` was rejected because its order depends on
 * the device locale, so the same query could rank differently on two phones.
 *
 * WHY FILTERS ARE AND-ACROSS, OR-WITHIN — picking "Chest" and "Back" should
 * widen the list to either muscle, while picking "Dumbbell" after them should
 * narrow it. Ticking two equipment chips means "I have both", not "either".
 *
 * WHY MUSCLE FILTERS USE PRIMARY MUSCLES ONLY — the chips say "primary muscle".
 * Matching secondaries too would make "Chest" return every row where the
 * chest only assists (a tricep press-down with a chest stabiliser, say), and
 * the count next to the chip would disagree with what the coach sees in the
 * row's headline. Secondary muscles are still shown on the detail screen.
 *
 * WHY EMPTY ARRAYS MEAN "NO FILTER" — an unselected chip group must not hide
 * the whole library. An empty selection is therefore "everything", never
 * "nothing".
 */

import { moveKitExercises } from './catalog';
import {
  MOVEKIT_EQUIPMENT,
  MOVEKIT_MUSCLES,
  type MoveKitDifficulty,
  type MoveKitEquipment,
  type MoveKitExercise,
  type MoveKitMuscle,
  type MoveKitPattern,
} from './types';

export type MoveKitFilters = {
  readonly muscles?: readonly MoveKitMuscle[];
  readonly equipment?: readonly MoveKitEquipment[];
  readonly patterns?: readonly MoveKitPattern[];
  readonly difficulty?: readonly MoveKitDifficulty[];
};

export type MoveKitMuscleCounts = Readonly<Record<MoveKitMuscle, number>>;
export type MoveKitEquipmentCounts = Readonly<Record<MoveKitEquipment, number>>;

/**
 * Score tiers, highest first. Kept as named constants so the ranking reads as
 * a policy and a test can pin the order rather than a magic number.
 */
const RANK = {
  exactName: 5,
  nameStartsWith: 4,
  nameContains: 3,
  nameWords: 2,
  aliasOnly: 1,
  unranked: 0,
} as const;

/**
 * Coaches' shorthand that is common enough in DBF's own exercise names to be
 * worth expanding. The catalogue already carries most abbreviations as aliases
 * ("DB Bench Press"); this table covers the words a coach types that no alias
 * spells out. It is a `Map`, not an object literal, because a plain object
 * would answer `constructor` or `toString` for a query word and crash the
 * normaliser. Every value is a single normalised word.
 *
 * Shared with `./match.ts`, which expands the same shorthand on both sides of
 * its fuzzy comparison.
 */
export const MOVEKIT_ABBREVIATIONS: ReadonlyMap<string, string> = new Map([
  ['db', 'dumbbell'],
  ['bb', 'barbell'],
  ['kb', 'kettlebell'],
  ['bw', 'bodyweight'],
]);

const COMBINING_MARKS = /[\u0300-\u036f]/g;
const NON_ALPHANUMERIC = /[^a-z0-9]+/g;

/**
 * Plural-to-singular for exercise words. It is applied to BOTH the query and
 * the catalogue, so the exact rule matters less than the symmetry; the rules
 * are chosen so the common cases ("push-ups", "lunges", "raises", "dresses")
 * meet at the same stem. This is a copy of the rule in the pictogram resolver,
 * not an import, because the two modules speak different vocabularies.
 */
function singularize(word: string): string {
  if (word.length <= 2) return word;
  if (/[^aeiou]ies$/.test(word)) return `${word.slice(0, -3)}y`;
  if (/(x|z|ch|sh|ss)es$/.test(word)) return word.slice(0, -2);
  if (/[^s]s$/.test(word)) return word.slice(0, -1);
  return word;
}

/**
 * Lower-cases, strips accents and punctuation, and collapses spaces, but keeps
 * the words exactly as written. "Barbell Lunges!" becomes "barbell lunges".
 * This is the strict comparison: the matcher uses it before the singularising
 * one, so a coach who types an exercise's own name gets that exercise even
 * when singularising would make it collide with a near-identical name.
 */
export function foldMoveKitText(text: string): string {
  return text
    .normalize('NFKD')
    .replace(COMBINING_MARKS, '')
    .toLowerCase()
    .replace(NON_ALPHANUMERIC, ' ')
    .trim()
    .split(' ')
    .filter((word) => word.length > 0)
    .join(' ');
}

/**
 * Folds the text, then singularises each word, so "Push-Ups!", "push ups" and
 * "PUSH-UP" all reduce to "push up". Exported so the DBF matcher and the search
 * index agree on what a word is.
 */
export function normalizeMoveKitText(text: string): string {
  return foldMoveKitText(text)
    .split(' ')
    .filter((word) => word.length > 0)
    .map(singularize)
    .join(' ');
}

function wordsOf(normalized: string): readonly string[] {
  return normalized.length === 0 ? [] : normalized.split(' ');
}

/* ------------------------------------------------------------ query plan ---- */

type QueryTerm = {
  /** The word itself, plus its expansion when it is a known abbreviation. */
  readonly alternatives: readonly string[];
};

type QueryPlan = {
  /** Whole-query forms to test for exact / prefix / contains: as typed, and expanded. */
  readonly phrases: readonly string[];
  readonly terms: readonly QueryTerm[];
};

function planQuery(query: string): QueryPlan {
  const words = wordsOf(normalizeMoveKitText(query));
  const terms: QueryTerm[] = words.map((word) => {
    const expansion = MOVEKIT_ABBREVIATIONS.get(word);
    return { alternatives: expansion === undefined ? [word] : [word, expansion] };
  });

  const asTyped = words.join(' ');
  const expanded = terms.map((term) => term.alternatives[term.alternatives.length - 1]).join(' ');
  const phrases = expanded === asTyped ? [asTyped] : [asTyped, expanded];
  return { phrases: phrases.filter((phrase) => phrase.length > 0), terms };
}

/* ------------------------------------------------------- per-row index ---- */

type IndexedExercise = {
  readonly exercise: MoveKitExercise;
  /** The normalised name, whole. Used for exact / prefix / contains checks. */
  readonly name: string;
  readonly nameWords: readonly string[];
  /** Every word from every alias, flattened. */
  readonly aliasWords: readonly string[];
};

const INDEX = new WeakMap<MoveKitExercise, IndexedExercise>();

function indexOf(exercise: MoveKitExercise): IndexedExercise {
  const cached = INDEX.get(exercise);
  if (cached !== undefined) return cached;

  const name = normalizeMoveKitText(exercise.name);
  const built: IndexedExercise = {
    exercise,
    name,
    nameWords: wordsOf(name),
    aliasWords: wordsOf(normalizeMoveKitText(exercise.aliases.join(' '))),
  };
  INDEX.set(exercise, built);
  return built;
}

/** True when some word in `words` contains one of the term's alternatives. */
function termHits(term: QueryTerm, words: readonly string[]): boolean {
  return words.some((word) => term.alternatives.some((alternative) => word.includes(alternative)));
}

/**
 * The rank of one exercise against the query, or null when it does not match.
 * Every term must hit the name or an alias; a term that hits only an alias
 * drops the score to the lowest matched tier.
 */
function scoreEntry(entry: IndexedExercise, plan: QueryPlan): number | null {
  if (plan.terms.length === 0) return RANK.unranked;

  let everyTermInName = true;
  for (const term of plan.terms) {
    if (termHits(term, entry.nameWords)) continue;
    everyTermInName = false;
    if (!termHits(term, entry.aliasWords)) return null;
  }
  if (!everyTermInName) return RANK.aliasOnly;

  if (plan.phrases.includes(entry.name)) return RANK.exactName;
  if (plan.phrases.some((phrase) => entry.name.startsWith(phrase))) return RANK.nameStartsWith;
  if (plan.phrases.some((phrase) => entry.name.includes(phrase))) return RANK.nameContains;
  return RANK.nameWords;
}

/* ----------------------------------------------------------- filtering ---- */

/** An unset or empty selection matches everything; otherwise any selected value may match. */
function anyOf<T extends string>(selected: readonly T[] | undefined, values: readonly T[]): boolean {
  if (selected === undefined || selected.length === 0) return true;
  return selected.some((choice) => values.includes(choice));
}

function passesFilters(exercise: MoveKitExercise, filters: MoveKitFilters): boolean {
  return (
    anyOf(filters.muscles, exercise.primaryMuscles) &&
    anyOf(filters.equipment, exercise.equipment) &&
    anyOf(filters.patterns, exercise.movementPattern) &&
    anyOf(filters.difficulty, [exercise.difficulty])
  );
}

/* ------------------------------------------------------------- ranking ---- */

type Scored = {
  readonly exercise: MoveKitExercise;
  readonly score: number;
};

/** Higher score first; then name, then slug, both in plain code-unit order. */
function compareScored(a: Scored, b: Scored): number {
  if (a.score !== b.score) return b.score - a.score;
  if (a.exercise.name !== b.exercise.name) return a.exercise.name < b.exercise.name ? -1 : 1;
  if (a.exercise.slug !== b.exercise.slug) return a.exercise.slug < b.exercise.slug ? -1 : 1;
  return 0;
}

/**
 * Searches and filters the exercises, best match first.
 *
 * An empty or blank query with no filters returns the whole list in name
 * order. A query that is non-blank but contains no letters or digits (for
 * example, only punctuation or a non-Latin script) returns nothing. Returning
 * the whole list there would look like the search had ignored the query.
 */
export function searchMoveKit(
  query: string,
  filters: MoveKitFilters = {},
  exercises: readonly MoveKitExercise[] = moveKitExercises(),
): readonly MoveKitExercise[] {
  const plan = planQuery(query);
  if (query.trim().length > 0 && plan.terms.length === 0) return [];

  const scored: Scored[] = [];
  for (const exercise of exercises) {
    if (!passesFilters(exercise, filters)) continue;
    const score = scoreEntry(indexOf(exercise), plan);
    if (score !== null) scored.push({ exercise, score });
  }
  scored.sort(compareScored);
  return scored.map((entry) => entry.exercise);
}

/* -------------------------------------------------------------- facets ---- */

/**
 * Builds a count for every key in `keys`, so a chip with no matches shows 0
 * rather than disappearing. The keys come from the validated `MOVEKIT_*`
 * arrays and every value counted was validated against the same arrays, so
 * the cast is sound.
 */
function countKeys<T extends string>(
  keys: readonly T[],
  results: readonly MoveKitExercise[],
  pick: (exercise: MoveKitExercise) => readonly T[],
): Readonly<Record<T, number>> {
  const counts = new Map<T, number>(keys.map((key) => [key, 0] as const));
  for (const exercise of results) {
    for (const key of pick(exercise)) counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return Object.fromEntries(counts) as Readonly<Record<T, number>>;
}

/**
 * How many of `results` have each muscle as a PRIMARY muscle. That is the
 * number a muscle chip would leave, since the muscle filter matches primaries.
 */
export function countMoveKitMuscles(results: readonly MoveKitExercise[]): MoveKitMuscleCounts {
  return countKeys(MOVEKIT_MUSCLES, results, (exercise) => exercise.primaryMuscles);
}

/** How many of `results` use each equipment item. */
export function countMoveKitEquipment(results: readonly MoveKitExercise[]): MoveKitEquipmentCounts {
  return countKeys(MOVEKIT_EQUIPMENT, results, (exercise) => exercise.equipment);
}
