import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

import { exercisePhotos, getExercisePhotos } from './photos';
import { isPictogramKey, pictograms, type PictogramKey } from './pictograms';

const ASSET_DIR = join(__dirname, '../../../assets/exercises');

/** Budgets that keep 25-odd photos from bloating the store binary. */
const MAX_HERO_BYTES = 120 * 1024;
const MAX_THUMB_BYTES = 24 * 1024;

const registered = Object.entries(exercisePhotos) as [
  PictogramKey,
  NonNullable<(typeof exercisePhotos)[PictogramKey]>,
][];

describe('the photo registry', () => {
  it('only names real pictogram keys', () => {
    for (const [key] of registered) {
      expect(isPictogramKey(key)).toBe(true);
    }
  });

  it.each(registered)('%s has exactly one photo per drawn frame', (key, frames) => {
    // The alt sentence, the step numbers and the thumbnail's key frame all come
    // from the pictogram, so the two sequences must line up frame for frame.
    expect(frames).toHaveLength(pictograms[key].frames.length);
  });

  it.each(registered)('%s gives every frame a hero and a thumb', (_key, frames) => {
    for (const frame of frames) {
      expect(frame.hero).toBeTruthy();
      expect(frame.thumb).toBeTruthy();
    }
  });

  it('returns nothing for a key without photos', () => {
    const unphotographed = (Object.keys(pictograms) as PictogramKey[]).find(
      (key) => !(key in exercisePhotos),
    );
    if (unphotographed) expect(getExercisePhotos(unphotographed)).toBeUndefined();
  });
});

describe('the shipped photo assets', () => {
  const files = readdirSync(ASSET_DIR).filter((file) => file.endsWith('.webp'));

  it('has a hero and a thumb file for every registered frame, and nothing else', () => {
    const expected = registered.flatMap(([key, frames]) =>
      frames.flatMap((_frame, index) => [`${key}-${index}.webp`, `${key}-${index}-thumb.webp`]),
    );
    expect([...files].sort()).toEqual([...expected].sort());
  });

  it.each(files)('%s stays inside its size budget', (file) => {
    const bytes = statSync(join(ASSET_DIR, file)).size;
    expect(bytes).toBeGreaterThan(0);
    expect(bytes).toBeLessThanOrEqual(
      file.endsWith('-thumb.webp') ? MAX_THUMB_BYTES : MAX_HERO_BYTES,
    );
  });
});
