/**
 * Tests for the 3D Coach resolver, run against the REAL 711-row catalogue.
 *
 * The catalogue is the specification: the named-case table below is what a reader
 * of the exercise list would expect, and the coverage and totality tests stop a
 * future phrase edit from quietly sending a whole family of exercises to the wrong
 * animation. Synthetic inputs cover the rules the catalogue does not isolate on its
 * own (pattern order, one-handed props, fallbacks, empty input).
 */

import catalog from '../movekit/data/catalog.json';
import { isMoveKitEquipment, isMoveKitMuscle, isMoveKitPattern, type MoveKitCatalog, type MoveKitExercise, type MoveKitMuscle } from '../movekit/types';
import {
  COACH_ANIMATION_IDS,
  COACH_PROPS,
  isCoachAnimationId,
  type CoachAnimationId,
  type CoachProp,
} from './animations';
import {
  COACH_PHRASES,
  normalizeCoachName,
  resolveCoachAnimation,
  resolveCoachProps,
  type CoachAnimationMatch,
} from './resolve';

const EXERCISES: readonly MoveKitExercise[] = (catalog as MoveKitCatalog).exercises;

function resolveRow(row: MoveKitExercise): CoachAnimationMatch {
  return resolveCoachAnimation({
    slug: row.slug,
    name: row.name,
    aliases: row.aliases,
    movementPattern: row.movementPattern,
    primaryMuscles: row.primaryMuscles,
    equipment: row.equipment,
  });
}

function rowBySlug(slug: string): MoveKitExercise {
  const row = EXERCISES.find((exercise) => exercise.slug === slug);
  if (!row) throw new Error(`catalogue has no exercise with slug "${slug}"`);
  return row;
}

function isValidPropList(props: readonly CoachProp[]): boolean {
  if (props.length === 0) return false;
  if (new Set(props).size !== props.length) return false;
  if (props.includes('none') && props.length > 1) return false;
  return props.every((prop) => (COACH_PROPS as readonly string[]).includes(prop));
}

/* ----------------------------------------------------------- totality ----- */

describe('resolveCoachAnimation over the full catalogue', () => {
  const results = EXERCISES.map((row) => ({ row, match: resolveRow(row) }));

  it('has the 711 rows the resolver was written against', () => {
    expect(EXERCISES).toHaveLength(711);
  });

  it('holds only MoveKit vocabulary words, so the cast on the JSON import is honest', () => {
    const outside = EXERCISES.flatMap((row) => [
      ...row.primaryMuscles.filter((m) => !isMoveKitMuscle(m)),
      ...row.movementPattern.filter((p) => !isMoveKitPattern(p)),
      ...row.equipment.filter((e) => !isMoveKitEquipment(e)),
    ]);
    expect(outside).toEqual([]);
  });

  it('resolves every row without throwing, to a valid animation id', () => {
    for (const { row, match } of results) {
      expect({ slug: row.slug, valid: isCoachAnimationId(match.animationId) }).toEqual({
        slug: row.slug,
        valid: true,
      });
    }
  });

  it('gives every row a non-empty, duplicate-free prop list with no "none" beside a real prop', () => {
    for (const { row, match } of results) {
      expect({ slug: row.slug, valid: isValidPropList(match.props) }).toEqual({ slug: row.slug, valid: true });
    }
  });

  it('keeps confidence in [0, 1] and orders slug > pattern > fallback', () => {
    for (const { match } of results) {
      expect(match.confidence).toBeGreaterThanOrEqual(0);
      expect(match.confidence).toBeLessThanOrEqual(1);
    }
    const slugRow = resolveCoachAnimation({ slug: 'push-up', name: 'Push Up' });
    const patternRow = resolveCoachAnimation({ movementPattern: ['Squat'] });
    const fallbackRow = resolveCoachAnimation({});
    expect(slugRow.reason).toBe('slug');
    expect(patternRow.reason).toBe('pattern');
    expect(fallbackRow.reason).toBe('fallback');
    expect(slugRow.confidence).toBeGreaterThan(patternRow.confidence);
    expect(patternRow.confidence).toBeGreaterThan(fallbackRow.confidence);
  });

  it('is deterministic: the same catalogue gives the same answers twice', () => {
    expect(EXERCISES.map((row) => resolveRow(row))).toEqual(results.map((result) => result.match));
  });

  // Measured against the catalogue at the time of writing: 0 of 711 fall through
  // to `fallback` (0.0%), and 9 of 711 resolve to `idle-stance` (1.3%), which are
  // the carries, balance holds and neck work. The 12% ceilings leave room for the
  // catalogue to grow; a regression past them means a rule stopped firing.
  it('falls through to the fallback for fewer than 12% of rows', () => {
    const fallbacks = results.filter(({ match }) => match.reason === 'fallback');
    expect(fallbacks.length / EXERCISES.length).toBeLessThan(0.12);
  });

  it('answers idle-stance for fewer than 12% of rows', () => {
    const idle = results.filter(({ match }) => match.animationId === 'idle-stance');
    expect(idle.length / EXERCISES.length).toBeLessThan(0.12);
  });

  it('uses every reason that the catalogue should exercise', () => {
    const reasons = new Set(results.map(({ match }) => match.reason));
    expect(reasons).toEqual(new Set(['slug', 'alias', 'name', 'pattern', 'muscle']));
  });
});

/* -------------------------------------------------------- named cases ----- */

/** Real catalogue slugs, each with the animation a reader of the name expects. */
const NAMED_CASES: readonly (readonly [slug: string, expected: CoachAnimationId])[] = [
  // Pulls and presses
  ['push-up', 'push-up'], ['pull-ups', 'pull-up'], ['chin-ups', 'pull-up'],
  ['lat-pulldown', 'pull-up'], ['barbell-upright-row', 'pull-up'],
  ['barbell-bench-press', 'bench-press'], ['dumbbell-bench-press', 'bench-press'],
  ['barbell-overhead-press', 'overhead-press'], ['arnold-press', 'overhead-press'],
  ['dumbbell-single-arm-clean-and-press', 'overhead-press'], ['barbell-muscle-snatch', 'overhead-press'],
  ['bodyweight-elevated-push-up', 'push-up'], ['decline-push-up', 'push-up'],
  ['archer-push-up', 'push-up'], ['parralel-bar-dips', 'push-up'],
  // Squats, lunges and their neighbours
  ['barbell-squat', 'bodyweight-squat'], ['bodyweight-squat', 'bodyweight-squat'],
  ['dumbbell-goblet-squat', 'bodyweight-squat'], ['pistol-squat', 'bodyweight-squat'],
  ['wall-sit', 'bodyweight-squat'], ['machine-leg-press', 'bodyweight-squat'],
  ['machine-leg-extension', 'bodyweight-squat'],
  ['dumbbell-goblet-split-squat', 'walking-lunge'], ['split-squat-isometric-hold', 'walking-lunge'],
  ['barbell-bulgarian-split-squat', 'walking-lunge'], ['lunge-walking', 'walking-lunge'],
  ['sled-push', 'walking-lunge'],
  // Burpees, jumps and cardio
  ['squat-thrusts', 'burpee'], ['burpee', 'burpee'], ['devil-press', 'burpee'],
  ['jumping-jack', 'jumping-jack'], ['box-jump', 'jumping-jack'],
  ['running-intervals', 'high-knees'], ['treadmill-run', 'high-knees'],
  ['ski-erg', 'row'], ['freestyle-swim', 'row'], ['sled-pull', 'row'],
  ['mountain-climber', 'mountain-climber'], ['bear-crawl', 'mountain-climber'],
  // Planks and abs
  ['hand-plank', 'plank'], ['hollow-body-hold', 'plank'],
  ['dead-bug', 'crunch'], ['hanging-leg-raise', 'crunch'], ['machine-crunch', 'crunch'],
  ['dumbbell-russian-twist', 'crunch'],
  // Arms and shoulders
  ['dumbbell-curl', 'curl'], ['dumbbell-lateral-raise', 'lateral-raise'],
  ['dumbbell-front-raise', 'lateral-raise'], ['dumbbell-skullcrusher', 'tricep-extension'],
  ['cable-rope-pushdown', 'tricep-extension'], ['machine-tricep-extension', 'tricep-extension'],
  // Calves
  ['standing-calf-raise-machine', 'calf-raise'], ['seated-calf-raise', 'calf-raise'],
  ['dumbbell-tibialis-raise', 'calf-raise'],
  // Hinges: a hamstring curl and a glute bridge are hinges, not curls
  ['lying-leg-curl', 'deadlift'], ['hamstring-curl', 'deadlift'], ['nordic-hamstring-curl', 'deadlift'],
  ['barbell-hip-thrust', 'deadlift'], ['band-glute-bridge', 'deadlift'],
  ['glute-kickback-machine', 'deadlift'], ['kettlebell-swing', 'deadlift'],
  ['deficit-barbell-romanian-deadlift', 'deadlift'], ['power-clean', 'deadlift'],
  ['bodyweight-deadlift', 'deadlift'],
  // Mobility and carries
  ['worlds-greatest-stretch', 'stretch-reach'], ['prone-press-up-spinal-extension', 'stretch-reach'],
  ['barbell-spinal-jefferson-curl', 'stretch-reach'], ['dumbbell-farmer-carry', 'idle-stance'],
];

describe('named catalogue cases', () => {
  it.each(NAMED_CASES)('%s resolves to %s', (slug, expected) => {
    expect(resolveRow(rowBySlug(slug)).animationId).toBe(expected);
  });

  it('is a table of at least 40 real slugs', () => {
    expect(NAMED_CASES.length).toBeGreaterThanOrEqual(40);
  });
});

/* -------------------------------------------------- DBF core movements ----- */

describe('the eight DBF core movements', () => {
  const CORE: readonly (readonly [name: string, expected: CoachAnimationId])[] = [
    ['Push Ups', 'push-up'],
    ['Bodyweight Squat', 'bodyweight-squat'],
    ['Walking Lunge', 'walking-lunge'],
    ['Plank', 'plank'],
    ['Burpees', 'burpee'],
    ['Jumping Jacks', 'jumping-jack'],
    ['High Knees', 'high-knees'],
    ['Mountain Climbers', 'mountain-climber'],
  ];

  it.each(CORE)('%s resolves from its plain name to its own animation', (name, expected) => {
    const match = resolveCoachAnimation({ name });
    expect(match.animationId).toBe(expected);
    expect(match.reason).toBe('name');
  });

  it('resolves messy coach free-text to push-up', () => {
    // The zero-width joiner is what a coach's paste can carry into "incline".
    const match = resolveCoachAnimation({ name: '3 x slow inc\u200Dline push ups' });
    expect(match.animationId).toBe('push-up');
    expect(match.reason).toBe('name');
  });

  it('resolves "Mountain climbing" to a mountain climber through the gerund', () => {
    expect(resolveCoachAnimation({ name: 'Mountain climbing' }).animationId).toBe('mountain-climber');
  });

  it('resolves the bare gerunds coaches write as often as the noun', () => {
    expect(resolveCoachAnimation({ name: 'Jumping' }).animationId).toBe('jumping-jack');
    expect(resolveCoachAnimation({ name: 'Lunging' }).animationId).toBe('walking-lunge');
    expect(resolveCoachAnimation({ name: 'Running' }).animationId).toBe('high-knees');
  });
});

/* ------------------------------------------------------ rule precedence ----- */

describe('phrase precedence: the longest phrase wins', () => {
  it('lets a longer phrase in the slug beat a shorter one in the name', () => {
    expect(resolveCoachAnimation({ slug: 'split-squat', name: 'Squat' }).animationId).toBe('walking-lunge');
  });

  it('reads "split squat" as a lunge and "squat thrust" as a burpee', () => {
    expect(resolveCoachAnimation({ name: 'Split Squat' }).animationId).toBe('walking-lunge');
    expect(resolveCoachAnimation({ name: 'Squat Thrust' }).animationId).toBe('burpee');
  });

  it('keeps "lateral raise" away from the generic raise and the side plank', () => {
    expect(resolveCoachAnimation({ name: 'Lateral Raise' }).animationId).toBe('lateral-raise');
    expect(resolveCoachAnimation({ name: 'Side Plank Lateral Raise' }).animationId).toBe('lateral-raise');
    expect(resolveCoachAnimation({ name: 'Side Plank' }).animationId).toBe('plank');
  });

  it('reads an upright row as a pull, not a hinged row', () => {
    expect(resolveCoachAnimation({ name: 'Upright Row' }).animationId).toBe('pull-up');
    expect(resolveCoachAnimation({ name: 'Bent Over Row' }).animationId).toBe('row');
  });

  it('maps every spec alias to its stated animation', () => {
    const spec: readonly (readonly [string, CoachAnimationId])[] = [
      ['Skullcrusher', 'tricep-extension'],
      ['Overhead Extension', 'tricep-extension'],
      ['Cable Pushdown', 'tricep-extension'],
      ['Kickback', 'tricep-extension'],
      ['Lat Pulldown', 'pull-up'],
      ['Chin Up', 'pull-up'],
      ['Hip Thrust', 'deadlift'],
      ['Glute Bridge', 'deadlift'],
      ['Sit Up', 'crunch'],
      ['V Up', 'crunch'],
      ['Leg Raise', 'crunch'],
      ['Dead Bug', 'crunch'],
      ['Calf Raise', 'calf-raise'],
      ['Heel Raise', 'calf-raise'],
      ['Romanian Deadlift', 'deadlift'],
      ['Overhead Press', 'overhead-press'],
    ];
    for (const [name, expected] of spec) {
      expect({ name, animationId: resolveCoachAnimation({ name }).animationId }).toEqual({
        name,
        animationId: expected,
      });
    }
  });

  it('keeps a leg curl and a glute kickback out of the curl and triceps animations', () => {
    expect(resolveCoachAnimation({ name: 'Leg Curl' }).animationId).toBe('deadlift');
    expect(resolveCoachAnimation({ name: 'Glute Kickback' }).animationId).toBe('deadlift');
  });

  it('does not read "(prone press-up)" in a spinal mobility name as a push-up', () => {
    expect(resolveCoachAnimation({ name: 'Spinal Extension Mobility (prone press-up)' }).animationId).toBe(
      'stretch-reach',
    );
  });

  it('reads "no overhead press" as the clean it negates, not as a press', () => {
    expect(resolveCoachAnimation({ name: 'Power Clean - no overhead press' }).animationId).toBe('deadlift');
  });

  it('lets the slug win an exact tie with the name, and keeps "-es" plurals whole', () => {
    expect(resolveCoachAnimation({ slug: 'plank', name: 'Lunge' })).toMatchObject({ animationId: 'plank', reason: 'slug' });
    expect(resolveCoachAnimation({ name: 'Standing Calf Raises' }).animationId).toBe('calf-raise');
    expect(resolveCoachAnimation({ name: 'Hanging Leg Raises' }).animationId).toBe('crunch');
    expect(normalizeCoachName('Presses')).toBe('press');
  });
});

/* ------------------------------------------------- alias and name sources ----- */

describe('alias and name sources', () => {
  it('falls back to an alias only when the slug and name have no phrase', () => {
    const match = resolveCoachAnimation({ name: 'Mystery Move', aliases: ['Lateral Raise'] });
    expect(match.animationId).toBe('lateral-raise');
    expect(match.reason).toBe('alias');
    expect(match.confidence).toBe(0.85);
  });

  it('prefers the name over an alias that also has a phrase', () => {
    const match = resolveCoachAnimation({ name: 'Plank', aliases: ['Lateral Raise'] });
    expect(match.animationId).toBe('plank');
    expect(match.reason).toBe('name');
  });

  it('credits a slug hit as a slug, not as a name', () => {
    expect(resolveCoachAnimation({ slug: 'push-up', name: 'Push Up' }).reason).toBe('slug');
  });
});

/* ----------------------------------------------------- pattern and muscle ----- */

describe('movement pattern and primary muscle, with no name', () => {
  it.each<[string, Parameters<typeof resolveCoachAnimation>[0], CoachAnimationId, string]>([
    ['Squat', { movementPattern: ['Squat'] }, 'bodyweight-squat', 'pattern'],
    ['Lunge', { movementPattern: ['Lunge'] }, 'walking-lunge', 'pattern'],
    ['Hinge', { movementPattern: ['Hinge'] }, 'deadlift', 'pattern'],
    ['Core', { movementPattern: ['Core'] }, 'crunch', 'pattern'],
    ['Rotation', { movementPattern: ['Rotation'] }, 'crunch', 'pattern'],
    ['Mobility', { movementPattern: ['Mobility'] }, 'stretch-reach', 'pattern'],
    ['Stretch', { movementPattern: ['Stretch'] }, 'stretch-reach', 'pattern'],
    ['Carry', { movementPattern: ['Carry'] }, 'idle-stance', 'pattern'],
    ['Hip Abduction', { movementPattern: ['Hip Abduction'] }, 'bodyweight-squat', 'pattern'],
    ['Cardio, legs', { movementPattern: ['Cardio'], primaryMuscles: ['Quadriceps'] }, 'jumping-jack', 'pattern'],
    ['Plyometric, full body', { movementPattern: ['Plyometric'], primaryMuscles: ['Core'] }, 'burpee', 'pattern'],
    [
      'Push, chest, barbell and bench',
      { movementPattern: ['Push'], primaryMuscles: ['Chest'], equipment: ['Barbell', 'Bench'] },
      'bench-press',
      'pattern',
    ],
    [
      'Push, chest, bodyweight',
      { movementPattern: ['Push'], primaryMuscles: ['Chest'], equipment: ['Bodyweight'] },
      'push-up',
      'pattern',
    ],
    [
      'Push, shoulders, dumbbell',
      { movementPattern: ['Push'], primaryMuscles: ['Shoulders'], equipment: ['Dumbbell'] },
      'overhead-press',
      'pattern',
    ],
    [
      'Pull with a pull-up bar',
      { movementPattern: ['Pull'], primaryMuscles: ['Back'], equipment: ['Pull-up Bar'] },
      'pull-up',
      'pattern',
    ],
    [
      'Pull without a bar',
      { movementPattern: ['Pull'], primaryMuscles: ['Back'], equipment: ['Dumbbell'] },
      'row',
      'pattern',
    ],
    [
      'Pull that works the biceps is a curl',
      { movementPattern: ['Pull'], primaryMuscles: ['Biceps'], equipment: ['Suspension Straps'] },
      'curl',
      'pattern',
    ],
    ['Isolation, biceps', { movementPattern: ['Isolation'], primaryMuscles: ['Biceps'] }, 'curl', 'muscle'],
    ['Isolation, shoulders', { movementPattern: ['Isolation'], primaryMuscles: ['Shoulders'] }, 'lateral-raise', 'muscle'],
    ['Isolation, adductors', { movementPattern: ['Isolation'], primaryMuscles: ['Adductors'] }, 'walking-lunge', 'muscle'],
    ['Isolation, calves', { movementPattern: ['Isolation'], primaryMuscles: ['Calves'] }, 'calf-raise', 'muscle'],
    ['Neck only', { primaryMuscles: ['Neck'] }, 'idle-stance', 'muscle'],
  ])('%s', (_label, input, expected, reason) => {
    const match = resolveCoachAnimation(input);
    expect({ animationId: match.animationId, reason: match.reason }).toEqual({ animationId: expected, reason });
  });

  it.each<[MoveKitMuscle, CoachAnimationId]>([
    ['Triceps', 'tricep-extension'], ['Back', 'row'], ['Trapezius', 'row'], ['Quadriceps', 'bodyweight-squat'],
    ['Hamstrings', 'deadlift'], ['Glutes', 'deadlift'], ['Lower Back', 'deadlift'], ['Forearms', 'curl'],
    ['Tibialis', 'calf-raise'], ['Core', 'crunch'], ['Chest', 'bench-press'], ['Shoulders', 'lateral-raise'],
  ])('an isolation exercise on %s resolves to %s', (muscle, expected) => {
    expect(resolveCoachAnimation({ movementPattern: ['Isolation'], primaryMuscles: [muscle] }).animationId).toBe(expected);
  });
});

/* ----------------------------------------------------------------- props ----- */

describe('props come from the equipment', () => {
  it('gives a one-handed dumbbell movement one dumbbell, and a two-handed one a pair', () => {
    expect(resolveCoachAnimation({ name: 'Single Arm Dumbbell Row', equipment: ['Dumbbell'] }).props).toEqual([
      'dumbbell',
    ]);
    expect(resolveCoachAnimation({ name: 'Dumbbell Curl', equipment: ['Dumbbell'] }).props).toEqual(['dumbbells']);
  });

  it('builds a bench and a bar for a barbell bench, and drops the bar for a machine', () => {
    expect(resolveCoachAnimation({ name: 'Barbell Bench Press', equipment: ['Barbell', 'Bench'] }).props).toEqual([
      'barbell',
      'bench',
    ]);
    const machine = resolveCoachAnimation({
      name: 'Machine Chest Press',
      movementPattern: ['Push'],
      primaryMuscles: ['Chest'],
      equipment: ['Machine'],
    });
    expect(machine.animationId).toBe('bench-press');
    expect(machine.props).toEqual(['cable-stack']);
  });

  it('shows the mat for floor work and drops it when a rig holds the athlete', () => {
    expect(resolveCoachProps('push-up', ['Bodyweight'], false)).toEqual(['mat']);
    expect(resolveCoachProps('crunch', ['Machine'], false)).toEqual(['cable-stack']);
  });

  it('shows no bar for a bodyweight deadlift, and nothing at all for a band', () => {
    expect(resolveCoachAnimation({ name: 'Bodyweight Deadlift', equipment: ['Bodyweight'] }).props).toEqual(['none']);
    expect(resolveCoachAnimation({ name: 'Band Glute Bridge', equipment: ['Band'] }).props).toEqual(['none']);
  });

  it('uses a pull-up bar for hanging work and a box for a box jump', () => {
    expect(resolveCoachAnimation({ name: 'Pull Ups', equipment: ['Bodyweight', 'Pull-up Bar'] }).props).toEqual([
      'pull-up-bar',
    ]);
    expect(resolveCoachAnimation({ name: 'Box Jump', equipment: ['Bodyweight', 'Box'] }).props).toEqual(['box']);
  });

  it('keeps the animation default props when the equipment is unknown', () => {
    expect(resolveCoachAnimation({ name: 'Bench Press' }).props).toEqual(['barbell', 'bench']);
    expect(resolveCoachAnimation({ name: 'Plank' }).props).toEqual(['mat']);
    expect(resolveCoachAnimation({ name: 'Plank', equipment: [] }).props).toEqual(['mat']);
  });

  it('never emits a duplicate prop, nor "none" beside a real prop', () => {
    const match = resolveCoachAnimation({
      name: 'Dumbbell Side Plank',
      equipment: ['Dumbbell', 'Dumbbell', 'Bodyweight', 'Band'],
    });
    expect(match.props).toEqual(['mat', 'dumbbells']);
    expect(isValidPropList(match.props)).toBe(true);
  });

  it('lists props in the catalogue order, so the output is stable', () => {
    expect(resolveCoachProps('bench-press', ['Bench', 'Barbell'], false)).toEqual(['barbell', 'bench']);
  });
});

/* ------------------------------------------------------- empty and bad input ----- */

describe('empty, whitespace and undefined input', () => {
  const FALLBACK = { animationId: 'idle-stance', reason: 'fallback', props: ['none'] };

  it.each<[string, Parameters<typeof resolveCoachAnimation>[0]]>([
    ['no argument', undefined as unknown as Parameters<typeof resolveCoachAnimation>[0]],
    ['an empty object', {}],
    ['null slug and name', { slug: null, name: null }],
    ['an empty name', { name: '' }],
    ['a whitespace name', { name: '   \t\n ' }],
    ['a punctuation-only name', { name: '!!! --- ???' }],
    ['empty lists', { aliases: [], movementPattern: [], primaryMuscles: [], equipment: [] }],
  ])('%s falls back to the ready stance', (_label, input) => {
    const match = resolveCoachAnimation(input);
    expect({ animationId: match.animationId, reason: match.reason, props: [...match.props] }).toEqual(FALLBACK);
  });

  it('ignores blank aliases rather than matching on them', () => {
    expect(resolveCoachAnimation({ aliases: ['', '   '] }).reason).toBe('fallback');
  });
});

/* --------------------------------------------------------- normaliser and table ----- */

describe('normalizeCoachName', () => {
  it('strips accents, punctuation and invisible characters, and singularises', () => {
    expect(normalizeCoachName('Búrpees!')).toBe('burpee');
    expect(normalizeCoachName('Push-Ups')).toBe('push up');
    expect(normalizeCoachName('Pull Ups')).toBe('pull up');
    expect(normalizeCoachName('inc\u200Dline')).toBe('incline');
    expect(normalizeCoachName('V-Up')).toBe('v up');
  });

  it('returns an empty string for text with no letters or digits', () => {
    expect(normalizeCoachName('  ... ')).toBe('');
  });
});

describe('phrase table', () => {
  it('has no two keys that normalise to the same phrase', () => {
    const normalised = Object.keys(COACH_PHRASES).map((key) => normalizeCoachName(key));
    expect(new Set(normalised).size).toBe(normalised.length);
  });

  it('has no empty keys and only real animation ids', () => {
    for (const [key, id] of Object.entries(COACH_PHRASES)) {
      expect(normalizeCoachName(key).length).toBeGreaterThan(0);
      expect(COACH_ANIMATION_IDS).toContain(id);
    }
  });
});
