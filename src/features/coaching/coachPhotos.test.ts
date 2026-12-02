import { coachPhotoFor, SOLE_COACH_AVATAR } from './coachPhotos';

describe('coachPhotoFor', () => {
  it('gives the bundled photo to the sole coach', () => {
    expect(SOLE_COACH_AVATAR).toBeTruthy();
    expect(coachPhotoFor('haleem', 'haleem')).toBe(SOLE_COACH_AVATAR);
  });

  it('never gives Haleem\'s face to another coach (e.g. the seed\'s Dana Reyes)', () => {
    expect(coachPhotoFor('dana', 'haleem')).toBeUndefined();
  });

  it('gives nobody a photo in multi-coach mode or before the setting is known', () => {
    expect(coachPhotoFor('haleem', null)).toBeUndefined();
    expect(coachPhotoFor('haleem', undefined)).toBeUndefined();
    expect(coachPhotoFor(null, 'haleem')).toBeUndefined();
    expect(coachPhotoFor(undefined, undefined)).toBeUndefined();
    expect(coachPhotoFor('', '')).toBeUndefined();
  });
});
