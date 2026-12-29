/**
 * The 3D Coach's animation vocabulary — the contract between the RESOLVER
 * (which exercise maps to which movement) and the RENDERER (which draws it).
 *
 * WHY THIS IS ITS OWN FILE, SEPARATE FROM THE 2D PICTOGRAMS — the registry in
 * `src/features/exercises/pictograms.ts` draws a 2-3 frame SIDE-ON vector
 * sequence for the eight movements DBF's own plans use, and it is deliberately
 * left alone: it is what every workout list thumbnail renders, synchronously,
 * with no WebView. This file describes something different in kind — a
 * continuous, orbitable, real-time 3D performance with props — and it has to
 * cover MoveKit's whole 711-exercise library, not DBF's eight. Sharing one
 * union would have forced the thumbnail registry to grow twenty entries it has
 * no art for.
 *
 * WHY TWENTY ANIMATIONS AND NOT 711 — a bespoke animation per catalogue row is
 * neither buildable nor useful: "Dumbbell Decline Skullcrusher" and "EZ Bar
 * Skullcrusher" are the same movement with a different implement. So the set
 * below is chosen to span the catalogue's MOVEMENT PATTERNS, and
 * `./resolve.ts` maps any of the 711 onto its best match using slug, name,
 * `movementPattern`, `primaryMuscles` and `equipment`. The two fallbacks at the
 * end exist so that mapping is TOTAL: there is no exercise for which the 3D
 * Coach has nothing to show.
 *
 * `cycleSeconds` is one full repetition at 1x. It is tuned per movement rather
 * than shared, because a jumping jack and a deadlift do not read at the same
 * tempo, and the viewer's 0.5x/1.5x controls scale it.
 */

/**
 * A prop the scene builds in 3D around the coach.
 *
 * Deliberately small and generic: the renderer builds each one from primitives,
 * so "Machine", "Cable Machine" and "Sled" all resolve to the same `cable-stack`
 * rather than each needing its own mesh. Equipment the coach simply holds
 * (towel, dowel, band) resolves to `none` — the hand pose carries the movement.
 */
export const COACH_PROPS = [
  'none',
  'mat',
  'dumbbells',
  'dumbbell',
  'barbell',
  'kettlebell',
  'bench',
  'pull-up-bar',
  'cable-stack',
  'box',
] as const;

export type CoachProp = (typeof COACH_PROPS)[number];

/** Which angle shows a movement best before the user orbits for themselves. */
export type CoachCamera = 'three-quarter' | 'front' | 'side';

export type CoachAnimation = {
  readonly id: CoachAnimationId;
  /** Human label for the viewer's caption and the screen-reader description. */
  readonly label: string;
  /** Props the scene builds. Order is irrelevant; the renderer owns placement. */
  readonly props: readonly CoachProp[];
  /** Seconds for one full repetition at 1x playback. */
  readonly cycleSeconds: number;
  /** The angle the viewer opens at. */
  readonly camera: CoachCamera;
  /**
   * Read aloud in place of the 3D canvas, so a screen-reader user gets the
   * movement rather than "3D view". Full sentence, present tense.
   */
  readonly description: string;
};

/**
 * The animation ids. The first eight are DBF's own core plan movements — the
 * same eight Coach Haleem has photos for — and they get the most carefully
 * tuned keyframes because they are what members see every week.
 */
export type CoachAnimationId =
  // DBF core plan
  | 'bodyweight-squat'
  | 'push-up'
  | 'walking-lunge'
  | 'plank'
  | 'burpee'
  | 'jumping-jack'
  | 'high-knees'
  | 'mountain-climber'
  // Major gym patterns
  | 'bench-press'
  | 'overhead-press'
  | 'curl'
  | 'row'
  | 'deadlift'
  | 'pull-up'
  | 'lateral-raise'
  | 'tricep-extension'
  | 'crunch'
  | 'calf-raise'
  // Total-coverage fallbacks
  | 'stretch-reach'
  | 'idle-stance';

export const COACH_ANIMATIONS: Readonly<Record<CoachAnimationId, CoachAnimation>> = {
  'bodyweight-squat': {
    id: 'bodyweight-squat',
    label: 'Bodyweight squat',
    props: ['none'],
    cycleSeconds: 3.0,
    camera: 'three-quarter',
    description:
      'Coach Haleem stands tall with feet shoulder-width apart, sits his hips back and down until his thighs pass parallel, then drives up through his heels to stand.',
  },
  'push-up': {
    id: 'push-up',
    label: 'Push-up',
    props: ['mat'],
    cycleSeconds: 2.6,
    camera: 'side',
    description:
      'Coach Haleem holds a straight-line plank on his hands, bends his elbows to bring his chest to the mat, then presses back up without letting his hips sag.',
  },
  'walking-lunge': {
    id: 'walking-lunge',
    label: 'Walking lunge',
    props: ['none'],
    cycleSeconds: 3.4,
    camera: 'three-quarter',
    description:
      'Coach Haleem steps forward into a lunge until both knees bend to about ninety degrees, then drives off the front foot to step through into a lunge on the other leg.',
  },
  plank: {
    id: 'plank',
    label: 'Plank',
    props: ['mat'],
    cycleSeconds: 4.0,
    camera: 'side',
    description:
      'Coach Haleem holds a forearm plank with his elbows under his shoulders and his body in one straight line from head to heels, breathing steadily.',
  },
  burpee: {
    id: 'burpee',
    label: 'Burpee',
    props: ['mat'],
    cycleSeconds: 3.2,
    camera: 'three-quarter',
    description:
      'Coach Haleem squats down and plants his hands, jumps his feet back to a plank, drops his chest to the floor, jumps his feet back in and finishes with a jump and a clap overhead.',
  },
  'jumping-jack': {
    id: 'jumping-jack',
    label: 'Jumping jack',
    props: ['none'],
    cycleSeconds: 1.2,
    camera: 'front',
    description:
      'Coach Haleem jumps his feet wide while sweeping both arms overhead, then jumps his feet back together and brings his arms down to his sides.',
  },
  'high-knees': {
    id: 'high-knees',
    label: 'High knees',
    props: ['none'],
    cycleSeconds: 1.0,
    camera: 'front',
    description:
      'Coach Haleem runs on the spot, driving each knee up to hip height in turn while his arms pump in opposition.',
  },
  'mountain-climber': {
    id: 'mountain-climber',
    label: 'Mountain climber',
    props: ['mat'],
    cycleSeconds: 1.1,
    camera: 'side',
    description:
      'Coach Haleem holds a straight-arm plank and drives one knee at a time towards his chest, keeping his hips low and his shoulders over his hands.',
  },
  'bench-press': {
    id: 'bench-press',
    label: 'Bench press',
    props: ['bench', 'barbell'],
    cycleSeconds: 3.2,
    camera: 'three-quarter',
    description:
      'Coach Haleem lies on the bench, lowers the barbell under control to his mid-chest with his elbows tucked, then presses it back to straight arms.',
  },
  'overhead-press': {
    id: 'overhead-press',
    label: 'Overhead press',
    props: ['barbell'],
    cycleSeconds: 3.0,
    camera: 'three-quarter',
    description:
      'Coach Haleem holds the bar at his collarbone with a braced trunk, presses it overhead until his arms lock out, then lowers it back to his shoulders.',
  },
  curl: {
    id: 'curl',
    label: 'Biceps curl',
    props: ['dumbbells'],
    cycleSeconds: 2.8,
    camera: 'three-quarter',
    description:
      'Coach Haleem stands with a dumbbell in each hand, curls the weights to his shoulders while keeping his elbows pinned to his sides, then lowers them under control.',
  },
  row: {
    id: 'row',
    label: 'Row',
    props: ['dumbbells'],
    cycleSeconds: 3.0,
    camera: 'side',
    description:
      'Coach Haleem hinges forward with a flat back and pulls the weights towards his ribs, drawing his elbows past his torso, then lowers them to full stretch.',
  },
  deadlift: {
    id: 'deadlift',
    label: 'Deadlift',
    props: ['barbell'],
    cycleSeconds: 3.6,
    camera: 'side',
    description:
      'Coach Haleem sets his back flat with the bar over his mid-foot, drives the floor away to stand tall with locked hips, then hinges back down to place the bar.',
  },
  'pull-up': {
    id: 'pull-up',
    label: 'Pull-up',
    props: ['pull-up-bar'],
    cycleSeconds: 3.0,
    camera: 'front',
    description:
      'Coach Haleem hangs from the bar with straight arms, pulls his chin above it by driving his elbows down to his ribs, then lowers under control to a full hang.',
  },
  'lateral-raise': {
    id: 'lateral-raise',
    label: 'Lateral raise',
    props: ['dumbbells'],
    cycleSeconds: 2.8,
    camera: 'front',
    description:
      'Coach Haleem stands with a dumbbell in each hand and lifts both arms out to the sides up to shoulder height, then lowers them slowly back to his thighs.',
  },
  'tricep-extension': {
    id: 'tricep-extension',
    label: 'Triceps extension',
    props: ['dumbbell'],
    cycleSeconds: 2.8,
    camera: 'side',
    description:
      'Coach Haleem holds the weight overhead, bends at the elbows to lower it behind his head while his upper arms stay still, then extends back to straight arms.',
  },
  crunch: {
    id: 'crunch',
    label: 'Crunch',
    props: ['mat'],
    cycleSeconds: 2.4,
    camera: 'side',
    description:
      'Coach Haleem lies on his back with his knees bent, curls his shoulder blades off the mat by drawing his ribs to his hips, then lowers back down.',
  },
  'calf-raise': {
    id: 'calf-raise',
    label: 'Calf raise',
    props: ['none'],
    cycleSeconds: 2.0,
    camera: 'side',
    description:
      'Coach Haleem stands tall, presses up onto the balls of his feet to full height, holds the top for a beat, then lowers his heels under control.',
  },
  'stretch-reach': {
    id: 'stretch-reach',
    label: 'Mobility reach',
    props: ['mat'],
    cycleSeconds: 5.0,
    camera: 'three-quarter',
    description:
      'Coach Haleem moves slowly through a long reaching stretch, holding the end position and breathing before easing back to the start.',
  },
  'idle-stance': {
    id: 'idle-stance',
    label: 'Ready stance',
    props: ['none'],
    cycleSeconds: 4.0,
    camera: 'three-quarter',
    description:
      'Coach Haleem stands in an athletic ready stance, breathing easily and shifting his weight gently from foot to foot.',
  },
};

export const COACH_ANIMATION_IDS = Object.keys(COACH_ANIMATIONS) as CoachAnimationId[];

const ANIMATION_ID_SET: ReadonlySet<string> = new Set(COACH_ANIMATION_IDS);

export function isCoachAnimationId(value: unknown): value is CoachAnimationId {
  return typeof value === 'string' && ANIMATION_ID_SET.has(value);
}

/**
 * The animation for an id, never throwing.
 *
 * The resolver is total, so this should never need its fallback — but a stale
 * persisted id (a member's last-viewed exercise, say) must not crash a screen,
 * so an unknown id lands on the ready stance.
 */
export function getCoachAnimation(id: string): CoachAnimation {
  return isCoachAnimationId(id) ? COACH_ANIMATIONS[id] : COACH_ANIMATIONS['idle-stance'];
}
