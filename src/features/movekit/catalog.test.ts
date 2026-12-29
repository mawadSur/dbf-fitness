import rawCatalog from './data/catalog.json';
import {
  hasMoveKitCues,
  MOVEKIT_CATALOG,
  MOVEKIT_COUNTS,
  MOVEKIT_LICENSE,
  moveKitById,
  moveKitBySlug,
  moveKitExercises,
  parseMoveKitCatalog,
  parseMoveKitExercise,
} from './catalog';
import { MOVEKIT_EQUIPMENT, MOVEKIT_MUSCLES, MOVEKIT_PATTERNS, type MoveKitExercise } from './types';

/** A complete, valid raw row. Each test overrides only the field it is about. */
function rawRow(overrides: Readonly<Record<string, unknown>> = {}): Record<string, unknown> {
  return {
    id: '1',
    slug: 'test-row',
    name: 'Test Row',
    aliases: ['Row'],
    primaryMuscles: ['Back'],
    secondaryMuscles: ['Biceps'],
    equipment: ['Dumbbell'],
    implementsNeeded: 1,
    movementPattern: ['Pull'],
    difficulty: 'beginner',
    durationSeconds: 4.5,
    access: 'locked',
    purchaseUrl: 'https://movekit.com/exercises/test-row',
    description: null,
    instructions: [],
    commonMistakes: [],
    ...overrides,
  };
}

describe('the bundled catalogue', () => {
  it('loads all 711 rows and the counts the library shows', () => {
    expect(MOVEKIT_CATALOG.exercises).toHaveLength(711);
    expect(MOVEKIT_COUNTS).toEqual({ total: 711, licensed: 12, withCues: 12 });
  });

  it('keeps every row in the file, so validation drops none of them', () => {
    expect(MOVEKIT_CATALOG.exercises).toHaveLength(rawCatalog.exercises.length);
    expect(rawCatalog.count).toBe(711);
  });

  it('keeps every muscle, equipment item and pattern each raw row listed', () => {
    const validated = new Map(MOVEKIT_CATALOG.exercises.map((exercise) => [exercise.slug, exercise] as const));
    for (const raw of rawCatalog.exercises) {
      const exercise = validated.get(raw.slug);
      expect(exercise).toBeDefined();
      expect(exercise?.primaryMuscles).toHaveLength(raw.primaryMuscles.length);
      expect(exercise?.secondaryMuscles).toHaveLength(raw.secondaryMuscles.length);
      expect(exercise?.equipment).toHaveLength(raw.equipment.length);
      expect(exercise?.movementPattern).toHaveLength(raw.movementPattern.length);
    }
  });

  it('uses only taxonomy values from the MoveKit unions', () => {
    for (const exercise of MOVEKIT_CATALOG.exercises) {
      for (const muscle of [...exercise.primaryMuscles, ...exercise.secondaryMuscles]) {
        expect(MOVEKIT_MUSCLES).toContain(muscle);
      }
      for (const item of exercise.equipment) expect(MOVEKIT_EQUIPMENT).toContain(item);
      for (const pattern of exercise.movementPattern) expect(MOVEKIT_PATTERNS).toContain(pattern);
    }
  });

  it('has unique slugs and unique ids', () => {
    expect(new Set(MOVEKIT_CATALOG.exercises.map((e) => e.slug)).size).toBe(711);
    expect(new Set(MOVEKIT_CATALOG.exercises.map((e) => e.id)).size).toBe(711);
  });

  it('has exactly 12 licensed rows, and they are the only rows that carry cues', () => {
    const licensed = MOVEKIT_CATALOG.exercises.filter((e) => e.access === 'licensed').map((e) => e.slug);
    const withCues = MOVEKIT_CATALOG.exercises.filter(hasMoveKitCues).map((e) => e.slug);
    expect(licensed).toHaveLength(12);
    expect(withCues.sort()).toEqual([...licensed].sort());
  });

  it('gives every locked row empty coaching copy and a MoveKit purchase link', () => {
    const locked = MOVEKIT_CATALOG.exercises.filter((e) => e.access === 'locked');
    expect(locked).toHaveLength(699);
    for (const exercise of locked) {
      expect(exercise.description).toBeNull();
      expect(exercise.instructions).toEqual([]);
      expect(exercise.commonMistakes).toEqual([]);
      expect(exercise.purchaseUrl).toMatch(/^https:\/\/movekit\.com\/exercises\//);
    }
  });

  it('contains no MoveKit preview host or media file anywhere in its exercise rows', () => {
    // This is the licence guarantee. The one occurrence of the preview host in
    // the file is inside the licence NOTE, which describes the restriction; it
    // is deliberately outside the rows this assertion covers.
    const rows = JSON.stringify(MOVEKIT_CATALOG.exercises);
    const rawRows = JSON.stringify(rawCatalog.exercises);
    expect(rows).not.toContain('previews.movekit.com');
    expect(rawRows).not.toContain('previews.movekit.com');
    expect(rows).not.toMatch(/\.(mp4|webp|jpg|png)\b/);
  });

  it('carries the CC BY 4.0 attribution the licence requires', () => {
    expect(MOVEKIT_LICENSE.name).toBe('CC BY 4.0');
    expect(MOVEKIT_LICENSE.url).toBe('https://creativecommons.org/licenses/by/4.0/');
    expect(MOVEKIT_LICENSE.attribution).toBe('MoveKit, https://movekit.com');
  });
});

describe('lookups', () => {
  it('finds an exercise by slug and by id, and they are the same object', () => {
    const byHipThrustSlug = moveKitBySlug('barbell-hip-thrust');
    expect(byHipThrustSlug?.name).toBe('Barbell Hip Thrust');
    expect(moveKitById('221')).toBe(byHipThrustSlug);
  });

  it('returns the same object as the exercise list, not a copy', () => {
    const exercise = moveKitExercises()[0];
    expect(moveKitBySlug(exercise.slug)).toBe(exercise);
    expect(moveKitExercises()).toHaveLength(711);
  });

  it('resolves every slug back to its own row', () => {
    expect(MOVEKIT_CATALOG.exercises.every((e) => moveKitBySlug(e.slug) === e)).toBe(true);
  });

  it('returns null for unknown slugs and ids', () => {
    expect(moveKitBySlug('no-such-exercise')).toBeNull();
    expect(moveKitById('no-such-id')).toBeNull();
  });

  it('returns null for prototype keys, not Object.prototype members', () => {
    expect(moveKitBySlug('constructor')).toBeNull();
    expect(moveKitBySlug('__proto__')).toBeNull();
    expect(moveKitById('toString')).toBeNull();
  });
});

describe('parseMoveKitExercise', () => {
  it('returns a complete exercise from a valid row', () => {
    const exercise = parseMoveKitExercise(rawRow());
    expect(exercise).toEqual({
      id: '1',
      slug: 'test-row',
      name: 'Test Row',
      aliases: ['Row'],
      primaryMuscles: ['Back'],
      secondaryMuscles: ['Biceps'],
      equipment: ['Dumbbell'],
      implementsNeeded: 1,
      movementPattern: ['Pull'],
      difficulty: 'beginner',
      durationSeconds: 4.5,
      access: 'locked',
      purchaseUrl: 'https://movekit.com/exercises/test-row',
      description: null,
      instructions: [],
      commonMistakes: [],
    });
  });

  it('drops unknown muscles, equipment and patterns from their arrays and keeps the rest', () => {
    const exercise = parseMoveKitExercise(
      rawRow({
        primaryMuscles: ['Back', 'Pecs'],
        secondaryMuscles: ['Lats?'],
        equipment: ['Jet Pack', 'Dumbbell'],
        movementPattern: ['Yank', 'Pull'],
      }),
    );
    expect(exercise?.primaryMuscles).toEqual(['Back']);
    expect(exercise?.secondaryMuscles).toEqual([]);
    expect(exercise?.equipment).toEqual(['Dumbbell']);
    expect(exercise?.movementPattern).toEqual(['Pull']);
  });

  it('treats a non-array taxonomy field as empty rather than as a crash', () => {
    const exercise = parseMoveKitExercise(rawRow({ primaryMuscles: null, equipment: 'Dumbbell' }));
    expect(exercise?.primaryMuscles).toEqual([]);
    expect(exercise?.equipment).toEqual([]);
  });

  it.each([
    ['an unknown difficulty', { difficulty: 'expert' }],
    ['an unknown access value', { access: 'free' }],
    ['a missing id', { id: '' }],
    ['a missing slug', { slug: undefined }],
    ['a blank name', { name: '   ' }],
  ])('drops the whole row for %s', (_label, overrides) => {
    expect(parseMoveKitExercise(rawRow(overrides))).toBeNull();
  });

  it.each([null, 'row', 42, []])('rejects a non-record input (%p)', (input) => {
    expect(parseMoveKitExercise(input)).toBeNull();
  });

  it('trims strings and removes blank or non-string aliases', () => {
    const exercise = parseMoveKitExercise(rawRow({ aliases: [' Hip Thrust ', '', '   ', 3, 'BB Thrust'] }));
    expect(exercise?.aliases).toEqual(['Hip Thrust', 'BB Thrust']);
  });

  it('keeps only https purchase links', () => {
    expect(parseMoveKitExercise(rawRow({ purchaseUrl: 'http://movekit.com/x' }))?.purchaseUrl).toBeNull();
    expect(parseMoveKitExercise(rawRow({ purchaseUrl: 'javascript:alert(1)' }))?.purchaseUrl).toBeNull();
    expect(parseMoveKitExercise(rawRow({ purchaseUrl: '/exercises/x' }))?.purchaseUrl).toBeNull();
    expect(parseMoveKitExercise(rawRow({ purchaseUrl: 'https://example.com/x' }))?.purchaseUrl).toBeNull();
    expect(parseMoveKitExercise(rawRow({ purchaseUrl: 'https://movekit.com.evil.test/x' }))?.purchaseUrl).toBeNull();
    expect(parseMoveKitExercise(rawRow({ purchaseUrl: 'https://movekit.com/exercises/x' }))?.purchaseUrl).toBe(
      'https://movekit.com/exercises/x',
    );
  });

  it('turns non-finite or non-numeric numbers into null', () => {
    expect(parseMoveKitExercise(rawRow({ durationSeconds: Number.NaN }))?.durationSeconds).toBeNull();
    expect(parseMoveKitExercise(rawRow({ durationSeconds: Number.POSITIVE_INFINITY }))?.durationSeconds).toBeNull();
    expect(parseMoveKitExercise(rawRow({ durationSeconds: '4' }))?.durationSeconds).toBeNull();
    expect(parseMoveKitExercise(rawRow({ implementsNeeded: null }))?.implementsNeeded).toBeNull();
  });

  it('treats a blank description as absent', () => {
    expect(parseMoveKitExercise(rawRow({ description: '  ' }))?.description).toBeNull();
  });
});

describe('parseMoveKitCatalog', () => {
  it('keeps the FIRST row when two rows share a slug', () => {
    const catalog = parseMoveKitCatalog({
      exercises: [rawRow({ id: '1', slug: 'same' }), rawRow({ id: '2', slug: 'same', name: 'Other' })],
    });
    expect(catalog.exercises.map((e) => e.id)).toEqual(['1']);
  });

  it('keeps the FIRST row when two rows share an id', () => {
    const catalog = parseMoveKitCatalog({
      exercises: [rawRow({ id: '9', slug: 'first' }), rawRow({ id: '9', slug: 'second' })],
    });
    expect(catalog.exercises.map((e) => e.slug)).toEqual(['first']);
  });

  it('recomputes the counts from surviving rows and ignores the header counts', () => {
    const catalog = parseMoveKitCatalog({
      count: 999,
      licensedCount: 999,
      exercises: [
        rawRow({ id: '1', slug: 'a', access: 'licensed' }),
        rawRow({ id: '2', slug: 'b', difficulty: 'expert' }),
        rawRow({ id: '3', slug: 'c' }),
      ],
    });
    expect(catalog.count).toBe(2);
    expect(catalog.licensedCount).toBe(1);
  });

  it('treats a missing or non-array exercise list as an empty catalogue', () => {
    expect(parseMoveKitCatalog({ exercises: 'nope' }).exercises).toEqual([]);
    expect(parseMoveKitCatalog(null).count).toBe(0);
  });

  it('falls back to the CC BY 4.0 notice when the licence block is malformed', () => {
    const catalog = parseMoveKitCatalog({ license: { name: 'CC BY 4.0' } });
    expect(catalog.license.attribution).toBe('MoveKit, https://movekit.com');
    expect(catalog.license.url).toBe('https://creativecommons.org/licenses/by/4.0/');
  });

  it('keeps a well-formed licence block and defaults the source to an empty string', () => {
    const license = { name: 'N', url: 'U', attribution: 'A', note: 'Note' };
    const catalog = parseMoveKitCatalog({ license });
    expect(catalog.license).toEqual(license);
    expect(catalog.source).toBe('');
  });
});

describe('hasMoveKitCues', () => {
  function validRow(): MoveKitExercise {
    const exercise = parseMoveKitExercise(rawRow());
    if (exercise === null) throw new Error('the test fixture must be a valid row');
    return exercise;
  }
  const base = validRow();

  it('is false for an exercise with no coaching copy', () => {
    expect(hasMoveKitCues(base)).toBe(false);
  });

  it('is true when there is a description, instructions, or common mistakes', () => {
    expect(hasMoveKitCues({ ...base, description: 'A row.' })).toBe(true);
    expect(hasMoveKitCues({ ...base, instructions: ['Pull.'] })).toBe(true);
    expect(hasMoveKitCues({ ...base, commonMistakes: ['Shrugging.'] })).toBe(true);
  });
});
