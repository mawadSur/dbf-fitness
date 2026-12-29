/**
 * A single-choice segmented switch: 2–4 mutually exclusive views, shown as one
 * pill split into touching segments.
 *
 * WHY NOT JUST A ROW OF `Chip selectionRole="radio"` — a radio group of chips
 * is the right control for "which filters are on", where the options are a flat
 * set the member scans. A segmented control says something different: these
 * options are the SAME content seen different ways, and exactly one is always
 * on. The exercise demo switcher ("3D Coach" / "MoveKit Video" / "Coach Photo")
 * and the camera angles ("3/4" / "Front" / "Side") are both that shape. Giving
 * them a joined track rather than three free-floating pills is what tells a
 * member at a glance that pressing one REPLACES the current view instead of
 * adding to a filter. It also removes a real ambiguity the chip row had: three
 * unselected chips and three selected-one-of-three chips look alike until you
 * find the tick.
 *
 * ONE SELECTION, ALWAYS — `value` is required and there is no "nothing
 * selected" state, which is what separates this from `Chip`. A caller whose
 * options can be empty should not reach for this component.
 *
 * ACCESSIBILITY — the same platform split `Chip` documents at length, for the
 * same reason: react-native-web renders `accessibilityRole="button"` as
 * `role="button"`, and `aria-selected` is NOT allowed on `role="button"`, so
 * browsers drop it and a screen-reader user hears the three options but never
 * which one is current. Web therefore gets `role="tablist"` + `role="tab"` +
 * `aria-selected`, the roles that can carry the state; native keeps
 * `accessibilityRole="button"` + `accessibilityState.selected`, which VoiceOver
 * and TalkBack already announce correctly.
 *
 * Selection is never signalled by colour alone: the chosen segment changes
 * FILL, label colour and weight together, so it survives both themes and a
 * monochrome display.
 */

import { Platform, View, type StyleProp, type ViewStyle } from 'react-native';

import { useOptionalTheme } from '../../theme/ThemeProvider';
import { rippleFor } from '../../theme/tokens';
import { Icon } from './Icon';
import type { IconName } from './icons';
import { PressableBase } from './PressableBase';
import { Text } from './Typography';

/** One step up from `Chip`'s 32pt pill: this is a primary control, not a filter. */
export const SEGMENT_HEIGHT = 36;
/** The track's inset, so a selected segment's fill never touches the border. */
const TRACK_PADDING = 3;

export type SegmentedOption<T extends string> = {
  value: T;
  label: string;
  icon?: IconName;
  /**
   * A view that exists but has nothing to show — "MoveKit Video" for one of the
   * 699 exercises with no licensed clip. It stays VISIBLE and disabled rather
   * than disappearing, so the control does not reflow between exercises and the
   * member can see that the option exists at all.
   */
  disabled?: boolean;
};

export type SegmentedControlProps<T extends string> = {
  options: readonly SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  /** Names the whole group, e.g. "How to view this exercise". */
  accessibilityLabel: string;
  /** Segments share the width equally by default; `false` sizes each to its label. */
  fullWidth?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
};

/**
 * The accessibility props for ONE segment, split by platform.
 *
 * Exported so `SegmentedControl.test.tsx` can assert both platforms without
 * re-rendering under a mocked `Platform.OS` — the same approach
 * `chipAccessibilityProps` takes.
 */
export function segmentAccessibilityProps(
  os: string,
  { label, selected, disabled }: { label: string; selected: boolean; disabled: boolean },
): Record<string, unknown> {
  if (os === 'web') {
    return {
      role: 'tab',
      'aria-selected': selected,
      'aria-disabled': disabled,
      'aria-label': label,
      // Kept as well so native-flavoured assertions still see the state;
      // react-native-web ignores what it cannot map.
      accessibilityState: { selected, disabled },
    };
  }
  return {
    accessibilityRole: 'button' as const,
    accessibilityLabel: label,
    accessibilityState: { selected, disabled },
  };
}

/** The group container's props, likewise split. */
export function segmentGroupAccessibilityProps(
  os: string,
  { label }: { label: string },
): Record<string, unknown> {
  if (os === 'web') {
    return { role: 'tablist', 'aria-label': label };
  }
  return { accessibilityRole: 'tablist' as const, accessibilityLabel: label };
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  accessibilityLabel,
  fullWidth = true,
  style,
  testID,
}: SegmentedControlProps<T>) {
  const { colors, tokens } = useOptionalTheme();

  return (
    <View
      testID={testID}
      {...segmentGroupAccessibilityProps(Platform.OS, { label: accessibilityLabel })}
      style={[
        {
          flexDirection: 'row',
          alignSelf: fullWidth ? 'stretch' : 'flex-start',
          padding: TRACK_PADDING,
          gap: TRACK_PADDING,
          borderRadius: tokens.radii.pill,
          borderWidth: 1,
          borderColor: colors.borderSoft,
          backgroundColor: colors.bgSoft,
        },
        style,
      ]}
    >
      {options.map((option) => {
        const selected = option.value === value;
        const disabled = option.disabled === true;

        // A disabled segment takes the disabled PAIR rather than a blanket
        // alpha, for the reason `Button` and `Chip` both document: fading the
        // whole segment would leave a disabled-but-selected one looking like a
        // merely paler selected one.
        const fg = disabled ? colors.disabledFg : selected ? colors.onCta : colors.textSecondary;
        const background = disabled ? colors.disabledBg : selected ? colors.cta : 'transparent';

        return (
          <PressableBase
            key={option.value}
            testID={testID ? `${testID}-${option.value}` : undefined}
            onPress={disabled || selected ? undefined : () => onChange(option.value)}
            disabled={disabled}
            {...segmentAccessibilityProps(Platform.OS, {
              label: option.label,
              selected,
              disabled,
            })}
            android_ripple={disabled ? undefined : { color: rippleFor(fg) }}
            pressFeedback={disabled || selected ? 'none' : 'ds'}
            // Layout NEVER goes in a style callback — see `PressableBase`.
            style={{
              flex: fullWidth ? 1 : 0,
              minHeight: SEGMENT_HEIGHT - TRACK_PADDING * 2,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
              paddingHorizontal: 12,
              borderRadius: tokens.radii.pill,
              backgroundColor: background,
            }}
          >
            {option.icon ? <Icon name={option.icon} size={16} color={fg} /> : null}
            <Text
              // The selected label is SEMIBOLD and the others are regular, so
              // the choice reads without relying on the fill colour.
              role={selected ? 'labelSm' : 'bodySmMedium'}
              color={fg}
              numberOfLines={1}
            >
              {option.label}
            </Text>
          </PressableBase>
        );
      })}
    </View>
  );
}
