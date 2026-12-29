import { moveKitExercises } from './catalog';
import {
  countMoveKitEquipment,
  countMoveKitMuscles,
  normalizeMoveKitText,
  searchMoveKit,
} from './search';
import { MOVEKIT_EQUIPMENT, MOVEKIT_MUSCLES, type MoveKitExercise } from './types';

/** A hand-built exercise. Only the fields a test cares about need overriding. */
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

const pushUp = ex({
  slug: 'push-up',
  name: 'Push-Up',
  primaryMuscles: ['Chest'],
  equipment: ['Bodyweight'],
  movementPattern: ['Push'],
});
const inclinePushUp = ex({
  slug: 'incline-push-up',
  name: 'Incline Push-Up',
  primaryMuscles: ['Chest'],
  equipment: ['Bodyweight', 'Bench'],
  movementPattern: ['Push'],
});
const pullUp = ex({
  slug: 'pull-up',
  name: 'Pull-Up',
  aliases: ['Pullup'],
  primaryMuscles: ['Back'],
  equipment: ['Pull-up Bar'],
  movementPattern: ['Pull'],
  difficulty: 'intermediate',
});
const dbBenchPress = ex({
  slug: 'dumbbell-bench-press',
  name: 'Dumbbell Bench Press',
  aliases: ['DB Bench Press'],
  primaryMuscles: ['Chest'],
  secondaryMuscles: ['Triceps'],
  equipment: ['Dumbbell', 'Bench'],
  movementPattern: ['Push'],
  difficulty: 'intermediate',
});
const barbellBenchPress = ex({
  slug: 'barbell-bench-press',
  name: 'Barbell Bench Press',
  aliases: ['Bench Press'],
  primaryMuscles: ['Chest'],
  equipment: ['Barbell', 'Bench'],
  movementPattern: ['Push'],
  difficulty: 'intermediate',
});
const dbRow = ex({
  slug: 'dumbbell-row',
  name: 'Dumbbell Row',
  primaryMuscles: ['Back'],
  secondaryMuscles: ['Biceps'],
  equipment: ['Dumbbell', 'Bench'],
  movementPattern: ['Pull'],
});
const dbCurl = ex({
  slug: 'dumbbell-curl',
  name: 'Dumbbell Curl',
  primaryMuscles: ['Biceps'],
  equipment: ['Dumbbell'],
  movementPattern: ['Isolation'],
});
const dbShoulderPress = ex({
  slug: 'dumbbell-shoulder-press',
  name: 'Dumbbell Shoulder Press',
  primaryMuscles: ['Shoulders'],
  equipment: ['Dumbbell'],
  movementPattern: ['Push'],
  difficulty: 'intermediate',
});

const FIXTURES = [pushUp, inclinePushUp, pullUp, dbBenchPress, barbellBenchPress, dbRow, dbCurl, dbShoulderPress];

const slugsOf = (exercises: readonly MoveKitExercise[]): string[] => exercises.map((e) => e.slug);

describe('normalizeMoveKitText', () => {
  it.each([
    ['Push-Ups!', 'push up'],
    ['PUSH UP', 'push up'],
    ['Crème Brûlée Press', 'creme brulee press'],
    ['Dumbbells', 'dumbbell'],
    ['Lunges', 'lunge'],
    ['Raises', 'raise'],
    ['Dresses', 'dress'],
    ['Press', 'press'],
    ['   ', ''],
  ])('normalises %p to %p', (input, expected) => {
    expect(normalizeMoveKitText(input)).toBe(expected);
  });
});

describe('ranking', () => {
  const RANKED = [
    ex({ slug: 'a-exact', name: 'Press' }),
    ex({ slug: 'b-starts', name: 'Press Down' }),
    ex({ slug: 'c-contains', name: 'Overhead Press' }),
    ex({ slug: 'd-alias', name: 'Landmine Row', aliases: ['Press Row'] }),
    ex({ slug: 'e-unrelated', name: 'Plank' }),
  ];

  it('orders exact name, then starts-with, then contains, then alias-only', () => {
    expect(slugsOf(searchMoveKit('press', {}, RANKED))).toEqual(['a-exact', 'b-starts', 'c-contains', 'd-alias']);
  });

  it('treats an exact match as exact regardless of case, accents and punctuation', () => {
    const exercises = [ex({ slug: 'z-other', name: 'Overhead Press' }), ex({ slug: 'y-exact', name: 'Côté Press' })];
    expect(slugsOf(searchMoveKit('cote press!', {}, exercises))).toEqual(['y-exact']);
  });

  it('ranks a name containing the phrase above one with the words scattered through it', () => {
    const exercises = [
      ex({ slug: 'a-scattered', name: 'Dumbbell Bench Press' }),
      ex({ slug: 'z-contiguous', name: 'Heavy Dumbbell Press Hold' }),
    ];
    // Both names hold every query word. Only the second holds "dumbbell press"
    // as an unbroken run, and the name tie-break alone would put the first
    // one ahead of it.
    expect(slugsOf(searchMoveKit('dumbbell press', {}, exercises))).toEqual(['z-contiguous', 'a-scattered']);
  });

  it('breaks ties by name, then slug, so the order never depends on input order', () => {
    const twins = [
      ex({ slug: 'b-plank', name: 'Plank' }),
      ex({ slug: 'a-plank', name: 'Plank' }),
      ex({ slug: 'c-plank', name: 'Front Plank' }),
    ];
    const forward = slugsOf(searchMoveKit('plank', {}, twins));
    const backward = slugsOf(searchMoveKit('plank', {}, [...twins].reverse()));
    expect(forward).toEqual(['a-plank', 'b-plank', 'c-plank']);
    expect(backward).toEqual(forward);
  });

  it('keeps the same order on every call for the real catalogue', () => {
    const first = slugsOf(searchMoveKit('press'));
    const second = slugsOf(searchMoveKit('press'));
    expect(second).toEqual(first);
    expect(first.length).toBeGreaterThan(0);
  });
});

describe('text matching', () => {
  it('finds dumbbell presses for "db press", expanding the shorthand', () => {
    const results = slugsOf(searchMoveKit('db press', {}, FIXTURES));
    expect(results).toEqual(expect.arrayContaining(['dumbbell-bench-press', 'dumbbell-shoulder-press']));
    expect(results).not.toContain('barbell-bench-press');
  });

  it('is order-insensitive across words', () => {
    expect(slugsOf(searchMoveKit('press db', {}, FIXTURES)).sort()).toEqual(
      slugsOf(searchMoveKit('db press', {}, FIXTURES)).sort(),
    );
  });

  it('requires every query word to match somewhere (AND across words)', () => {
    expect(searchMoveKit('push pull', {}, FIXTURES)).toEqual([]);
    expect(slugsOf(searchMoveKit('pull bench', {}, FIXTURES))).toEqual([]);
  });

  it('matches a substring inside a word', () => {
    expect(slugsOf(searchMoveKit('dumb', {}, FIXTURES)).sort()).toEqual(
      ['dumbbell-bench-press', 'dumbbell-curl', 'dumbbell-row', 'dumbbell-shoulder-press'].sort(),
    );
  });

  it('matches plurals against singular names', () => {
    expect(slugsOf(searchMoveKit('push ups', {}, FIXTURES))).toEqual(['push-up', 'incline-push-up']);
  });

  it('ignores case, accents and punctuation in the query', () => {
    expect(slugsOf(searchMoveKit('PUSH-UP!!', {}, FIXTURES))[0]).toBe('push-up');
  });

  it('finds an exercise through its alias when no name word matches', () => {
    const exercises = [ex({ slug: 'landmine-row', name: 'Landmine Row', aliases: ['Press Row'] })];
    expect(slugsOf(searchMoveKit('press row', {}, exercises))).toEqual(['landmine-row']);
  });

  it('does not match "push up" to "pull up"', () => {
    expect(slugsOf(searchMoveKit('push up', {}, [pullUp]))).toEqual([]);
  });

  it('returns nothing for a query that has no letters or digits', () => {
    expect(searchMoveKit('!!!', {}, FIXTURES)).toEqual([]);
    expect(searchMoveKit('٣٣', {}, FIXTURES)).toEqual([]);
  });

  it('does not crash on prototype-like words', () => {
    expect(searchMoveKit('constructor', {}, FIXTURES)).toEqual([]);
    expect(searchMoveKit('__proto__ toString', {}, FIXTURES)).toEqual([]);
  });
});

describe('empty query', () => {
  it('returns the whole list in name order when there are no filters', () => {
    const names = searchMoveKit('', {}, FIXTURES).map((e) => e.name);
    expect(names).toEqual([...names].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)));
    expect(names).toHaveLength(FIXTURES.length);
  });

  it('treats a whitespace-only query the same as an empty one', () => {
    expect(searchMoveKit('   ', {}, FIXTURES)).toEqual(searchMoveKit('', {}, FIXTURES));
  });

  it('returns all 711 exercises for the real catalogue', () => {
    expect(searchMoveKit('')).toHaveLength(711);
  });
});

describe('filters', () => {
  it('ORs values within a category: "Chest or Back" widens the list', () => {
    const results = slugsOf(searchMoveKit('', { muscles: ['Chest', 'Back'] }, FIXTURES));
    expect(results).toEqual(
      expect.arrayContaining(['push-up', 'incline-push-up', 'pull-up', 'dumbbell-row', 'dumbbell-bench-press']),
    );
    expect(results).not.toContain('dumbbell-curl');
  });

  it('ANDs across categories: a muscle AND an equipment item', () => {
    expect(slugsOf(searchMoveKit('', { muscles: ['Chest'], equipment: ['Dumbbell'] }, FIXTURES))).toEqual([
      'dumbbell-bench-press',
    ]);
  });

  it('matches muscles on PRIMARY muscles only', () => {
    // dumbbell-row has Biceps as a secondary muscle. It must not appear under Biceps.
    expect(slugsOf(searchMoveKit('', { muscles: ['Biceps'] }, FIXTURES))).toEqual(['dumbbell-curl']);
  });

  it('ORs equipment values within the equipment category', () => {
    const results = slugsOf(searchMoveKit('', { equipment: ['Barbell', 'Pull-up Bar'] }, FIXTURES));
    expect(results.sort()).toEqual(['barbell-bench-press', 'pull-up']);
  });

  it('filters by movement pattern and difficulty, both OR within', () => {
    expect(slugsOf(searchMoveKit('', { patterns: ['Pull', 'Isolation'] }, FIXTURES)).sort()).toEqual(
      ['dumbbell-curl', 'dumbbell-row', 'pull-up'].sort(),
    );
    expect(slugsOf(searchMoveKit('', { difficulty: ['intermediate'] }, FIXTURES)).sort()).toEqual(
      ['barbell-bench-press', 'dumbbell-bench-press', 'dumbbell-shoulder-press', 'pull-up'].sort(),
    );
  });

  it('treats an empty selection as no filter, not as nothing', () => {
    expect(searchMoveKit('', { muscles: [], equipment: [] }, FIXTURES)).toEqual(searchMoveKit('', {}, FIXTURES));
  });

  it('combines a text query with filters', () => {
    expect(slugsOf(searchMoveKit('press', { muscles: ['Chest'] }, FIXTURES))).toEqual([
      'barbell-bench-press',
      'dumbbell-bench-press',
    ]);
  });

  it('returns nothing when the filters and the query exclude everything', () => {
    expect(searchMoveKit('curl', { muscles: ['Chest'] }, FIXTURES)).toEqual([]);
  });

  it('runs against the real catalogue: "hip thrust" finds the licensed barbell clip', () => {
    const results = slugsOf(searchMoveKit('hip thrust'));
    expect(results).toContain('barbell-hip-thrust');
  });
});

describe('facet counts', () => {
  it('returns a count for every muscle, including zeros', () => {
    const counts = countMoveKitMuscles([pushUp, inclinePushUp, dbRow]);
    expect(Object.keys(counts)).toHaveLength(MOVEKIT_MUSCLES.length);
    expect(counts.Chest).toBe(2);
    expect(counts.Back).toBe(1);
    expect(counts.Quadriceps).toBe(0);
  });

  it('counts a muscle only where it is primary, matching what the chip filters on', () => {
    // dumbbell-row lists Biceps only as a secondary muscle.
    expect(countMoveKitMuscles([dbRow]).Biceps).toBe(0);
  });

  it('returns a count for every equipment item, including zeros', () => {
    const counts = countMoveKitEquipment([dbBenchPress, barbellBenchPress, dbRow]);
    expect(Object.keys(counts)).toHaveLength(MOVEKIT_EQUIPMENT.length);
    expect(counts.Bench).toBe(3);
    expect(counts.Dumbbell).toBe(2);
    expect(counts.Wall).toBe(0);
  });

  it('agrees with the filter for every muscle on the real catalogue', () => {
    const all = moveKitExercises();
    const counts = countMoveKitMuscles(all);
    for (const muscle of MOVEKIT_MUSCLES) {
      expect(counts[muscle]).toBe(searchMoveKit('', { muscles: [muscle] }).length);
    }
  });
});
