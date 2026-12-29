/**
 * A 2D body map that paints the muscles an exercise works.
 *
 * WHY two silhouettes side by side by default: a muscle is often on the back of
 * the body (Glutes, Hamstrings, Trapezius) while the exercise's other muscles are
 * on the front. Showing one view hides half of the answer, so `view` defaults to
 * `'both'`, and a single view is offered for the narrow places a pair would not
 * fit. Rejected: a rotating 3D model, which the Coach already covers and which
 * cannot be asserted on in a test.
 *
 * WHY colour is never the only signal: a red-and-amber map is unreadable to a
 * colour-blind member if it is the sole cue. So the legend says "Primary" and
 * "Secondary" in words, and the whole map carries ONE accessibility sentence that
 * names every muscle. The individual paths are decorative, so a screen reader
 * reads the sentence once rather than a separate element per shape.
 *
 * WHY the highlight colours come from `muscles.ts`: they are data colours, not
 * theme chrome, and they are checked for contrast on both themes there. Every
 * other colour (the silhouette fill, its outline, the labels) is a theme token.
 */

import { useMemo } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { G, Path } from 'react-native-svg';

import type { MoveKitMuscle } from '../../features/movekit/types';
import {
  MUSCLE_MAP_HEIGHT,
  MUSCLE_MAP_VIEW_BOX,
  MUSCLE_MAP_WIDTH,
  MUSCLE_PRIMARY_COLOR,
  MUSCLE_SECONDARY_COLOR,
  muscleHighlights,
  muscleMapLabel,
  SILHOUETTE_BACK,
  SILHOUETTE_FRONT,
  summarizeMuscles,
  type MuscleView,
} from '../../features/muscleMap/muscles';
import { useOptionalTheme } from '../../theme/ThemeProvider';
import { radii, space } from '../../theme/tokens';
import { svgAccessibilityProps } from '../ui/a11y';
import { Text } from '../ui/Typography';

/** The height the exercise screens give the map, in points. */
const DEFAULT_HEIGHT = 160;

/**
 * Outline weight in viewBox units. The map scales with its height, so this is
 * about 1pt at the default 160pt height and stays proportionate at any other.
 */
const OUTLINE_STROKE = 1.4;

const NO_MUSCLES: readonly MoveKitMuscle[] = [];

const SILHOUETTES: Record<MuscleView, string> = {
  front: SILHOUETTE_FRONT,
  back: SILHOUETTE_BACK,
};

const SIDE_CAPTION: Record<MuscleView, string> = {
  front: 'Front',
  back: 'Back',
};

export type MuscleMapProps = {
  /** Muscles the exercise works hardest. Painted in the primary colour. */
  primary: readonly MoveKitMuscle[];
  /** Muscles that assist. Painted in the secondary colour. A muscle also in `primary` is shown as primary. */
  secondary?: readonly MoveKitMuscle[];
  /** 'both' shows front and back side by side; a single view shows one. */
  view?: 'front' | 'back' | 'both';
  /** Height in points. The width follows the 100 : 220 body proportion. */
  height?: number;
  style?: StyleProp<ViewStyle>;
  testID?: string;
};

/** A swatch and a word, so the colour is never the only thing that says which is which. */
function LegendItem({ color, label }: { color: string; label: string }) {
  return (
    <View style={styles.legendItem}>
      <View style={[styles.swatch, { backgroundColor: color }]} />
      <Text role="labelSm">{label}</Text>
    </View>
  );
}

/** `Chest` -> `chest`, `Lower Back` -> `lower-back`: a stable suffix for a region's testID. */
function slug(muscle: string): string {
  return muscle.toLowerCase().replace(/\s+/g, '-');
}

export function MuscleMap({
  primary,
  secondary = NO_MUSCLES,
  view = 'both',
  height = DEFAULT_HEIGHT,
  style,
  testID = 'muscle-map',
}: MuscleMapProps) {
  const { colors } = useOptionalTheme();
  const highlights = useMemo(() => muscleHighlights({ primary, secondary }), [primary, secondary]);
  const summary = useMemo(() => summarizeMuscles({ primary, secondary }), [primary, secondary]);
  const label = muscleMapLabel(summary);
  const empty = summary.primary.length === 0 && summary.secondary.length === 0;
  const sides: readonly MuscleView[] = view === 'both' ? ['front', 'back'] : [view];
  const width = (height * MUSCLE_MAP_WIDTH) / MUSCLE_MAP_HEIGHT;

  return (
    <View
      testID={testID}
      accessible
      accessibilityRole="image"
      accessibilityLabel={label}
      style={[styles.root, style]}
    >
      <View style={styles.figures}>
        {sides.map((side) => (
          <View key={side} style={styles.figure}>
            <Svg
              testID={`${testID}-${side}`}
              width={width}
              height={height}
              viewBox={MUSCLE_MAP_VIEW_BOX}
              {...svgAccessibilityProps()}
            >
              <Path d={SILHOUETTES[side]} fill={colors.bgSoft} />
              {highlights[side].map((highlight) => (
                <G key={highlight.muscle} testID={`${testID}-${side}-${slug(highlight.muscle)}`}>
                  {highlight.paths.map((d) => (
                    <Path
                      key={d}
                      d={d}
                      fill={highlight.emphasis === 'primary' ? MUSCLE_PRIMARY_COLOR : MUSCLE_SECONDARY_COLOR}
                    />
                  ))}
                </G>
              ))}
              <Path
                d={SILHOUETTES[side]}
                fill="none"
                stroke={colors.borderStrong}
                strokeWidth={OUTLINE_STROKE}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            </Svg>
            <Text role="labelSm" tone="muted">
              {SIDE_CAPTION[side]}
            </Text>
          </View>
        ))}
      </View>

      {empty ? (
        <Text role="bodySm" tone="muted" testID={`${testID}-empty`}>
          No muscles listed
        </Text>
      ) : (
        <View style={styles.legend} testID={`${testID}-legend`}>
          {summary.primary.length > 0 ? (
            <LegendItem color={MUSCLE_PRIMARY_COLOR} label="Primary" />
          ) : null}
          {summary.secondary.length > 0 ? (
            <LegendItem color={MUSCLE_SECONDARY_COLOR} label="Secondary" />
          ) : null}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    alignItems: 'center',
    gap: space.md,
  },
  figures: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: space.xl,
  },
  figure: {
    alignItems: 'center',
    gap: space.xs,
  },
  legend: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: space.lg,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
  },
  swatch: {
    width: 12,
    height: 12,
    borderRadius: radii.pill,
  },
});
