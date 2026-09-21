import { shouldStackControls, STACK_FONT_SCALE } from './controlBarLayout';

describe('shouldStackControls', () => {
  it('keeps three controls in a row at default and mildly enlarged text', () => {
    expect(shouldStackControls(1)).toBe(false);
    expect(shouldStackControls(1.15)).toBe(false);
    expect(shouldStackControls(STACK_FONT_SCALE - 0.01)).toBe(false);
  });

  it('stacks from 130% upwards, including the 200% ceiling', () => {
    expect(shouldStackControls(STACK_FONT_SCALE)).toBe(true);
    expect(shouldStackControls(1.5)).toBe(true);
    expect(shouldStackControls(2)).toBe(true);
  });

  it('treats a missing or nonsense scale as the default row', () => {
    expect(shouldStackControls(Number.NaN)).toBe(false);
    expect(shouldStackControls(Number.POSITIVE_INFINITY)).toBe(false);
  });
});
