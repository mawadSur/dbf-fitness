import { screen } from '@testing-library/react-native';

import type { MoveKitMuscle } from '../../features/movekit/types';
import { MUSCLE_PRIMARY_COLOR, MUSCLE_SECONDARY_COLOR, pathsFor } from '../../features/muscleMap/muscles';
import type { ThemeName } from '../../theme/tokens';
import {
  BOTH_THEMES,
  colorsFor,
  hostNodes,
  INCLUDING_HIDDEN,
  renderInTheme,
  svgFills,
  svgStrokes,
} from '../ui/testing';
import { MuscleMap } from './MuscleMap';

/*
 * RNTL keeps one render per test (see Icon.test.tsx), so every test below does
 * exactly ONE render and checks everything it needs from that single tree.
 */

const hex = (value: string) => value.toUpperCase();

/**
 * The distinct fills painted for one muscle on one side, as uppercase hex. The
 * group node itself carries react-native-svg's default black, which is not a
 * paint the muscle has, so it is left out, as in ExercisePictogram.test.tsx.
 */
function fillsOf(testID: string): string[] {
  const fills = svgFills(screen.getByTestId(testID, INCLUDING_HIDDEN))
    .filter((fill): fill is string => typeof fill === 'string')
    .map(hex);
  return [...new Set(fills)].filter((fill) => fill !== '#000000');
}

describe('MuscleMap', () => {
  it.each(BOTH_THEMES)('renders in %s mode, drawing the theme silhouette and outline', async (scheme: ThemeName) => {
    const colors = colorsFor(scheme);
    await renderInTheme(
      <MuscleMap primary={['Chest']} secondary={['Triceps']} />,
      scheme,
    );
    const front = screen.getByTestId('muscle-map-front', INCLUDING_HIDDEN);
    const back = screen.getByTestId('muscle-map-back', INCLUDING_HIDDEN);

    // The silhouette fill and the outline are theme tokens, never hard-coded.
    expect(svgFills(front).map((fill) => fill && hex(fill))).toContain(hex(colors.bgSoft));
    expect(svgStrokes(front).map((stroke) => stroke && hex(stroke))).toContain(hex(colors.borderStrong));
    expect(svgStrokes(back).map((stroke) => stroke && hex(stroke))).toContain(hex(colors.borderStrong));
  });

  it('shows the front and the back silhouettes side by side by default', async () => {
    await renderInTheme(<MuscleMap primary={['Chest']} />);
    expect(screen.getByTestId('muscle-map-front', INCLUDING_HIDDEN)).toBeTruthy();
    expect(screen.getByTestId('muscle-map-back', INCLUDING_HIDDEN)).toBeTruthy();
  });

  it('shows only the front silhouette for view="front"', async () => {
    await renderInTheme(<MuscleMap primary={['Chest']} view="front" />);
    expect(screen.getByTestId('muscle-map-front', INCLUDING_HIDDEN)).toBeTruthy();
    expect(screen.queryByTestId('muscle-map-back', INCLUDING_HIDDEN)).toBeNull();
  });

  it('shows only the back silhouette for view="back"', async () => {
    await renderInTheme(<MuscleMap primary={['Glutes']} view="back" />);
    expect(screen.getByTestId('muscle-map-back', INCLUDING_HIDDEN)).toBeTruthy();
    expect(screen.queryByTestId('muscle-map-front', INCLUDING_HIDDEN)).toBeNull();
  });

  it('scales the silhouettes to the requested height, keeping the body proportion', async () => {
    await renderInTheme(<MuscleMap primary={['Chest']} view="front" height={220} />);
    const svg = screen.getByTestId('muscle-map-front', INCLUDING_HIDDEN);
    expect(svg.props.height).toBe(220);
    expect(svg.props.width).toBe(100);
  });

  it('paints primary muscles in the primary red and secondary muscles in the secondary colour', async () => {
    await renderInTheme(<MuscleMap primary={['Chest']} secondary={['Triceps']} />);
    expect(MUSCLE_PRIMARY_COLOR).not.toBe(MUSCLE_SECONDARY_COLOR);
    expect(fillsOf('muscle-map-front-chest')).toEqual([hex(MUSCLE_PRIMARY_COLOR)]);
    expect(fillsOf('muscle-map-back-triceps')).toEqual([hex(MUSCLE_SECONDARY_COLOR)]);
  });

  it('paints a muscle listed as both primary and secondary only in the primary colour', async () => {
    await renderInTheme(<MuscleMap primary={['Shoulders']} secondary={['Shoulders']} />);
    expect(fillsOf('muscle-map-front-shoulders')).toEqual([hex(MUSCLE_PRIMARY_COLOR)]);
    expect(fillsOf('muscle-map-back-shoulders')).toEqual([hex(MUSCLE_PRIMARY_COLOR)]);
  });

  it('draws nothing for a back-only muscle on the front, but still names it', async () => {
    await renderInTheme(<MuscleMap primary={['Glutes']} view="front" />);
    expect(screen.queryByTestId('muscle-map-front-glutes', INCLUDING_HIDDEN)).toBeNull();
    expect(screen.getByTestId('muscle-map', INCLUDING_HIDDEN).props.accessibilityLabel).toBe(
      'Muscle map. Primary: Glutes.',
    );
  });

  it('gives the whole map one accessibility label that names the muscles in words', async () => {
    await renderInTheme(<MuscleMap primary={['Chest']} secondary={['Triceps', 'Shoulders']} />);
    const map = screen.getByTestId('muscle-map');
    expect(map.props.accessibilityLabel).toBe(
      'Muscle map. Primary: Chest. Secondary: Shoulders, Triceps.',
    );
    expect(map.props.accessible).toBe(true);
    expect(map.props.accessibilityRole).toBe('image');
  });

  it('keeps the individual silhouettes decorative', async () => {
    await renderInTheme(<MuscleMap primary={['Chest']} />);
    const front = screen.getByTestId('muscle-map-front', INCLUDING_HIDDEN);
    expect(front.props.accessibilityElementsHidden).toBe(true);
    expect(front.props.importantForAccessibility).toBe('no-hide-descendants');
  });

  it('shows a Primary and a Secondary legend entry in words, not colour alone', async () => {
    await renderInTheme(<MuscleMap primary={['Chest']} secondary={['Triceps']} />);
    expect(screen.getByText('Primary')).toBeTruthy();
    expect(screen.getByText('Secondary')).toBeTruthy();
  });

  it('names only Secondary in the legend when there is no primary muscle', async () => {
    await renderInTheme(<MuscleMap primary={[]} secondary={['Triceps']} />);
    expect(screen.getByText('Secondary')).toBeTruthy();
    expect(screen.queryByText('Primary')).toBeNull();
  });

  it('draws the silhouette outline with a visible stroke width', async () => {
    await renderInTheme(<MuscleMap primary={['Chest']} view="front" />);
    const front = screen.getByTestId('muscle-map-front', INCLUDING_HIDDEN);
    const widths = hostNodes(front)
      .map((node) => node.props?.strokeWidth)
      .filter((width): width is number => typeof width === 'number');
    expect(widths.length).toBeGreaterThan(0);
    expect(Math.min(...widths)).toBeGreaterThan(0);
  });

  it('draws only the silhouette and says so when no muscles are given', async () => {
    await renderInTheme(<MuscleMap primary={[]} />);
    expect(screen.getByTestId('muscle-map', INCLUDING_HIDDEN).props.accessibilityLabel).toBe(
      'Muscle map. No muscles listed.',
    );
    expect(screen.getByText('No muscles listed')).toBeTruthy();
    expect(screen.queryByTestId('muscle-map-legend')).toBeNull();
    // No muscle group is drawn, so no highlight colour appears anywhere.
    const front = screen.getByTestId('muscle-map-front', INCLUDING_HIDDEN);
    const allFills = svgFills(front).map((fill) => fill && hex(fill));
    expect(allFills).not.toContain(hex(MUSCLE_PRIMARY_COLOR));
    expect(allFills).not.toContain(hex(MUSCLE_SECONDARY_COLOR));
    expect(screen.queryByTestId('muscle-map-front-chest', INCLUDING_HIDDEN)).toBeNull();
  });

  it('draws every region path a muscle owns, one shape per path', async () => {
    const muscle: MoveKitMuscle = 'Core';
    await renderInTheme(<MuscleMap primary={[muscle]} view="front" />);
    const group = screen.getByTestId('muscle-map-front-core', INCLUDING_HIDDEN);
    const drawn = new Set(
      hostNodes(group)
        .map((node) => node.props?.d)
        .filter((d): d is string => typeof d === 'string'),
    );
    expect(drawn).toEqual(new Set(pathsFor(muscle, 'front')));
    expect(fillsOf('muscle-map-front-core')).toEqual([hex(MUSCLE_PRIMARY_COLOR)]);
  });
});
