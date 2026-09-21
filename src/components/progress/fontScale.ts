/**
 * When a row of three has to become a column (design system §9).
 *
 * At 130% text a three-across row on a 390pt phone gives each item under 110pt,
 * which is narrower than the words in it — so past this scale the layout gives
 * up the row rather than the copy. One threshold, shared by every progress
 * surface, so the stat tiles and the milestone toast never disagree.
 */
export const STACK_FONT_SCALE = 1.3;

export function shouldStack(fontScale: number): boolean {
  return fontScale >= STACK_FONT_SCALE;
}
