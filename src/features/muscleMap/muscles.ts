/**
 * Where each MoveKit muscle sits on a 2D body, and how to paint a selection of them.
 *
 * WHY our own drawing and not MoveKit's art: the metadata is CC BY 4.0, but the
 * media is not licensed (see `src/features/movekit/types.ts`). A silhouette and
 * regions drawn here as path data stay inside the metadata licence, scale crisply
 * at any height, and are plain strings the tests can check for well-formedness,
 * bounds and left/right placement. Rejected: a bundled PNG per view, which cannot
 * be recoloured per region and cannot be tested at all.
 *
 * WHY `Record<MoveKitMuscle, MuscleRegion>`: the catalogue's muscle list is the
 * source of truth. A 17th muscle added to `MOVEKIT_MUSCLES` makes the literal
 * below fail to compile with a missing property, instead of a body part that
 * silently never lights up.
 *
 * WHY separate front and back path sets, not one list plus a view tag: several
 * muscles appear on both silhouettes but are different shapes on each (Shoulders
 * are the front and rear deltoids), and Glutes, Hamstrings, Trapezius, Lower Back
 * and Triceps have no front shape at all. `pathsFor(muscle, 'front')` therefore
 * returns nothing for Glutes, instead of a rear shape drawn in the wrong place.
 *
 * WHY primary wins: MoveKit lists many muscles as both primary and secondary. The
 * highlight painter must draw such a muscle ONCE, in the stronger colour, whatever
 * order the two lists arrive in. Resolving emphasis into one map before painting
 * (primary written last) is what makes the result order-independent.
 *
 * WHY symmetric regions are authored once: anatomy is bilateral. Each region is
 * written as its LEFT half (screen-left) and `mirrorPath` produces the right half,
 * so the two sides cannot drift apart.
 *
 * Coordinates are on a 100 x 220 grid. The figure is centred on x = 50, the top
 * of the skull is at y = 4.5 and the soles at y = 216.
 */

import { isMoveKitMuscle, MOVEKIT_MUSCLES, type MoveKitMuscle } from '../movekit/types';

/* ----------------------------------------------------------- the grid ----- */

/** Width of the shared viewBox. Every silhouette and region is drawn on this grid. */
export const MUSCLE_MAP_WIDTH = 100;
/** Height of the shared viewBox. */
export const MUSCLE_MAP_HEIGHT = 220;
/** The viewBox attribute for every `<Svg>` in the map. */
export const MUSCLE_MAP_VIEW_BOX = `0 0 ${MUSCLE_MAP_WIDTH} ${MUSCLE_MAP_HEIGHT}`;

/* ------------------------------------------------------------ colours ----- */

/**
 * Primary muscles: #EF4444 (Tailwind red-500). Its contrast against the
 * silhouette fill (`bgSoft`, #ECFDF5 light and #022C22 dark) is 3.57:1 and
 * 4.03:1, and against the dark card (#0A3D30) it is 3.24:1. All clear WCAG
 * 1.4.11's 3:1 for graphics in both themes. It is deliberately not a theme
 * token: a muscle highlight is a data colour, not chrome.
 */
export const MUSCLE_PRIMARY_COLOR = '#EF4444';

/**
 * Secondary muscles: #D97706 (Tailwind amber-600), a softer, deeper amber. Its
 * contrast is 3.02:1 on the light fill, 4.76:1 on the dark fill and 3.83:1 on the
 * dark card. A lighter amber such as #F59E0B fails the light theme at 2.04:1.
 * The hue differs from the red, but lightness is similar, so the legend and the
 * accessible label carry the distinction too: colour is never the only signal.
 */
export const MUSCLE_SECONDARY_COLOR = '#D97706';

/* ------------------------------------------------------------ paths ------- */

const ARGUMENTS_PER_COMMAND: Readonly<Record<string, number>> = {
  M: 2,
  L: 2,
  C: 6,
  Q: 4,
  A: 7,
  Z: 0,
};

function formatCoordinate(value: number): string {
  return String(Math.round(value * 100) / 100);
}

/**
 * Mirrors an absolute SVG path about the vertical midline (x = 50).
 *
 * Only the absolute commands the map uses are supported. A relative command
 * would need its deltas negated rather than its coordinates reflected, so it
 * throws rather than mirror silently wrong. An arc's sweep flag flips with the
 * mirror, because a clockwise arc on the left is counter-clockwise on the right.
 */
export function mirrorPath(d: string): string {
  const segments = d.match(/[A-Za-z][^A-Za-z]*/g) ?? [];
  return segments
    .map((segment) => {
      const command = segment[0];
      const size = ARGUMENTS_PER_COMMAND[command];
      if (size === undefined) {
        throw new Error(`mirrorPath: unsupported path command "${command}"`);
      }
      const numbers = (segment.slice(1).match(/-?\d*\.?\d+/g) ?? []).map(Number);
      if (size === 0) return command;
      if (numbers.length % size !== 0) {
        throw new Error(`mirrorPath: "${command}" has ${numbers.length} numbers, not a multiple of ${size}`);
      }
      const mirrored = numbers.map((value, index) => {
        const slot = index % size;
        if (command === 'A') {
          if (slot === 5) return 100 - value; // end-point x
          if (slot === 4) return 1 - value; // sweep flag
          return value;
        }
        return slot % 2 === 0 ? 100 - value : value;
      });
      return `${command}${mirrored.map(formatCoordinate).join(' ')}`;
    })
    .join(' ');
}

/** Authors a region once, on its left half, and returns both halves as separate shapes. */
function bilateral(leftHalf: string): readonly string[] {
  return [leftHalf, mirrorPath(leftHalf)];
}

/* -------------------------------------------------------- silhouettes ----- */

/**
 * The outline of one side of the figure, from the top of the skull, down the
 * screen-left side, to the crotch on the midline. The right side is its mirror.
 *
 * Each line is one segment, so the outline can be checked by eye against the
 * anatomy it describes. `waistToHip` is the only segment that differs between
 * the front and back silhouettes: the rear view has the fuller buttock.
 */
function leftOutline(waistToHip: string): readonly string[] {
  return [
    'M50 4.5 A9.5 12.5 0 0 0 45 27.8', // skull, over the top to the left neck join
    'L45 33.5', // neck
    'C41.5 34.5 33.5 35.5 27.5 40.5', // trapezius slope to the acromion
    'C24.5 42.5 22.8 47.5 22.4 55', // deltoid, outer edge of the upper arm
    'C22.2 63 20.8 76 19.6 85', // upper arm to the elbow
    'C19.2 90 17.5 102 16.2 116', // forearm to the wrist
    'C15 122 14.2 128 15.2 134.5', // hand, outer edge
    'C15.6 138.5 20.4 139 21.8 134.5', // fingertips
    'C22.6 129 22.8 121 22.8 116', // hand, thumb side back to the wrist
    'C23.4 106 24.4 96 25.2 86', // forearm, inner edge to the elbow
    'C26 76 28.5 64 30.4 57', // upper arm, inner edge to the armpit
    'C30.6 66 35.8 78 36.2 93', // chest, then the waist
    waistToHip,
    'C31.8 126 33.2 146 34.2 160', // thigh to the knee
    'C34.6 172 35.2 186 36.4 202', // shin to the ankle
    'C36.8 208 35.4 215.8 33.2 215.8', // outer foot to the sole
    'L45.4 215.8', // sole
    'C46.4 212 46.2 207 45.6 202', // inner foot to the ankle
    'C45.4 186 45.4 172 45.8 160', // shin, inner edge
    'C46.8 150 47.6 138 48.4 126', // inner thigh
    'C48.8 121 49.4 119.5 50 118', // to the crotch
  ];
}

function silhouette(waistToHip: string): string {
  const left = leftOutline(waistToHip).join(' ');
  // Two open subpaths that meet on the midline. The fill closes each one along
  // the midline, and the stroke is never drawn along it, so there is no seam.
  return `${left} ${mirrorPath(left)}`;
}

/** The front body outline (one closed silhouette, drawn as two halves). */
export const SILHOUETTE_FRONT = silhouette('C36.5 99 31.5 103 31.6 111');

/** The rear body outline. It differs from the front only at the buttock. */
export const SILHOUETTE_BACK = silhouette('C36.6 101 29.8 104 30.2 113');

/* ------------------------------------------------------------ regions ----- */

/** Pectoralis major: a fan from the sternum, under the collarbone, to the armpit. */
const CHEST_FRONT = bilateral(
  'M49 38 C44 36.6 38 37 34 40.5 C32.6 42 32 49 31.8 56.5 C36.5 61 43.5 63.2 49 61.2 Z',
);

/** Anterior deltoid: the front cap of the shoulder, over the joint. */
const SHOULDERS_FRONT = bilateral(
  'M27.2 40.6 C30.2 38.9 33.6 39.6 34.6 42.2 C33.6 46.6 32.2 50.4 29.4 55.6 C27.4 56.2 25.4 54.2 24.6 51.5 C24 49 24.3 44.8 27.2 40.6 Z',
);

/** Posterior deltoid: the rear cap of the shoulder. */
const SHOULDERS_BACK = bilateral(
  'M27.6 40.6 C31.2 39.5 34.6 41.4 35.4 45.4 C35.6 49.4 33.6 52.8 30.4 55.6 C27.4 56 24.8 53.6 24.1 50.6 C23.6 47.6 24.2 42.8 27.6 40.6 Z',
);

/** Biceps brachii: the belly on the front of the upper arm, from the shoulder to the elbow crease. */
const BICEPS_FRONT = bilateral(
  'M23.6 58 C25.8 56.6 28.6 57.2 29.2 60.2 C29.8 66 28.9 74 27.4 80.4 C26 81.6 24 80.8 23.6 78.2 C22.7 72 22.5 64.4 23.6 58 Z',
);

/** Triceps brachii: the long belly on the back of the upper arm. */
const TRICEPS_BACK = bilateral(
  'M24.2 55.4 C26.6 53.6 29.2 55.2 29.8 58.6 C30.4 67 29.6 76 28.4 83.6 C26.8 84.6 24.4 84.2 23.6 81.4 C22.6 74 22.4 64 24.2 55.4 Z',
);

/** Forearm flexors and extensors. The same shape stands in for both sides, since the forearm is one region. */
const FOREARMS = bilateral(
  'M20.4 86.5 C19 95 17.8 104 17.2 114.8 L22.2 115 C22.9 105 23.9 96 24.6 86.5 Z',
);

/** Rectus abdominis, the two columns either side of the linea alba. */
const ABS_FRONT = bilateral(
  'M41.2 63.8 C45 64.6 48.6 64.6 49.4 64.4 L49.6 106 C46.5 107 43.8 106.6 41.4 104.6 C40.6 92 40.4 76 41.2 63.8 Z',
);

/** External obliques: the flank wrapping from the ribs down to the hip. */
const OBLIQUES_FRONT = bilateral(
  'M36.6 64.5 C39.6 64.6 40.6 65 41.2 66 C40.7 78 40.8 92 41.6 104.4 C39 103.4 36.8 100.4 36.2 96 C35.8 86 35.4 74 36.6 64.5 Z',
);

/** Quadriceps: the broad front of the thigh, from the hip crease to just above the kneecap. */
const QUADRICEPS_FRONT = bilateral(
  'M33.4 112 C35.4 124 36 138 36.6 151.5 C38.9 155.2 42.2 155.6 44.2 152.6 C43.6 140 42.8 128 42.6 117.6 C40 115 36.2 113.4 33.4 112 Z',
);

/** Adductors: the inner thigh, between the quadriceps and the crotch. */
const ADDUCTORS_FRONT = bilateral(
  'M42.6 117.6 C42.8 128 43.6 140 44.2 152.6 C45.6 152.6 46.6 150.4 47 146 C47.4 136 47.6 126 47.9 119.5 C46.4 117.6 44.4 117.2 42.6 117.6 Z',
);

/** Tibialis anterior: the long muscle down the front of the shin, just inside the outer edge. */
const TIBIALIS_FRONT = bilateral(
  'M36.4 166 C38.8 168.5 40.2 178 40.2 188 C40.2 194 39.4 199 38.6 203 C37.8 199 36.8 194 36.4 186 C36 178 36 172 36.4 166 Z',
);

/** Calves seen from the front: only the lateral (outer) bulge of the lower leg shows. */
const CALVES_FRONT = bilateral(
  'M34.6 166 C35.6 169 36.2 176 36.4 186 C36.6 192 36.4 198 36.4 202 C35 200 34.2 194 34 186 C33.8 178 34 170 34.6 166 Z',
);

/** Sternocleidomastoid: the band from behind the jaw down to the sternal notch. */
const NECK_FRONT = bilateral(
  'M44.4 29.4 C46.2 33 47.8 36.2 49.2 39.6 L50 39.6 C48.8 36.4 47.6 32.4 47.2 28.6 Z',
);

/**
 * Trapezius: a diamond from the base of the skull to the middle of the back. It
 * spans the midline, so both halves go into ONE path string. Two separate
 * elements would leave a faint seam where they meet.
 */
const TRAPEZIUS_BACK = (() => {
  const left = 'M50 32.5 L45.2 33.8 C40.4 35.2 34.4 37.2 28.4 41.6 C32.6 45.5 38.6 53.4 43.8 64 L50 88.5 Z';
  return [`${left} ${mirrorPath(left)}`];
})();

/** Latissimus dorsi and the mid back: from the armpit down to the waist, under the trapezius. */
const BACK_LATS = bilateral(
  'M31.2 57 C36 58.6 40.5 61.6 43.8 64 L50 88.5 L46.6 90.6 C42.6 91.6 39.8 89.6 37.2 86 C34.8 80 33 72 32.4 64 C31.8 61.4 31.4 59 31.2 57 Z',
);

/** The flank of the waist, seen from behind: where the obliques wrap round the side. */
const CORE_FLANK_BACK = bilateral(
  'M34.6 86 C36.8 85.6 39.6 88.6 40.4 92.4 C40.8 95.6 39.8 98.4 37.6 99.6 C35.4 99.6 34.2 96.4 34 92 C33.8 89.6 34 87.6 34.6 86 Z',
);

/** Erector spinae: the columns of muscle either side of the spine, in the lower back. */
const LOWER_BACK_BACK = bilateral(
  'M48.6 92 C45.8 93.4 44.2 95 43.9 98 L44.2 107 C46 109.6 47.8 108.8 48.8 105.6 Z',
);

/** Gluteus maximus: the buttock, from the waist to the top of the thigh. */
const GLUTES_BACK = bilateral(
  'M48.8 106.8 C43.6 105.4 37.4 105.6 33.2 109 C31 113.4 31.4 122.4 34.6 127.8 C39.6 131 45.8 130.2 49.4 124.6 Z',
);

/** Hamstrings: the back of the thigh, from under the buttock to just above the knee. */
const HAMSTRINGS_BACK = bilateral(
  'M34.8 128.4 C39.4 129 44.4 128.2 47.8 126 C47.9 137 47 147 45.4 156.2 C41.4 158.6 37 157.6 35.2 153.2 C33.8 146 33.8 136 34.8 128.4 Z',
);

/** Gastrocnemius: the calf, the bulge on the back of the lower leg. */
const CALVES_BACK = bilateral(
  'M36.4 163.2 C35.2 170 35.4 180 35.8 190 C36.2 196.4 38.4 199 41.4 197 C43.8 191 44.6 178 44.2 168.4 C43.4 163.4 39.6 161.4 36.4 163.2 Z',
);

/* ------------------------------------------------------- the registry ----- */

/** Which silhouette(s) a muscle is drawn on, derived from its path sets so they cannot disagree. */
export type MuscleView = 'front' | 'back';

export type MuscleRegion = {
  readonly muscle: MoveKitMuscle;
  /** Human-readable name, the same words the filter chips use. */
  readonly label: string;
  /** Which silhouettes carry this muscle at all. */
  readonly view: MuscleView | 'both';
  /** SVG path `d` strings for the FRONT silhouette. Empty when the muscle is not drawn there. */
  readonly frontPaths: readonly string[];
  /** SVG path `d` strings for the BACK silhouette. Empty when the muscle is not drawn there. */
  readonly backPaths: readonly string[];
};

function region(
  muscle: MoveKitMuscle,
  frontPaths: readonly string[],
  backPaths: readonly string[],
): MuscleRegion {
  if (frontPaths.length === 0 && backPaths.length === 0) {
    throw new Error(`muscleMap: ${muscle} has no path on either silhouette`);
  }
  const view =
    frontPaths.length > 0 && backPaths.length > 0 ? 'both' : frontPaths.length > 0 ? 'front' : 'back';
  return { muscle, label: muscle, view, frontPaths, backPaths };
}

/**
 * All 16 MoveKit muscles. The `Record` key type is what makes a new catalogue
 * muscle a compile error here rather than a silently un-highlighted body part.
 */
export const MUSCLE_REGIONS: Record<MoveKitMuscle, MuscleRegion> = {
  Adductors: region('Adductors', ADDUCTORS_FRONT, []),
  Back: region('Back', [], BACK_LATS),
  Biceps: region('Biceps', BICEPS_FRONT, []),
  Calves: region('Calves', CALVES_FRONT, CALVES_BACK),
  Chest: region('Chest', CHEST_FRONT, []),
  Core: region('Core', [...ABS_FRONT, ...OBLIQUES_FRONT], CORE_FLANK_BACK),
  Forearms: region('Forearms', FOREARMS, FOREARMS),
  Glutes: region('Glutes', [], GLUTES_BACK),
  Hamstrings: region('Hamstrings', [], HAMSTRINGS_BACK),
  'Lower Back': region('Lower Back', [], LOWER_BACK_BACK),
  Neck: region('Neck', NECK_FRONT, []),
  Quadriceps: region('Quadriceps', QUADRICEPS_FRONT, []),
  Shoulders: region('Shoulders', SHOULDERS_FRONT, SHOULDERS_BACK),
  Tibialis: region('Tibialis', TIBIALIS_FRONT, []),
  Trapezius: region('Trapezius', [], TRAPEZIUS_BACK),
  Triceps: region('Triceps', [], TRICEPS_BACK),
};

/** The path strings a muscle occupies on one silhouette. Empty means "not drawn on that side". */
export function pathsFor(muscle: MoveKitMuscle, view: MuscleView): readonly string[] {
  const entry = MUSCLE_REGIONS[muscle];
  return view === 'front' ? entry.frontPaths : entry.backPaths;
}

/* ------------------------------------------------------- highlighting ----- */

export type MuscleEmphasis = 'primary' | 'secondary';

export type MuscleSelection = {
  readonly primary: readonly MoveKitMuscle[];
  readonly secondary?: readonly MoveKitMuscle[];
};

export type MuscleHighlight = {
  readonly muscle: MoveKitMuscle;
  readonly emphasis: MuscleEmphasis;
  readonly paths: readonly string[];
};

export type MuscleHighlights = {
  readonly front: readonly MuscleHighlight[];
  readonly back: readonly MuscleHighlight[];
};

/**
 * One emphasis per muscle. Secondary is written first and primary second, so a
 * muscle in both lists ends up primary whatever order the caller used. Values
 * that are not MoveKit muscles are ignored rather than trusted.
 */
function emphasisOf({ primary, secondary = [] }: MuscleSelection): Map<MoveKitMuscle, MuscleEmphasis> {
  const emphasis = new Map<MoveKitMuscle, MuscleEmphasis>();
  for (const muscle of secondary) {
    if (isMoveKitMuscle(muscle)) emphasis.set(muscle, 'secondary');
  }
  for (const muscle of primary) {
    if (isMoveKitMuscle(muscle)) emphasis.set(muscle, 'primary');
  }
  return emphasis;
}

/**
 * Which regions to paint on each silhouette, and at what emphasis.
 *
 * Pure and order-independent: the output follows `MOVEKIT_MUSCLES`, not the order
 * of the input arrays, and the inputs are never mutated. A muscle appears at most
 * once per side. A side only lists muscles it actually draws.
 */
export function muscleHighlights(selection: MuscleSelection): MuscleHighlights {
  const emphasis = emphasisOf(selection);
  const front: MuscleHighlight[] = [];
  const back: MuscleHighlight[] = [];
  for (const muscle of MOVEKIT_MUSCLES) {
    const level = emphasis.get(muscle);
    if (level === undefined) continue;
    const frontPaths = pathsFor(muscle, 'front');
    if (frontPaths.length > 0) front.push({ muscle, emphasis: level, paths: frontPaths });
    const backPaths = pathsFor(muscle, 'back');
    if (backPaths.length > 0) back.push({ muscle, emphasis: level, paths: backPaths });
  }
  return { front, back };
}

/* --------------------------------------------------------- accessibility -- */

export type MuscleSummary = {
  /** Labels of the primary muscles, in catalogue order. */
  readonly primary: readonly string[];
  /** Labels of the secondary muscles that are not also primary, in catalogue order. */
  readonly secondary: readonly string[];
};

/** The muscles a selection names, after the same primary-wins rule the painter uses. */
export function summarizeMuscles(selection: MuscleSelection): MuscleSummary {
  const emphasis = emphasisOf(selection);
  const namesAt = (level: MuscleEmphasis) =>
    MOVEKIT_MUSCLES.filter((muscle) => emphasis.get(muscle) === level).map(
      (muscle) => MUSCLE_REGIONS[muscle].label,
    );
  return { primary: namesAt('primary'), secondary: namesAt('secondary') };
}

/**
 * The map's one screen-reader sentence, naming the muscles in words, e.g.
 * "Muscle map. Primary: Chest. Secondary: Shoulders, Triceps."
 */
export function muscleMapLabel(summary: MuscleSummary): string {
  if (summary.primary.length === 0 && summary.secondary.length === 0) {
    return 'Muscle map. No muscles listed.';
  }
  const parts = ['Muscle map.'];
  if (summary.primary.length > 0) parts.push(`Primary: ${summary.primary.join(', ')}.`);
  if (summary.secondary.length > 0) parts.push(`Secondary: ${summary.secondary.join(', ')}.`);
  return parts.join(' ');
}
