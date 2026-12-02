import {
  EXERCISE_PHOTO_COACH,
  EXERCISE_PHOTO_KEYS,
  EXERCISE_PHOTOS,
  exercisePhotoFor,
  exercisePhotoLabel,
  hasExercisePhoto,
} from './photos';
import { isPictogramKey, pictograms, PICTOGRAM_KEYS, type PictogramKey } from './pictograms';
import { resolveExerciseImageKey } from './resolve';

const PHOTO_KEYS: PictogramKey[] = [
  'bodyweight-squat',
  'burpee',
  'high-knees',
  'jumping-jack',
  'mountain-climber',
  'plank',
  'push-up',
  'walking-lunge',
];
const DRAWING_ONLY_KEYS: PictogramKey[] = [
  'cardio',
  'strength',
  'core',
  'mobility',
  'default',
];

describe('the photo table', () => {
  it('has exactly the eight photographed exercises', () => {
    expect([...EXERCISE_PHOTO_KEYS].sort()).toEqual([...PHOTO_KEYS].sort());
  });

  it('only uses keys the pictogram registry knows', () => {
    for (const key of EXERCISE_PHOTO_KEYS) expect(isPictogramKey(key)).toBe(true);
  });

  it('leaves every other registry key to the drawing', () => {
    // The two lists together are the whole registry, so a new pictogram key
    // has to be placed on one side or the other deliberately.
    expect([...PHOTO_KEYS, ...DRAWING_ONLY_KEYS].sort()).toEqual([...PICTOGRAM_KEYS].sort());
  });
});

describe('exercisePhotoFor', () => {
  it.each(PHOTO_KEYS)('%s has a bundled photo', (key) => {
    expect(hasExercisePhoto(key)).toBe(true);
    const photo = exercisePhotoFor(key);
    expect(photo).not.toBeNull();
    expect(photo).toBe(EXERCISE_PHOTOS[key as keyof typeof EXERCISE_PHOTOS]);
  });

  it.each(DRAWING_ONLY_KEYS)('%s has no photo, so it keeps its drawing', (key) => {
    expect(hasExercisePhoto(key)).toBe(false);
    expect(exercisePhotoFor(key)).toBeNull();
  });

  it('does not treat inherited object keys as photos', () => {
    expect(hasExercisePhoto('toString' as PictogramKey)).toBe(false);
    expect(exercisePhotoFor('constructor' as PictogramKey)).toBeNull();
  });
});

describe('photo lookup runs on the RESOLVED key', () => {
  it.each([
    ['Push-Ups', 'push-up'],
    ['3 x slow incline push ups', 'push-up'],
    ['Mountain climbing', 'mountain-climber'],
    ['Mountain Climbers', 'mountain-climber'],
    ['Plank Hold', 'plank'],
    ['High Knees', 'high-knees'],
    ['Bodyweight Squats', 'bodyweight-squat'],
    ['Burpees', 'burpee'],
    ['Walking Lunges', 'walking-lunge'],
  ] as const)('the free-text name %p reaches the %s photo', (name, key) => {
    const resolved = resolveExerciseImageKey({ name });
    expect(resolved).toBe(key);
    expect(exercisePhotoFor(resolved)).toBe(EXERCISE_PHOTOS[key]);
  });

  it.each(['Sled push', 'Dumbbell Shoulder Press', 'Coach special', ''])(
    'the name %p resolves to a drawing-only key',
    (name) => {
      expect(exercisePhotoFor(resolveExerciseImageKey({ name }))).toBeNull();
    },
  );

  it('a stored image_key reaches its photo whatever the name says', () => {
    const resolved = resolveExerciseImageKey({ imageKey: 'plank', name: 'Coach special' });
    expect(exercisePhotoFor(resolved)).toBe(EXERCISE_PHOTOS.plank);
  });

  it('a stored drawing-only key wins over a name that has a photo', () => {
    // The coach chose the strength drawing on purpose; the name must not
    // smuggle the push-up photo back in.
    const resolved = resolveExerciseImageKey({ imageKey: 'strength', name: 'Push-ups' });
    expect(exercisePhotoFor(resolved)).toBeNull();
  });

  it('every exercise in the seeded starter plan shows a photo, not a drawing', () => {
    // supabase/seed.sql + 20261201100100_sole_coach_provisioning.sql: the plan every new member
    // of Coach Haleem lands on. A drawing in the middle of his photos reads as a missing asset.
    for (const imageKey of ['high-knees', 'burpee', 'mountain-climber', 'bodyweight-squat', 'walking-lunge', 'plank', 'push-up']) {
      expect(exercisePhotoFor(resolveExerciseImageKey({ imageKey, name: '' }))).not.toBeNull();
    }
  });

  it('an unknown stored key falls through to the name, and so to its photo', () => {
    const resolved = resolveExerciseImageKey({ imageKey: 'not-a-key', name: 'Plank' });
    expect(exercisePhotoFor(resolved)).toBe(EXERCISE_PHOTOS.plank);
  });
});

describe('exercisePhotoLabel', () => {
  it.each(PHOTO_KEYS)('names the coach and describes the %s movement', (key) => {
    const label = exercisePhotoLabel(key);
    expect(label).toBe(
      `Photo: ${EXERCISE_PHOTO_COACH} demonstrating the ${pictograms[key].label.toLowerCase()}. ${pictograms[key].alt}`,
    );
    expect(label.startsWith('Photo: Coach Haleem demonstrating')).toBe(true);
  });
});
