/**
 * Which 3D Coach animation, and which props, to play for a MoveKit exercise.
 *
 * WHY RULES AND NOT A TABLE OF 711 ROWS — a hand-written row-by-row map would be a
 * second copy of the catalogue that drifts the moment MoveKit adds one, and most
 * rows are `locked` but still need 3D. So the mapping is rules over the catalogue's
 * own vocabulary (name, aliases, pattern, muscle, equipment). The only human
 * decisions are in `COACH_PHRASES`, a small curated table.
 *
 * THE ORDER IS THE POLICY. The first rule that fires wins, most specific first:
 *   1. the phrase table over the slug and name. The LONGEST phrase wins, not the
 *      first in the table, so "romanian deadlift" beats "deadlift", "split squat"
 *      is a lunge, and "lateral raise" is never swallowed by a generic "raise".
 *      A tie in length goes to the slug, then to table order.
 *   2. the same table over each alias.
 *   3. the movement pattern: what the body does, so it beats the muscle list.
 *   4. the primary muscle, which is how isolation work gets an animation.
 *   5. `idle-stance` at low confidence, so a caller can show MoveKit's own clip.
 *
 * MATCHING IS ON WHOLE WORDS: a substring test would make "row" match "throw".
 * Text is normalised first (accents, punctuation and zero-width characters removed,
 * plurals singularised, "-ing" forms de-gerunded), so "Mountain climbing" reaches
 * the same phrase as "Mountain Climber". Normalisation is local rather than shared
 * with the DBF exercise resolver, because the two vocabularies differ.
 *
 * PROPS COME FROM THE EQUIPMENT. An animation's own props are only the default for
 * when the equipment is unknown. Once known, the real implement wins: a Machine
 * chest press shows a cable stack, not the bar the bench-press animation was drawn
 * with. Keeping the animation's props and adding the equipment on top showed bars
 * nobody was holding.
 *
 * CONFIDENCE is fixed per reason. A slug or name hit is a curated decision, a
 * pattern or muscle hit is a reasonable guess, and a fallback is a shrug.
 */

import { COACH_ANIMATIONS, COACH_PROPS, type CoachAnimationId, type CoachProp } from './animations';
import type { MoveKitEquipment, MoveKitMuscle, MoveKitPattern } from '../movekit/types';

/* ------------------------------------------------------------- contracts ---- */

export type CoachMatchReason = 'slug' | 'alias' | 'name' | 'pattern' | 'muscle' | 'fallback';

export type CoachAnimationMatch = {
  readonly animationId: CoachAnimationId;
  readonly props: readonly CoachProp[];
  /** How the decision was reached, for tests and for the dev gallery. */
  readonly reason: CoachMatchReason;
  /** 0..1. Lets a caller show MoveKit's own clip instead when confidence is low. */
  readonly confidence: number;
};

/** Everything the resolver may look at. Every field is optional and may be empty. */
export type CoachResolveInput = {
  readonly slug?: string | null;
  readonly name?: string | null;
  readonly aliases?: readonly string[];
  readonly movementPattern?: readonly MoveKitPattern[];
  readonly primaryMuscles?: readonly MoveKitMuscle[];
  readonly equipment?: readonly MoveKitEquipment[];
};

/** Fixed per reason. The gaps are deliberate: a curated phrase outranks any rule of thumb. */
const CONFIDENCE: Readonly<Record<CoachMatchReason, number>> = {
  slug: 0.95,
  name: 0.9,
  alias: 0.85,
  pattern: 0.6,
  muscle: 0.45,
  fallback: 0.1,
};

/* ---------------------------------------------------------- normalising ---- */

const COMBINING_MARKS = /[\u0300-\u036f]/g;
/** Removed, not spaced: "inc\u200Dline" is "incline", not "inc line". */
const INVISIBLE = /[\u00ad\u200b-\u200d\u2060\ufeff]/g;

function wordsOf(text: string): string[] {
  return text.split(' ').filter((word) => word.length > 0);
}

/**
 * Enough English plural rules for exercise names; never shortens a 1-2 letter word.
 * The "-es" rule needs a double s: "presses" -> "press", but "raises" -> "raise".
 * With a single s, "raises" lost its final e and "Lateral Raises" missed the table.
 */
function singularize(word: string): string {
  if (word.length <= 2) return word;
  if (/[^aeiou]ies$/.test(word)) return `${word.slice(0, -3)}y`;
  if (/(ss|x|z|ch|sh)es$/.test(word)) return word.slice(0, -2);
  if (/[^s]s$/.test(word)) return word.slice(0, -1);
  return word;
}

/**
 * Lower-cases, strips accents and punctuation, and singularises each word, so
 * "Push-Ups!" and "push up" are the same phrase. "pushup" stays distinct, which
 * is why the table lists it separately.
 */
export function normalizeCoachName(text: string): string {
  const plain = text
    .normalize('NFKD')
    .replace(COMBINING_MARKS, '')
    .replace(INVISIBLE, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ');
  return wordsOf(plain).map(singularize).join(' ');
}

/* ------------------------------------------------------------ phrase table -- */

/**
 * Phrase -> animation. This is the curated surface: each row is a decision a
 * person made, and the comments mark the ones that are not obvious. Plural and
 * "-ing" forms are handled by the normaliser, so only one form of each phrase is
 * written here. Two keys must never normalise to the same string; the test suite
 * checks that.
 */
export const COACH_PHRASES: Readonly<Record<string, CoachAnimationId>> = {
  // Squats and lunges. "split squat" is a lunge; "sled push" is a leg-driven walk.
  squat: 'bodyweight-squat', 'wall sit': 'bodyweight-squat', 'wall ball': 'bodyweight-squat',
  'leg press': 'bodyweight-squat', 'jump squat': 'bodyweight-squat',
  lunge: 'walking-lunge', 'split squat': 'walking-lunge', 'cossack squat': 'walking-lunge',
  // "Crossing balance lunge" is a lunge; the word "balance" alone is a stance.
  'balance lunge': 'walking-lunge', 'step up': 'walking-lunge', 'step down': 'walking-lunge',
  'sled push': 'walking-lunge',
  // Burpees and push-ups.
  burpee: 'burpee', 'squat thrust': 'burpee', 'devil press': 'burpee',
  'push up': 'push-up', pushup: 'push-up', 'press up': 'push-up',
  // Triceps. "Kickback" is a triceps move, but a glute kickback is not, so the glute
  // and leg variants are longer phrases that win over it.
  'tricep extension': 'tricep-extension', 'overhead extension': 'tricep-extension',
  skullcrusher: 'tricep-extension', 'skull crusher': 'tricep-extension',
  pushdown: 'tricep-extension', 'push down': 'tricep-extension', kickback: 'tricep-extension',
  'glute kickback': 'deadlift', 'leg kickback': 'deadlift',
  // Planks and holds. The lateral raise from a side plank must beat "side plank".
  plank: 'plank', hollow: 'plank', 'body saw': 'plank', rollout: 'plank', 'bird dog': 'plank',
  superman: 'plank', 'l sit': 'plank', 'side plank': 'plank',
  'side plank lateral raise': 'lateral-raise',
  // Jumps and plyometrics.
  'jumping jack': 'jumping-jack', 'jump jack': 'jumping-jack', 'star jump': 'jumping-jack',
  jump: 'jumping-jack', hop: 'jumping-jack', pogo: 'jumping-jack', bound: 'jumping-jack',
  landing: 'jumping-jack',
  // Legs driving up and down: running, cycling and the machines that imitate them.
  'high knee': 'high-knees', 'run in place': 'high-knees', run: 'high-knees', jog: 'high-knees',
  treadmill: 'high-knees', stair: 'high-knees', elliptical: 'high-knees',
  'arc trainer': 'high-knees', versaclimber: 'high-knees', cycling: 'high-knees',
  bike: 'high-knees', ride: 'high-knees', hiking: 'high-knees', 'hill climb': 'high-knees',
  // Mountain climbers and the quadruped floor work that looks like them.
  'mountain climber': 'mountain-climber', 'mountain climb': 'mountain-climber',
  'bear crawl': 'mountain-climber',
  // Curls. A "leg curl" is a hamstring movement, so it must not reach the curl.
  curl: 'curl', 'leg curl': 'deadlift', 'hamstring curl': 'deadlift', nordic: 'deadlift',
  'neck curl': 'idle-stance', 'neck extension': 'idle-stance', 'jefferson curl': 'stretch-reach',
  // Shoulders and presses. A reverse pec deck works the rear delts; a plain pec deck is a chest fly.
  'lateral raise': 'lateral-raise', 'side raise': 'lateral-raise',
  'reverse pec deck': 'lateral-raise', 'pec deck': 'bench-press',
  'overhead press': 'overhead-press', 'military press': 'overhead-press',
  'shoulder press': 'overhead-press', 'arnold press': 'overhead-press',
  'push press': 'overhead-press', 'push jerk': 'overhead-press', 'split jerk': 'overhead-press',
  'clean and jerk': 'overhead-press', 'clean and press': 'overhead-press',
  'clean press': 'overhead-press', thruster: 'overhead-press', snatch: 'overhead-press',
  'battle rope': 'overhead-press', 'shadow boxing': 'overhead-press',
  'bench press': 'bench-press',
  // Pulling. An upright row is a vertical pull, not a hinged row.
  row: 'row', 'ski erg': 'row', 'face pull': 'row', swim: 'row',
  'upright row': 'pull-up', pulldown: 'pull-up', 'pull down': 'pull-up', 'pull up': 'pull-up',
  pullup: 'pull-up', 'chin up': 'pull-up', chinup: 'pull-up', 'muscle up': 'pull-up',
  'dead hang': 'pull-up', 'towel hang': 'pull-up',
  // Hinges. A clean is a hinge off the floor. "No overhead press" negates the press.
  'no overhead press': 'deadlift', deadlift: 'deadlift', 'hip thrust': 'deadlift',
  'glute bridge': 'deadlift', 'good morning': 'deadlift', 'kettlebell swing': 'deadlift',
  'back extension': 'deadlift', hyperextension: 'deadlift', clean: 'deadlift',
  'snatch grip': 'deadlift', 'snatch pull': 'deadlift', 'pull through': 'deadlift',
  'hip hinge': 'deadlift', 'frog pump': 'deadlift', 'hip extension': 'deadlift',
  // A mobility test that shares the words "hip extension" with the hinge.
  'hip extension test': 'stretch-reach',
  // Abs. "Crunch" is the default for core work, so only names that would read as
  // something else need listing.
  crunch: 'crunch', 'side bend': 'crunch', 'sit up': 'crunch', situp: 'crunch', 'v up': 'crunch',
  'leg raise': 'crunch', 'knee raise': 'crunch', 'knee tuck': 'crunch', 'dead bug': 'crunch',
  // Mobility. "Spinal extension" stops the "(prone press-up)" in its name reading as a
  // push-up; "knee to wall" is a dorsiflexion test whose name contains "lunge".
  stretch: 'stretch-reach', 'knee to wall': 'stretch-reach', 'spinal extension': 'stretch-reach',
  'open book': 'stretch-reach', 'thoracic rotation': 'stretch-reach',
  'thread the needle': 'stretch-reach', 'cat camel': 'stretch-reach',
  'walking knee hug': 'stretch-reach', 'leg swing': 'stretch-reach',
  'turkish get up': 'stretch-reach',
  // Carries and balance: the Coach stands still and holds.
  carry: 'idle-stance', balance: 'idle-stance',
  // Calves.
  'calf raise': 'calf-raise', 'heel raise': 'calf-raise', 'calf press': 'calf-raise',
  'calf lower': 'calf-raise', 'toe raise': 'calf-raise', 'tibialis raise': 'calf-raise',
};

type PhraseEntry = {
  readonly phrase: string;
  readonly words: readonly string[];
  readonly id: CoachAnimationId;
};

/**
 * Longest first: more words beats fewer, and among equal word counts the longer
 * phrase wins. `Array.prototype.sort` is stable, so ties keep table order.
 */
const PHRASES: readonly PhraseEntry[] = Object.entries(COACH_PHRASES)
  .map(([raw, id]) => {
    const phrase = normalizeCoachName(raw);
    return { phrase, words: wordsOf(phrase), id };
  })
  .filter((entry) => entry.words.length > 0)
  .sort((a, b) => b.words.length - a.words.length || b.phrase.length - a.phrase.length);

/** Every word any phrase is built from. Used only to decide which "-ing" stem is real. */
const KNOWN_WORDS: ReadonlySet<string> = new Set(PHRASES.flatMap((entry) => entry.words));

/**
 * The stem of an "-ing" word, but only when the table knows that stem: "lunging"
 * -> "lunge", "running" -> "run". Anything else is returned unchanged, so "morning"
 * is not turned into "morn" and matched against nothing useful.
 */
function deGerund(word: string): string {
  if (word.length < 6 || !word.endsWith('ing')) return word;
  const base = word.slice(0, -3);
  const stems = [base, `${base}e`];
  if (/([bcdfgklmnprstvz])\1$/.test(base)) stems.push(base.slice(0, -1));
  return stems.find((stem) => KNOWN_WORDS.has(stem)) ?? word;
}

type Form = readonly string[];

/**
 * The token lists a piece of text can be matched as: as written, and, when it
 * holds a gerund the table knows, de-gerunded too. The written form comes first,
 * so a phrase that is literally in the table is never shadowed by its stem.
 */
function formsOf(value: unknown): readonly Form[] {
  if (typeof value !== 'string') return [];
  const tokens = wordsOf(normalizeCoachName(value));
  if (tokens.length === 0) return [];
  const stemmed = tokens.map(deGerund);
  return stemmed.every((word, index) => word === tokens[index]) ? [tokens] : [tokens, stemmed];
}

/** True when `needle`'s words appear as one contiguous run inside `tokens`. */
function containsRun(tokens: Form, needle: readonly string[]): boolean {
  if (needle.length === 0 || needle.length > tokens.length) return false;
  for (let start = 0; start <= tokens.length - needle.length; start += 1) {
    if (needle.every((word, offset) => tokens[start + offset] === word)) return true;
  }
  return false;
}

type TextSource = Extract<CoachMatchReason, 'slug' | 'name' | 'alias'>;
type Candidate = { readonly source: TextSource; readonly forms: readonly Form[] };

/** More words wins; among equal word counts the longer phrase wins. */
function outranks(a: PhraseEntry, b: PhraseEntry): boolean {
  return a.words.length > b.words.length || (a.words.length === b.words.length && a.phrase.length > b.phrase.length);
}

/**
 * The best phrase across the candidates. Each candidate first yields its own longest
 * phrase (table order breaks ties within it), then the candidates compete. The
 * comparison is STRICT, so an exact tie goes to the earlier candidate, which is the
 * slug. Walking the table once and taking the first candidate that matches would let
 * table order, not the slug, decide a tie between a slug and a name.
 */
function firstPhrase(
  candidates: readonly Candidate[],
): { readonly entry: PhraseEntry; readonly source: TextSource } | null {
  let best: { readonly entry: PhraseEntry; readonly source: TextSource } | null = null;
  for (const candidate of candidates) {
    const entry = PHRASES.find((phrase) => candidate.forms.some((form) => containsRun(form, phrase.words)));
    if (entry && (best === null || outranks(entry, best.entry))) best = { entry, source: candidate.source };
  }
  return best;
}

/* ------------------------------------------------------- pattern and muscle -- */

/** Equipment that anchors the athlete to a bench, box, bar or rig rather than the floor. */
const RIG_EQUIPMENT: readonly MoveKitEquipment[] = [
  'Bench', 'Box', 'Chair', 'Stability Ball', 'Pull-up Bar', 'Dip Bars', 'Suspension Straps',
  'Wall', 'Pole', 'Machine', 'Cable Machine', 'Sled', 'Squat Rack', 'Bicycle',
];

/** Equipment that makes a push a body-weight press: hands on a floor, rings or straps. */
const BODYWEIGHT_CONTACT: readonly MoveKitEquipment[] = ['Bodyweight', 'Suspension Straps', 'Slider'];

/** Phrases that mean the athlete works one side at a time (one dumbbell, not two). */
const ONE_HANDED_CUES: readonly (readonly string[])[] = [
  ['single', 'arm'], ['one', 'arm'], ['single', 'hand'], ['one', 'hand'], ['unilateral'],
];

// Keyed by the MoveKit unions, so a misspelt pattern is a compile error here rather
// than a rule that silently never fires.
const PATTERN_ANIMATION: ReadonlyMap<MoveKitPattern, CoachAnimationId> = new Map<MoveKitPattern, CoachAnimationId>([
  ['Squat', 'bodyweight-squat'], ['Hip Abduction', 'bodyweight-squat'],
  ['Lunge', 'walking-lunge'], ['Hinge', 'deadlift'],
  ['Core', 'crunch'], ['Rotation', 'crunch'],
  ['Carry', 'idle-stance'], ['Mobility', 'stretch-reach'], ['Stretch', 'stretch-reach'],
]);

/** Shoulders and chest depend on the context (isolation or bodyweight), so they are not here. */
const MUSCLE_ANIMATION: ReadonlyMap<MoveKitMuscle, CoachAnimationId> = new Map<MoveKitMuscle, CoachAnimationId>([
  ['Biceps', 'curl'], ['Forearms', 'curl'], ['Triceps', 'tricep-extension'],
  ['Back', 'row'], ['Trapezius', 'row'], ['Quadriceps', 'bodyweight-squat'],
  ['Hamstrings', 'deadlift'], ['Glutes', 'deadlift'], ['Lower Back', 'deadlift'],
  ['Calves', 'calf-raise'], ['Tibialis', 'calf-raise'], ['Core', 'crunch'],
  ['Adductors', 'walking-lunge'], ['Neck', 'idle-stance'],
]);

type MatchContext = {
  readonly equipment: ReadonlySet<MoveKitEquipment>;
  readonly primary: ReadonlySet<MoveKitMuscle>;
  readonly isolation: boolean;
  readonly bodyweightish: boolean;
};

/**
 * A push is a push-up when the body is the load, and a press otherwise. Chest work
 * is a bench press unless it is bodyweight. Shoulder work is an overhead press
 * whatever the equipment: a pike push-up is named as one and its pattern says only
 * "shoulders".
 */
function pushAnimation(context: MatchContext): CoachAnimationId {
  if (context.primary.has('Chest')) return context.bodyweightish ? 'push-up' : 'bench-press';
  if (context.primary.has('Shoulders')) return 'overhead-press';
  if (context.primary.has('Triceps')) return context.bodyweightish ? 'push-up' : 'tricep-extension';
  return context.bodyweightish ? 'push-up' : 'overhead-press';
}

/**
 * A pull is a curl when it is really an arm exercise (a suspension biceps curl is
 * filed under "Pull"), a pull-up when there is a bar to hang from, and a row otherwise.
 */
function pullAnimation(context: MatchContext): CoachAnimationId {
  const armWork = context.primary.has('Biceps') && !context.primary.has('Back') && !context.primary.has('Trapezius');
  if (armWork) return 'curl';
  return context.equipment.has('Pull-up Bar') ? 'pull-up' : 'row';
}

/** `null` when the pattern does not decide it (Isolation, or a value this module does not know). */
function animationForPattern(pattern: MoveKitPattern, context: MatchContext): CoachAnimationId | null {
  if (pattern === 'Push') return pushAnimation(context);
  if (pattern === 'Pull') return pullAnimation(context);
  // Jumping jacks for a jump; burpees when the work is full-body and on the floor.
  if (pattern === 'Cardio' || pattern === 'Plyometric') {
    return context.primary.has('Core') ? 'burpee' : 'jumping-jack';
  }
  return PATTERN_ANIMATION.get(pattern) ?? null;
}

/** `null` when the muscle does not decide it. Shoulders are a raise for isolation and a press otherwise. */
function animationForMuscle(muscle: MoveKitMuscle, context: MatchContext): CoachAnimationId | null {
  if (muscle === 'Shoulders') return context.isolation ? 'lateral-raise' : 'overhead-press';
  if (muscle === 'Chest') return context.bodyweightish ? 'push-up' : 'bench-press';
  return MUSCLE_ANIMATION.get(muscle) ?? null;
}

/* ------------------------------------------------------------------ props -- */

function inCatalogueOrder(props: readonly CoachProp[] | ReadonlySet<CoachProp>): readonly CoachProp[] {
  const wanted = new Set<CoachProp>(props);
  return COACH_PROPS.filter((prop) => wanted.has(prop));
}

function listOf<T>(value: readonly T[] | undefined): readonly T[] {
  return Array.isArray(value) ? value : [];
}

/**
 * The props to build around the coach.
 *
 * With no equipment given, the animation's own props are the answer: a push-up
 * gets its mat, a bench press its bench and bar. With equipment given, the equipment
 * decides. Implement props come only from what the exercise uses, so a bodyweight
 * deadlift shows no bar. The mat is the one prop the animation keeps on its own: it
 * stays when the athlete is on the floor, and goes when a rig holds them up.
 *
 * `oneHanded` is passed in rather than read from `implementsNeeded`, which the
 * resolver's input does not carry. A single-arm movement takes one dumbbell.
 */
export function resolveCoachProps(
  animationId: CoachAnimationId,
  equipment: readonly MoveKitEquipment[] | undefined,
  oneHanded: boolean,
): readonly CoachProp[] {
  const animationProps = COACH_ANIMATIONS[animationId].props;
  const owned: ReadonlySet<MoveKitEquipment> = new Set(listOf(equipment));
  if (owned.size === 0) return inCatalogueOrder(animationProps);

  const props = new Set<CoachProp>();
  if (owned.has('Dumbbell')) props.add(oneHanded ? 'dumbbell' : 'dumbbells');
  if (owned.has('Barbell') || owned.has('Weight Plate') || owned.has('Landmine')) props.add('barbell');
  if (owned.has('Kettlebell')) props.add('kettlebell');
  if (owned.has('Bench')) props.add('bench');
  // A squat rack is a bar to hang from only for a foot-assisted pull-up.
  const hangsFromBar =
    owned.has('Pull-up Bar') || owned.has('Dip Bars') || owned.has('Suspension Straps') ||
    (animationId === 'pull-up' && owned.has('Squat Rack'));
  if (hangsFromBar) props.add('pull-up-bar');
  if (owned.has('Cable Machine') || owned.has('Machine') || owned.has('Sled') || owned.has('Battle Ropes')) {
    props.add('cable-stack');
  }
  if (owned.has('Box') || owned.has('Chair') || owned.has('Stability Ball')) props.add('box');
  // Band, towel, dowel, foam roller, backpack, pole, wall, bicycle and wrist roller add
  // nothing: the hands carry them, so the pose already shows them.

  const onRig = RIG_EQUIPMENT.some((item) => owned.has(item));
  if (animationProps.includes('mat') && !onRig) props.add('mat');
  if (props.size === 0) props.add('none');
  return inCatalogueOrder(props);
}

/* ------------------------------------------------------------- resolver ----- */

function matchOf(
  animationId: CoachAnimationId,
  reason: CoachMatchReason,
  equipment: readonly MoveKitEquipment[] | undefined,
  oneHanded: boolean,
): CoachAnimationMatch {
  return {
    animationId,
    props: resolveCoachProps(animationId, equipment, oneHanded),
    reason,
    confidence: CONFIDENCE[reason],
  };
}

/**
 * The animation and props for any exercise. Total: it never throws, never returns
 * null, and every input (including an empty object) gets an answer. The resolution
 * order is documented at the top of this file.
 */
export function resolveCoachAnimation(input: CoachResolveInput = {}): CoachAnimationMatch {
  const equipmentList = listOf(input.equipment);
  const slugForms = formsOf(input.slug);
  const nameForms = formsOf(input.name);
  const aliasCandidates: readonly Candidate[] = listOf(input.aliases)
    .map((alias) => ({ source: 'alias' as const, forms: formsOf(alias) }))
    .filter((candidate) => candidate.forms.length > 0);

  const allForms = [...slugForms, ...nameForms, ...aliasCandidates.flatMap((c) => c.forms)];
  const oneHanded = allForms.some((form) => ONE_HANDED_CUES.some((cue) => containsRun(form, cue)));

  // 1. The phrase table, over the slug and the name together.
  const textHit = firstPhrase([
    { source: 'slug', forms: slugForms },
    { source: 'name', forms: nameForms },
  ]);
  if (textHit) return matchOf(textHit.entry.id, textHit.source, equipmentList, oneHanded);

  // 2. The same table, over the aliases.
  const aliasHit = firstPhrase(aliasCandidates);
  if (aliasHit) return matchOf(aliasHit.entry.id, aliasHit.source, equipmentList, oneHanded);

  // 3 and 4. Pattern first, then the primary muscle.
  const patterns = listOf(input.movementPattern);
  const muscles = listOf(input.primaryMuscles);
  const context: MatchContext = {
    equipment: new Set<MoveKitEquipment>(equipmentList),
    primary: new Set<MoveKitMuscle>(muscles),
    isolation: patterns.includes('Isolation'),
    bodyweightish: BODYWEIGHT_CONTACT.some((item) => equipmentList.includes(item)),
  };

  for (const pattern of patterns) {
    const animationId = animationForPattern(pattern, context);
    if (animationId) return matchOf(animationId, 'pattern', equipmentList, oneHanded);
  }
  for (const muscle of muscles) {
    const animationId = animationForMuscle(muscle, context);
    if (animationId) return matchOf(animationId, 'muscle', equipmentList, oneHanded);
  }

  // 5. Nothing matched. The ready stance is honest about not knowing the movement.
  return matchOf('idle-stance', 'fallback', equipmentList, oneHanded);
}
