import { computeContentWidth, computeTileLayout, MAX_SINGLE_TILE_HEIGHT } from './tileLayout';

describe('computeTileLayout', () => {
  it('bounds a single tile to 40% of the window on a phone (390x844 -> 320 cap)', () => {
    const l = computeTileLayout({ count: 1, availableWidth: 358, windowHeight: 844 });
    expect(l.columns).toBe(1);
    expect(l.tileWidth).toBe(358);
    expect(l.tileHeight).toBe(201); // 16:9 of 358, below both caps
  });

  it('caps a single tile at 40% of a short window (360x640 -> 256)', () => {
    const l = computeTileLayout({ count: 1, availableWidth: 700, windowHeight: 640 });
    expect(l.tileHeight).toBe(256);
    expect(l.tileWidth).toBe(455); // keeps 16:9, not the full row
  });

  it('never exceeds 320pt on tall/wide screens (1280x900)', () => {
    const l = wideLayout();
    expect(l.tileHeight).toBeLessThanOrEqual(320);
    expect(l.tileWidth).toBeLessThanOrEqual(l.tileHeight * (16 / 9) + 1);
  });

  it('uses two columns for 2-4 participants', () => {
    for (const count of [2, 3, 4]) {
      const l = computeTileLayout({ count, availableWidth: 358, windowHeight: 844 });
      expect(l.columns).toBe(2);
      expect(l.tileWidth * 2 + 8).toBeLessThanOrEqual(358);
    }
  });

  it('uses three columns for 5+ only when wide', () => {
    expect(computeTileLayout({ count: 6, availableWidth: 358, windowHeight: 844 }).columns).toBe(2);
    expect(computeTileLayout({ count: 6, availableWidth: 688, windowHeight: 900 }).columns).toBe(3);
  });

  it('survives a zero width', () => {
    const l = computeTileLayout({ count: 1, availableWidth: 0, windowHeight: 800 });
    expect(l.tileHeight).toBeGreaterThan(0);
  });
});

function wideLayout() {
  return computeTileLayout({ count: 1, availableWidth: 688, windowHeight: 900 });
}

describe('computeContentWidth', () => {
  it('is the window minus both gutters on a phone', () => {
    expect(computeContentWidth(390, 640, 16)).toBe(358);
    expect(computeContentWidth(360, 640, 16)).toBe(328);
  });
  it('takes the gutter off INSIDE the capped column, as the border-box shell does', () => {
    expect(computeContentWidth(1280, 720, 16)).toBe(688);
    // iPad portrait (820 / 1024pt): 640 column, 24pt gutters.
    expect(computeContentWidth(820, 640, 24)).toBe(592);
    expect(computeContentWidth(1024, 640, 24)).toBe(592);
  });
  it('never goes negative', () => {
    expect(computeContentWidth(20, 640, 16)).toBe(0);
  });
});

/*
 * iPad portrait. The shell's column is 592pt (640 minus two 24pt gutters) and
 * the stage pays 8pt padding each side, so the grid gets 576pt on both the
 * 11-inch (820x1180) and 13-inch (1024x1366) iPads.
 */
describe.each([
  { device: '11-inch iPad', width: 820, height: 1180 },
  { device: '13-inch iPad', width: 1024, height: 1366 },
])('computeTileLayout on an $device ($width x $height)', ({ width, height }) => {
  const stage = computeContentWidth(width, 640, 24) - 16;
  const layoutFor = (count: number) => computeTileLayout({ count, availableWidth: stage, windowHeight: height });
  const rowWidth = (l: ReturnType<typeof layoutFor>) => l.tileWidth * l.columns + 8 * (l.columns - 1);

  it('keeps a lone tile 16:9 and no taller than 320pt', () => {
    const l = layoutFor(1);
    expect(l.tileHeight).toBe(MAX_SINGLE_TILE_HEIGHT);
    expect(l.tileWidth).toBeLessThanOrEqual(stage);
    expect(l.tileWidth).toBeLessThanOrEqual(Math.ceil(l.tileHeight * (16 / 9)));
  });

  it('fits two columns of 2-4 participants in the row instead of wrapping', () => {
    for (const count of [2, 3, 4]) {
      const l = layoutFor(count);
      expect(l.columns).toBe(2);
      expect(rowWidth(l)).toBeLessThanOrEqual(stage);
    }
  });

  it('uses three columns for 5+ participants, all inside the row', () => {
    for (const count of [5, 6, 9]) {
      const l = layoutFor(count);
      expect(l.columns).toBe(3);
      expect(rowWidth(l)).toBeLessThanOrEqual(stage);
      expect(l.tileHeight).toBeLessThanOrEqual(MAX_SINGLE_TILE_HEIGHT);
    }
  });

  it('never grows a tile past the content column, whatever the window', () => {
    for (const count of [1, 2, 6]) expect(layoutFor(count).tileWidth).toBeLessThanOrEqual(576);
  });
});
