import { MOVEKIT_MUSCLES, type MoveKitMuscle } from '../movekit/types';
import { themes } from '../../theme/tokens';
import {
  MUSCLE_MAP_HEIGHT,
  MUSCLE_MAP_WIDTH,
  MUSCLE_PRIMARY_COLOR,
  MUSCLE_REGIONS,
  MUSCLE_SECONDARY_COLOR,
  mirrorPath,
  muscleHighlights,
  muscleMapLabel,
  pathsFor,
  SILHOUETTE_BACK,
  SILHOUETTE_FRONT,
  summarizeMuscles,
  type MuscleRegion,
  type MuscleView,
} from './muscles';

/* ------------------------------------------------------------- helpers ---- */

const ARGUMENTS = { M: 2, L: 2, C: 6, Q: 4, A: 7, Z: 0 } as const;

type Segment = { command: string; numbers: number[] };

function parse(d: string): Segment[] {
  return (d.match(/[A-Za-z][^A-Za-z]*/g) ?? []).map((segment) => ({
    command: segment[0],
    numbers: (segment.slice(1).match(/-?\d*\.?\d+/g) ?? []).map(Number),
  }));
}

/** Every point a path visits, control points included, so a curve's reach is measured too. */
function pointsOf(d: string): [number, number][] {
  const points: [number, number][] = [];
  for (const { command, numbers } of parse(d)) {
    if (command === 'A') {
      points.push([numbers[5], numbers[6]]);
    } else {
      for (let i = 0; i + 1 < numbers.length; i += 2) points.push([numbers[i], numbers[i + 1]]);
    }
  }
  return points;
}

function boundsOf(paths: readonly string[]) {
  const points = paths.flatMap(pointsOf);
  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);
  return {
    minX: Math.min(...xs),
    maxX: Math.max(...xs),
    minY: Math.min(...ys),
    maxY: Math.max(...ys),
  };
}

function centerYOf(paths: readonly string[]): number {
  const ys = paths.flatMap(pointsOf).map(([, y]) => y);
  return ys.reduce((sum, y) => sum + y, 0) / ys.length;
}

/** A path's shape as numbers, so two strings that differ only in spacing compare equal. */
function normalize(d: string): string {
  return JSON.stringify(
    parse(d).map(({ command, numbers }) => [command, ...numbers.map((n) => Math.round(n * 100) / 100)]),
  );
}

/** Splits a multi-subpath `d` into its subpaths, each starting at its own `M`. */
function subpathsOf(d: string): string[] {
  return d.split(/(?=M)/).map((part) => part.trim()).filter((part) => part.length > 0);
}

const ALL_REGIONS = MOVEKIT_MUSCLES.map((muscle) => MUSCLE_REGIONS[muscle]);
const SIDES: readonly MuscleView[] = ['front', 'back'];

function everyPathOn(side: MuscleView): { muscle: MoveKitMuscle; d: string }[] {
  return MOVEKIT_MUSCLES.flatMap((muscle) => pathsFor(muscle, side).map((d) => ({ muscle, d })));
}

/* ------------------------------------------------------------ registry ---- */

describe('MUSCLE_REGIONS', () => {
  it('covers all 16 MoveKit muscles, each under its own name', () => {
    expect(MOVEKIT_MUSCLES).toHaveLength(16);
    expect(Object.keys(MUSCLE_REGIONS).sort()).toEqual([...MOVEKIT_MUSCLES].sort());
    for (const muscle of MOVEKIT_MUSCLES) {
      expect(MUSCLE_REGIONS[muscle].muscle).toBe(muscle);
    }
  });

  it('gives every muscle a non-empty label', () => {
    for (const region of ALL_REGIONS) {
      expect(region.label.trim().length).toBeGreaterThan(0);
    }
  });

  it('draws every muscle on at least one silhouette', () => {
    for (const region of ALL_REGIONS) {
      expect(region.frontPaths.length + region.backPaths.length).toBeGreaterThan(0);
    }
  });

  it('gives each muscle the silhouette or silhouettes it is drawn on', () => {
    // Pinned as data, not re-derived from the path sets: re-deriving would copy the
    // rule `region()` uses, so the test could never catch a wrong placement. The
    // `Record` type makes a missing or extra muscle a compile error here as well.
    const expected: Record<MoveKitMuscle, MuscleRegion['view']> = {
      Adductors: 'front',
      Back: 'back',
      Biceps: 'front',
      Calves: 'both',
      Chest: 'front',
      Core: 'both',
      Forearms: 'both',
      Glutes: 'back',
      Hamstrings: 'back',
      'Lower Back': 'back',
      Neck: 'front',
      Quadriceps: 'front',
      Shoulders: 'both',
      Tibialis: 'front',
      Trapezius: 'back',
      Triceps: 'back',
    };
    for (const muscle of MOVEKIT_MUSCLES) {
      expect(MUSCLE_REGIONS[muscle].view).toBe(expected[muscle]);
    }
  });

  it('lists the muscles that appear on both silhouettes', () => {
    const both = ALL_REGIONS.filter((region) => region.view === 'both').map((r) => r.muscle);
    expect(both.sort()).toEqual(['Calves', 'Core', 'Forearms', 'Shoulders']);
  });

  it('keeps Glutes, Hamstrings, Trapezius and Lower Back off the front', () => {
    for (const muscle of ['Glutes', 'Hamstrings', 'Trapezius', 'Lower Back'] as const) {
      expect(pathsFor(muscle, 'front')).toEqual([]);
      expect(pathsFor(muscle, 'back').length).toBeGreaterThan(0);
    }
  });

  it('keeps Chest, Quadriceps and Biceps off the back', () => {
    for (const muscle of ['Chest', 'Quadriceps', 'Biceps'] as const) {
      expect(pathsFor(muscle, 'back')).toEqual([]);
      expect(pathsFor(muscle, 'front').length).toBeGreaterThan(0);
    }
  });
});

/* ---------------------------------------------------------- path data ---- */

describe('path data', () => {
  const allPaths = [
    ...ALL_REGIONS.flatMap((region) => [...region.frontPaths, ...region.backPaths]),
    SILHOUETTE_FRONT,
    SILHOUETTE_BACK,
  ];

  it('has no empty path strings', () => {
    for (const d of allPaths) expect(d.trim().length).toBeGreaterThan(0);
  });

  it('starts every path with an absolute move command', () => {
    for (const d of allPaths) expect(d.trim()).toMatch(/^M/);
  });

  it('never contains NaN, undefined or Infinity', () => {
    for (const d of allPaths) expect(d).not.toMatch(/NaN|undefined|Infinity/);
  });

  it('uses only known commands with the right number of arguments', () => {
    for (const d of allPaths) {
      for (const { command, numbers } of parse(d)) {
        expect(Object.keys(ARGUMENTS)).toContain(command);
        const size = ARGUMENTS[command as keyof typeof ARGUMENTS];
        expect(numbers.length % Math.max(size, 1)).toBe(0);
        if (size === 0) expect(numbers).toEqual([]);
        for (const n of numbers) expect(Number.isFinite(n)).toBe(true);
      }
    }
  });

  it('keeps every point inside the 100 x 220 grid', () => {
    for (const d of allPaths) {
      for (const [x, y] of pointsOf(d)) {
        expect(x).toBeGreaterThanOrEqual(0);
        expect(x).toBeLessThanOrEqual(MUSCLE_MAP_WIDTH);
        expect(y).toBeGreaterThanOrEqual(0);
        expect(y).toBeLessThanOrEqual(MUSCLE_MAP_HEIGHT);
      }
    }
  });

  it('closes every muscle region', () => {
    for (const region of ALL_REGIONS) {
      for (const d of [...region.frontPaths, ...region.backPaths]) {
        expect(d.trim()).toMatch(/Z$/);
      }
    }
  });

  it('draws each silhouette as two mirrored halves meeting on the midline', () => {
    for (const d of [SILHOUETTE_FRONT, SILHOUETTE_BACK]) {
      const halves = subpathsOf(d);
      expect(halves).toHaveLength(2);
      expect(normalize(mirrorPath(halves[0]))).toBe(normalize(halves[1]));
    }
  });

  it('draws the front and back silhouettes differently', () => {
    expect(SILHOUETTE_FRONT).not.toBe(SILHOUETTE_BACK);
  });
});

describe('left and right symmetry', () => {
  it.each(SIDES)('mirrors every %s region onto itself', (side) => {
    for (const muscle of MOVEKIT_MUSCLES) {
      const paths = pathsFor(muscle, side);
      if (paths.length === 0) continue;
      const keys = new Set(paths.flatMap(subpathsOf).map(normalize));
      for (const subpath of paths.flatMap(subpathsOf)) {
        expect(keys.has(normalize(mirrorPath(subpath)))).toBe(true);
      }
    }
  });

  it('mirrors twice back to the original shape', () => {
    for (const { d } of everyPathOn('front')) {
      expect(normalize(mirrorPath(mirrorPath(d)))).toBe(normalize(d));
    }
  });

  it('flips an arc sweep flag with the mirror', () => {
    expect(mirrorPath('M10 20 A5 5 0 0 0 30 40 Z')).toBe('M90 20 A5 5 0 0 1 70 40 Z');
  });

  it('refuses relative commands rather than mirroring them wrongly', () => {
    expect(() => mirrorPath('m1 2 l3 4')).toThrow(/unsupported path command/);
  });
});

/* --------------------------------------------------- anatomical placement -- */

describe('anatomical placement', () => {
  it('puts the chest between the collarbone and the lower ribs on the front', () => {
    const { minY, maxY } = boundsOf(pathsFor('Chest', 'front'));
    expect(minY).toBeGreaterThanOrEqual(35);
    expect(maxY).toBeLessThanOrEqual(65);
  });

  it('puts the front deltoids and the rear deltoids over the shoulder joint', () => {
    for (const side of SIDES) {
      const { minY, maxY } = boundsOf(pathsFor('Shoulders', side));
      expect(minY).toBeGreaterThanOrEqual(36);
      expect(maxY).toBeLessThanOrEqual(58);
    }
  });

  it('puts the biceps above the forearms and the triceps on the upper arm behind', () => {
    expect(centerYOf(pathsFor('Biceps', 'front'))).toBeLessThan(
      centerYOf(pathsFor('Forearms', 'front')),
    );
    const triceps = boundsOf(pathsFor('Triceps', 'back'));
    expect(triceps.minY).toBeGreaterThanOrEqual(50);
    expect(triceps.maxY).toBeLessThanOrEqual(88);
  });

  it('puts the abdominals between the ribs and the pelvis', () => {
    const { minY, maxY } = boundsOf(pathsFor('Core', 'front'));
    expect(minY).toBeGreaterThanOrEqual(60);
    expect(maxY).toBeLessThanOrEqual(108);
  });

  it('puts the quadriceps on the thigh and the adductors on the inner thigh', () => {
    const quads = boundsOf(pathsFor('Quadriceps', 'front'));
    expect(quads.minY).toBeGreaterThanOrEqual(110);
    expect(quads.maxY).toBeLessThanOrEqual(160);
    const adductors = boundsOf(pathsFor('Adductors', 'front'));
    expect(adductors.minY).toBeGreaterThanOrEqual(115);
    expect(adductors.maxY).toBeLessThanOrEqual(155);
  });

  it('puts the tibialis on the shin, below the knee', () => {
    const { minY, maxY } = boundsOf(pathsFor('Tibialis', 'front'));
    expect(minY).toBeGreaterThanOrEqual(160);
    expect(maxY).toBeLessThanOrEqual(205);
  });

  it('puts the neck above the collarbone line on the front', () => {
    const { maxY } = boundsOf(pathsFor('Neck', 'front'));
    expect(maxY).toBeLessThanOrEqual(42);
  });

  it('puts the trapezius above the lats and the glutes above the hamstrings', () => {
    expect(centerYOf(pathsFor('Trapezius', 'back'))).toBeLessThan(centerYOf(pathsFor('Back', 'back')));
    expect(centerYOf(pathsFor('Glutes', 'back'))).toBeLessThan(
      centerYOf(pathsFor('Hamstrings', 'back')),
    );
  });

  it('puts the hamstrings above the calves and the calves at the bottom of the leg', () => {
    expect(centerYOf(pathsFor('Hamstrings', 'back'))).toBeLessThan(
      centerYOf(pathsFor('Calves', 'back')),
    );
    const calves = boundsOf(pathsFor('Calves', 'back'));
    expect(calves.minY).toBeGreaterThanOrEqual(160);
    expect(calves.maxY).toBeLessThanOrEqual(200);
  });

  it('puts the lower back between the waist and the buttock', () => {
    const { minY, maxY } = boundsOf(pathsFor('Lower Back', 'back'));
    expect(minY).toBeGreaterThanOrEqual(88);
    expect(maxY).toBeLessThanOrEqual(110);
  });

  it('draws the left and right halves of every region on opposite sides of the midline', () => {
    for (const { muscle, d } of [...everyPathOn('front'), ...everyPathOn('back')]) {
      if (muscle === 'Trapezius') continue; // spans the midline by design
      const { minX, maxX } = boundsOf([d]);
      // Inclusive: a half that touches the midline at a single point (the neck band) is still one-sided.
      const onOneSide = maxX <= 50 || minX >= 50;
      expect(onOneSide).toBe(true);
    }
  });
});

/* ------------------------------------------------------------ highlights -- */

describe('muscleHighlights', () => {
  it('paints each muscle on the silhouette it lives on, at its own emphasis', () => {
    const highlights = muscleHighlights({ primary: ['Chest'], secondary: ['Triceps'] });
    expect(highlights.front).toEqual([
      { muscle: 'Chest', emphasis: 'primary', paths: pathsFor('Chest', 'front') },
    ]);
    expect(highlights.back).toEqual([
      { muscle: 'Triceps', emphasis: 'secondary', paths: pathsFor('Triceps', 'back') },
    ]);
  });

  it('paints a muscle listed as both primary and secondary once, as primary', () => {
    const highlights = muscleHighlights({ primary: ['Shoulders'], secondary: ['Shoulders'] });
    for (const side of SIDES) {
      const entries = highlights[side].filter((entry) => entry.muscle === 'Shoulders');
      expect(entries).toHaveLength(1);
      expect(entries[0].emphasis).toBe('primary');
    }
  });

  it('gives the primary emphasis to an overlap whichever list the caller wrote it in', () => {
    const asPrimary = muscleHighlights({ primary: ['Core'], secondary: ['Core', 'Chest'] });
    const reordered = muscleHighlights({ primary: ['Core'], secondary: ['Chest', 'Core'] });
    expect(reordered).toEqual(asPrimary);
    expect(asPrimary.front.find((entry) => entry.muscle === 'Core')?.emphasis).toBe('primary');
  });

  it('lists a muscle only on the sides it is drawn on', () => {
    const highlights = muscleHighlights({ primary: ['Glutes', 'Chest'] });
    expect(highlights.front.map((entry) => entry.muscle)).toEqual(['Chest']);
    expect(highlights.back.map((entry) => entry.muscle)).toEqual(['Glutes']);
  });

  it('shows a two-sided muscle on both silhouettes', () => {
    const highlights = muscleHighlights({ primary: ['Calves'] });
    expect(highlights.front.map((entry) => entry.muscle)).toEqual(['Calves']);
    expect(highlights.back.map((entry) => entry.muscle)).toEqual(['Calves']);
  });

  it('is pure and order-independent', () => {
    const primary = Object.freeze(['Quadriceps', 'Shoulders', 'Core'] as const);
    const secondary = Object.freeze(['Triceps', 'Core', 'Shoulders'] as const);
    const first = muscleHighlights({ primary, secondary });
    const again = muscleHighlights({ primary, secondary });
    const reversed = muscleHighlights({
      primary: [...primary].reverse(),
      secondary: [...secondary].reverse(),
    });
    expect(again).toEqual(first);
    expect(reversed).toEqual(first);
    expect(primary).toEqual(['Quadriceps', 'Shoulders', 'Core']);
    expect(secondary).toEqual(['Triceps', 'Core', 'Shoulders']);
  });

  it('returns front and back entries in catalogue order, whatever the input order', () => {
    const highlights = muscleHighlights({ primary: ['Triceps', 'Shoulders', 'Back'] });
    const expectedBack = MOVEKIT_MUSCLES.filter((m) => ['Back', 'Shoulders', 'Triceps'].includes(m));
    expect(highlights.back.map((entry) => entry.muscle)).toEqual(expectedBack);
  });

  it('ignores values that are not MoveKit muscles', () => {
    const highlights = muscleHighlights({
      primary: ['Chest', 'Abs' as unknown as MoveKitMuscle],
    });
    expect(highlights.front.map((entry) => entry.muscle)).toEqual(['Chest']);
  });

  it('paints nothing for an empty selection', () => {
    expect(muscleHighlights({ primary: [] })).toEqual({ front: [], back: [] });
  });

  it('never paints a muscle twice on one side, even when listed twice', () => {
    const highlights = muscleHighlights({ primary: ['Chest', 'Chest'], secondary: ['Chest'] });
    expect(highlights.front).toHaveLength(1);
  });
});

/* ----------------------------------------------------------- accessibility -- */

describe('muscleMapLabel', () => {
  it('names the primary and secondary muscles in words', () => {
    const label = muscleMapLabel(
      summarizeMuscles({ primary: ['Chest'], secondary: ['Triceps', 'Shoulders'] }),
    );
    expect(label).toBe('Muscle map. Primary: Chest. Secondary: Shoulders, Triceps.');
  });

  it('says so when there are no muscles at all', () => {
    expect(muscleMapLabel(summarizeMuscles({ primary: [] }))).toBe(
      'Muscle map. No muscles listed.',
    );
  });

  it('omits the secondary clause when only primary muscles are given', () => {
    expect(muscleMapLabel(summarizeMuscles({ primary: ['Glutes'] }))).toBe(
      'Muscle map. Primary: Glutes.',
    );
  });

  it('does not name an overlap under secondary', () => {
    const summary = summarizeMuscles({ primary: ['Core'], secondary: ['Core', 'Chest'] });
    expect(summary.primary).toEqual(['Core']);
    expect(summary.secondary).toEqual(['Chest']);
  });
});

/** WCAG 2.x relative luminance of a six-digit `#RRGGBB` colour. */
function luminanceOf(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((offset) => {
    const channel = Number.parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio between two colours, from 1 (identical) to 21 (black on white). */
function contrastOf(a: string, b: string): number {
  const [lighter, darker] = [luminanceOf(a), luminanceOf(b)].sort((x, y) => y - x);
  return (lighter + 0.05) / (darker + 0.05);
}

describe('highlight colours', () => {
  it('are six-digit hex colours', () => {
    expect(MUSCLE_PRIMARY_COLOR).toMatch(/^#[0-9A-F]{6}$/);
    expect(MUSCLE_SECONDARY_COLOR).toMatch(/^#[0-9A-F]{6}$/);
  });

  it('are distinct from each other', () => {
    expect(MUSCLE_PRIMARY_COLOR).not.toBe(MUSCLE_SECONDARY_COLOR);
  });

  // The silhouette fill (`bgSoft`) and the dark card (`surface`) are the surfaces a
  // muscle highlight sits on. WCAG 1.4.11 asks 3:1 for graphical objects, so this is
  // the test that stops a future "prettier" red or amber from quietly failing a theme.
  it.each([
    ['light silhouette fill', themes.light.bgSoft],
    ['light surface', themes.light.surface],
    ['dark silhouette fill', themes.dark.bgSoft],
    ['dark card', themes.dark.surface],
  ])('keeps both highlight colours at 3:1 or better on the %s', (_surface, background) => {
    expect(contrastOf(MUSCLE_PRIMARY_COLOR, background)).toBeGreaterThanOrEqual(3);
    expect(contrastOf(MUSCLE_SECONDARY_COLOR, background)).toBeGreaterThanOrEqual(3);
  });

  it('measures contrast correctly, so the threshold above means what it says', () => {
    // Black on white is 21:1 by definition, and the lighter amber #F59E0B on the light
    // silhouette fill is the 2.04:1 pair rejected in muscles.ts. These pin the maths the
    // threshold relies on.
    expect(contrastOf('#000000', '#FFFFFF')).toBeCloseTo(21, 5);
    expect(contrastOf('#F59E0B', '#ECFDF5')).toBeCloseTo(2.04, 1);
  });
});
