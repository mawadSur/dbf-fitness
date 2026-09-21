/**
 * The font scale at which a row of three labelled controls stops fitting side by
 * side on a 360pt phone and has to stack (design system §9 / stage-2 rule 4).
 */
export const STACK_FONT_SCALE = 1.3;

/** True when a 3-up control row must become a column because the text grew. */
export function shouldStackControls(fontScale: number): boolean {
  if (!Number.isFinite(fontScale)) return false;
  return fontScale >= STACK_FONT_SCALE;
}
