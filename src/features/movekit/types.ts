/**
 * The MoveKit catalogue's vocabulary, as TypeScript unions.
 *
 * These are not invented names: every member of every union below is copied
 * from MoveKit's own OpenAPI document (`https://api.movekit.com/v1/openapi.json`,
 * the `muscle` and `equipment` query-parameter enums) and from the taxonomy the
 * 711 rows actually use. Spelling them out as unions rather than as `string`
 * buys two things the app needs:
 *
 *  - The muscle map in `src/features/muscleMap` can be a
 *    `Record<MoveKitMuscle, …>`, so adding a 17th muscle to the catalogue is a
 *    COMPILE error in the map rather than a silently un-highlighted body part.
 *  - The filter chips are generated from the unions, so the Exercise Library
 *    cannot drift out of step with the data (all 16 muscles, all 29 equipment).
 *
 * The generated catalogue is still validated at load time
 * (`src/features/movekit/catalog.ts`) rather than cast: it is produced by a
 * network script, so a new taxonomy value must degrade to "unknown" at runtime
 * instead of corrupting a `Record` lookup.
 *
 * LICENCE — the metadata these types describe is MoveKit's CC BY 4.0 data
 * ("MoveKit, https://movekit.com"). The licence covers DATA ONLY and grants no
 * rights to MoveKit media; see `media.ts` for where that boundary is enforced.
 */

/** The 16 primary muscles, exactly as the API's `muscle` enum spells them. */
export const MOVEKIT_MUSCLES = [
  'Adductors',
  'Back',
  'Biceps',
  'Calves',
  'Chest',
  'Core',
  'Forearms',
  'Glutes',
  'Hamstrings',
  'Lower Back',
  'Neck',
  'Quadriceps',
  'Shoulders',
  'Tibialis',
  'Trapezius',
  'Triceps',
] as const;

export type MoveKitMuscle = (typeof MOVEKIT_MUSCLES)[number];

/** The 29 equipment values, exactly as the API's `equipment` enum spells them. */
export const MOVEKIT_EQUIPMENT = [
  'Backpack',
  'Band',
  'Barbell',
  'Battle Ropes',
  'Bench',
  'Bicycle',
  'Bodyweight',
  'Box',
  'Cable Machine',
  'Chair',
  'Dip Bars',
  'Dowel',
  'Dumbbell',
  'Foam Roller',
  'Kettlebell',
  'Landmine',
  'Machine',
  'Medicine Ball',
  'Pole',
  'Pull-up Bar',
  'Sled',
  'Slider',
  'Squat Rack',
  'Stability Ball',
  'Suspension Straps',
  'Towel',
  'Wall',
  'Weight Plate',
  'Wrist Roller',
] as const;

export type MoveKitEquipment = (typeof MOVEKIT_EQUIPMENT)[number];

/** The 14 movement patterns the catalogue uses. */
export const MOVEKIT_PATTERNS = [
  'Cardio',
  'Carry',
  'Core',
  'Hinge',
  'Hip Abduction',
  'Isolation',
  'Lunge',
  'Mobility',
  'Plyometric',
  'Pull',
  'Push',
  'Rotation',
  'Squat',
  'Stretch',
] as const;

export type MoveKitPattern = (typeof MOVEKIT_PATTERNS)[number];

export const MOVEKIT_DIFFICULTIES = ['beginner', 'intermediate', 'advanced'] as const;

export type MoveKitDifficulty = (typeof MOVEKIT_DIFFICULTIES)[number];

/**
 * Whether this account may show MoveKit's own clip for an exercise.
 *
 * `licensed` — the importer downloaded it; the clip is a bundled local asset.
 * `locked`   — a pack would unlock it. The app still shows everything about the
 *              movement (it is CC BY data) and demonstrates it with the 3D
 *              Coach; only MoveKit's rendered clip is withheld, with a link out.
 */
export type MoveKitAccess = 'licensed' | 'locked';

/**
 * One exercise, as the app sees it.
 *
 * `instructions` and `commonMistakes` are MoveKit's audited coaching copy. They
 * arrive only for exercises the account is licensed for — the API omits them
 * from a locked summary — so both are `readonly string[]` that are frequently
 * EMPTY, and every screen has to treat empty as normal rather than as an error.
 */
export type MoveKitExercise = {
  /** MoveKit's numeric id, as a string. Stable across catalogue rebuilds. */
  readonly id: string;
  /** Kebab-case, unique, and the app's own route param. */
  readonly slug: string;
  readonly name: string;
  /** Other names coaches use for it; searched alongside `name`. */
  readonly aliases: readonly string[];
  readonly primaryMuscles: readonly MoveKitMuscle[];
  readonly secondaryMuscles: readonly MoveKitMuscle[];
  readonly equipment: readonly MoveKitEquipment[];
  /** 2 for a matched pair of dumbbells/kettlebells, 1 for one, null for neither. */
  readonly implementsNeeded: number | null;
  readonly movementPattern: readonly MoveKitPattern[];
  readonly difficulty: MoveKitDifficulty;
  /** Length of MoveKit's clip in seconds; also a decent cue for a rep's tempo. */
  readonly durationSeconds: number | null;
  readonly access: MoveKitAccess;
  /** MoveKit's page for a locked exercise. Never a price — those are per-country. */
  readonly purchaseUrl: string | null;
  readonly description: string | null;
  /** MoveKit's audited cues. Empty for a locked exercise. */
  readonly instructions: readonly string[];
  /** MoveKit's audited mistakes. Empty for a locked exercise. */
  readonly commonMistakes: readonly string[];
};

/**
 * The CC BY 4.0 notice carried with the data. Rendering it is a CONDITION of
 * the licence, which is why it travels in the payload rather than in a comment.
 */
export type MoveKitLicense = {
  readonly name: string;
  readonly url: string;
  readonly attribution: string;
  readonly note: string;
};

export type MoveKitCatalog = {
  readonly license: MoveKitLicense;
  readonly source: string;
  readonly count: number;
  readonly licensedCount: number;
  readonly exercises: readonly MoveKitExercise[];
};

/* ----------------------------------------------------------- narrowing ---- */

const MUSCLE_SET: ReadonlySet<string> = new Set(MOVEKIT_MUSCLES);
const EQUIPMENT_SET: ReadonlySet<string> = new Set(MOVEKIT_EQUIPMENT);
const PATTERN_SET: ReadonlySet<string> = new Set(MOVEKIT_PATTERNS);
const DIFFICULTY_SET: ReadonlySet<string> = new Set(MOVEKIT_DIFFICULTIES);

export function isMoveKitMuscle(value: unknown): value is MoveKitMuscle {
  return typeof value === 'string' && MUSCLE_SET.has(value);
}

export function isMoveKitEquipment(value: unknown): value is MoveKitEquipment {
  return typeof value === 'string' && EQUIPMENT_SET.has(value);
}

export function isMoveKitPattern(value: unknown): value is MoveKitPattern {
  return typeof value === 'string' && PATTERN_SET.has(value);
}

export function isMoveKitDifficulty(value: unknown): value is MoveKitDifficulty {
  return typeof value === 'string' && DIFFICULTY_SET.has(value);
}
