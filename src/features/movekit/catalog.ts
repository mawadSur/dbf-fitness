/**
 * The MoveKit catalogue, loaded once and validated row by row.
 *
 * WHY VALIDATE INSTEAD OF CASTING — `data/catalog.json` is written by a network
 * script (`scripts/sync-movekit-catalog.ts`) from an API this app does not
 * control. A cast (`catalog as MoveKitCatalog`) would let a renamed muscle, a
 * new equipment value or a `null` where an array belongs reach the screens
 * looking like a valid value. The first symptom would be a
 * `Record<MoveKitMuscle, …>` lookup returning `undefined` deep inside the
 * muscle map, which is the hardest kind of bug to trace back to a data file.
 * So every value is narrowed with the `isMoveKit*` guards from `./types`, and
 * the policy is deliberately asymmetric:
 *
 *  - an unknown taxonomy value is DROPPED from its array. The exercise still
 *    shows, just without that muscle or item of equipment, which is a true
 *    but incomplete fact rather than a false one;
 *  - a row that cannot be identified or classified (no id, slug or name, or an
 *    unknown difficulty or access) is dropped whole. A half-known exercise
 *    shown as if it were complete is worse than one left out;
 *  - a duplicate id or slug keeps the FIRST row, so both indexes stay
 *    one-to-one and no lookup can be ambiguous.
 *
 * WHY THE COUNTS ARE RECOMPUTED — the file's own `count` and `licensedCount`
 * describe the file as written. They are not the rows that survived
 * validation, and the UI must agree with what it can actually show.
 *
 * WHY THE INDEXES ARE BUILT ONCE — the Exercise Library asks for an exercise
 * by slug on every row render. A `Map` built at module scope makes that O(1)
 * with no per-render allocation. The rejected alternative, `.find()` over 711
 * rows on each call, is cheap once but multiplies by every visible list cell
 * on every scroll frame.
 *
 * LICENCE — this module reads metadata only (CC BY 4.0). It never touches
 * media; that boundary is enforced in `./media.ts`.
 */

import catalogFile from './data/catalog.json';
import {
  isMoveKitDifficulty,
  isMoveKitEquipment,
  isMoveKitMuscle,
  isMoveKitPattern,
  type MoveKitAccess,
  type MoveKitCatalog,
  type MoveKitExercise,
  type MoveKitLicense,
} from './types';

/** The counts the Exercise Library shows, all recomputed from validated rows. */
export type MoveKitCounts = {
  readonly total: number;
  /** Rows whose clip this account is licensed for. */
  readonly licensed: number;
  /** Rows that carry MoveKit's audited coaching copy. */
  readonly withCues: number;
};

/**
 * Used only if the licence block in the file is malformed. The attribution is
 * a CONDITION of the CC BY 4.0 licence, so it must never be silently dropped
 * because a generated file lost a field.
 */
const FALLBACK_LICENSE: MoveKitLicense = {
  name: 'CC BY 4.0',
  url: 'https://creativecommons.org/licenses/by/4.0/',
  attribution: 'MoveKit, https://movekit.com',
  note: 'Exercise metadata only. No MoveKit media is included or linked.',
};

/* ------------------------------------------------------- narrowing helpers ---- */

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** A trimmed, non-empty string, or null. Blank strings are treated as absent. */
function text(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/** A list of non-empty strings. Anything that is not an array becomes []. */
function textList(value: unknown): readonly string[] {
  if (!Array.isArray(value)) return [];
  const items: readonly unknown[] = value;
  const out: string[] = [];
  for (const item of items) {
    const trimmed = text(item);
    if (trimmed !== null) out.push(trimmed);
  }
  return out;
}

/**
 * A taxonomy array with unknown members removed. This is the "dropped from
 * that array" policy in the header: the guard decides membership, nothing is
 * coerced or cast.
 */
function taxonomy<T extends string>(value: unknown, isKnown: (candidate: unknown) => candidate is T): readonly T[] {
  if (!Array.isArray(value)) return [];
  const items: readonly unknown[] = value;
  return items.filter(isKnown);
}

function finiteOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function accessOrNull(value: unknown): MoveKitAccess | null {
  return value === 'licensed' || value === 'locked' ? value : null;
}

/**
 * Only `https://movekit.com/` purchase links survive. Anything else (a relative
 * path, a `javascript:` URL, an http page, or a link to some other host) would
 * be handed to `Linking.openURL`, so the allow-list is the only place a bad
 * value can be stopped. The host is pinned rather than just the scheme, because
 * an `https://` check alone would still let a generated row send a coach to any
 * site on the internet.
 */
function purchaseUrlOrNull(value: unknown): string | null {
  const url = text(value);
  return url !== null && url.startsWith('https://movekit.com/') ? url : null;
}

/* ---------------------------------------------------------- row parsing ---- */

/** One raw catalogue row to a `MoveKitExercise`, or null if it cannot be trusted. */
export function parseMoveKitExercise(raw: unknown): MoveKitExercise | null {
  if (!isRecord(raw)) return null;

  const id = text(raw.id);
  const slug = text(raw.slug);
  const name = text(raw.name);
  if (id === null || slug === null || name === null) return null;

  const difficulty = raw.difficulty;
  const access = accessOrNull(raw.access);
  if (!isMoveKitDifficulty(difficulty) || access === null) return null;

  return {
    id,
    slug,
    name,
    aliases: textList(raw.aliases),
    primaryMuscles: taxonomy(raw.primaryMuscles, isMoveKitMuscle),
    secondaryMuscles: taxonomy(raw.secondaryMuscles, isMoveKitMuscle),
    equipment: taxonomy(raw.equipment, isMoveKitEquipment),
    implementsNeeded: finiteOrNull(raw.implementsNeeded),
    movementPattern: taxonomy(raw.movementPattern, isMoveKitPattern),
    difficulty,
    durationSeconds: finiteOrNull(raw.durationSeconds),
    access,
    purchaseUrl: purchaseUrlOrNull(raw.purchaseUrl),
    description: text(raw.description),
    instructions: textList(raw.instructions),
    commonMistakes: textList(raw.commonMistakes),
  };
}

function parseLicense(raw: unknown): MoveKitLicense {
  if (!isRecord(raw)) return FALLBACK_LICENSE;
  const name = text(raw.name);
  const url = text(raw.url);
  const attribution = text(raw.attribution);
  const note = text(raw.note);
  if (name === null || url === null || attribution === null || note === null) return FALLBACK_LICENSE;
  return { name, url, attribution, note };
}

/**
 * Validates a whole catalogue payload. Exported so the policy can be tested
 * with hand-built fixtures; the app itself only ever calls it on the bundled
 * file, through `MOVEKIT_CATALOG` below.
 */
export function parseMoveKitCatalog(raw: unknown): MoveKitCatalog {
  const root = isRecord(raw) ? raw : {};
  const rows: readonly unknown[] = Array.isArray(root.exercises) ? root.exercises : [];

  const seenIds = new Set<string>();
  const seenSlugs = new Set<string>();
  const exercises: MoveKitExercise[] = [];
  for (const row of rows) {
    const exercise = parseMoveKitExercise(row);
    if (exercise === null) continue;
    if (seenIds.has(exercise.id) || seenSlugs.has(exercise.slug)) continue;
    seenIds.add(exercise.id);
    seenSlugs.add(exercise.slug);
    exercises.push(exercise);
  }

  return {
    license: parseLicense(root.license),
    source: text(root.source) ?? '',
    count: exercises.length,
    licensedCount: exercises.filter((exercise) => exercise.access === 'licensed').length,
    exercises,
  };
}

/** True when the exercise carries any of MoveKit's audited coaching copy. */
export function hasMoveKitCues(exercise: MoveKitExercise): boolean {
  return exercise.description !== null || exercise.instructions.length > 0 || exercise.commonMistakes.length > 0;
}

/* ----------------------------------------------------------- the catalogue ---- */

/** The bundled catalogue, validated. Parsing 711 rows is cheap and happens once. */
export const MOVEKIT_CATALOG: MoveKitCatalog = parseMoveKitCatalog(catalogFile);

/** The CC BY 4.0 notice. Rendering it is a licence condition, so screens import it. */
export const MOVEKIT_LICENSE: MoveKitLicense = MOVEKIT_CATALOG.license;

export const MOVEKIT_COUNTS: MoveKitCounts = {
  total: MOVEKIT_CATALOG.count,
  licensed: MOVEKIT_CATALOG.licensedCount,
  withCues: MOVEKIT_CATALOG.exercises.filter(hasMoveKitCues).length,
};

const BY_SLUG: ReadonlyMap<string, MoveKitExercise> = new Map(
  MOVEKIT_CATALOG.exercises.map((exercise) => [exercise.slug, exercise] as const),
);

const BY_ID: ReadonlyMap<string, MoveKitExercise> = new Map(
  MOVEKIT_CATALOG.exercises.map((exercise) => [exercise.id, exercise] as const),
);

/** Every validated exercise, in the catalogue's own order. */
export function moveKitExercises(): readonly MoveKitExercise[] {
  return MOVEKIT_CATALOG.exercises;
}

/**
 * The exercise with this slug, or null. Backed by a `Map`, so a route param
 * such as `__proto__` or `constructor` misses cleanly instead of reaching
 * Object.prototype the way a plain object lookup would.
 */
export function moveKitBySlug(slug: string): MoveKitExercise | null {
  return BY_SLUG.get(slug) ?? null;
}

/** The exercise with this MoveKit id, or null. */
export function moveKitById(id: string): MoveKitExercise | null {
  return BY_ID.get(id) ?? null;
}
