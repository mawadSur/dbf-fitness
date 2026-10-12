export const MAX_SINGLE_TILE_HEIGHT = 320;
export const SINGLE_TILE_MAX_WINDOW_FRACTION = 0.4;
/**
 * Row width from which 5+ participants get three columns. An iPad's stage (592pt column minus the
 * stage's own 16pt) is 576pt: at the old 600 threshold it fell back to two columns and a six-person
 * call became three rows of 159pt tiles; three columns keep it to two rows of 104pt tiles, the
 * attendee list stays on screen, and each tile is still wider than a phone's two-column tile.
 */
export const THREE_COLUMN_MIN_WIDTH = 540;
const ASPECT = 16 / 9;

export type TileLayout = { columns: number; tileWidth: number; tileHeight: number };

/**
 * Sizes participant tiles so the attendee list and controls stay on screen. A single tile is a
 * 16:9 box no taller than min(40% of the window, 320pt); 2-4 participants use two columns; more
 * use three columns only when there is room for them (THREE_COLUMN_MIN_WIDTH). Every tile is
 * capped by the same height limit, so a tablet's wider column never grows tiles past 320pt tall.
 */
export function computeTileLayout(input: {
  count: number;
  availableWidth: number;
  windowHeight: number;
  gap?: number;
}): TileLayout {
  const gap = input.gap ?? 8;
  const available = Math.max(0, Math.floor(input.availableWidth));
  const maxHeight = Math.min(MAX_SINGLE_TILE_HEIGHT, input.windowHeight * SINGLE_TILE_MAX_WINDOW_FRACTION);

  if (input.count <= 1) {
    // Width-limited (phones): fill the row. Height-limited (short or wide windows): keep 16:9
    // instead of stretching across the whole row.
    if (available / ASPECT <= maxHeight) {
      return { columns: 1, tileWidth: available, tileHeight: Math.max(1, Math.floor(available / ASPECT)) };
    }
    const tileHeight = Math.max(1, Math.floor(maxHeight));
    return { columns: 1, tileWidth: Math.min(available, Math.floor(tileHeight * ASPECT)), tileHeight };
  }

  const columns = input.count > 4 && available >= THREE_COLUMN_MIN_WIDTH ? 3 : 2;
  const tileWidth = Math.max(1, Math.floor((available - gap * (columns - 1)) / columns));
  const tileHeight = Math.max(1, Math.floor(Math.min(tileWidth / ASPECT, maxHeight)));
  return { columns, tileWidth, tileHeight };
}

/**
 * Width available to tiles inside `ScreenShell`: the column is capped at `maxContentWidth` WITH the
 * side padding inside it (Yoga boxes are border-box), so the padding comes off AFTER the cap. On an
 * 820pt or 1024pt iPad that is 640 - 2x24 = 592, not 640; sizing tiles for 640 made two 316pt tiles
 * (plus the gap) overflow a 592pt row, so a two-person call wrapped into one tile per row.
 */
export function computeContentWidth(windowWidth: number, maxContentWidth: number, sidePadding: number): number {
  return Math.max(0, Math.min(windowWidth, maxContentWidth) - sidePadding * 2);
}
