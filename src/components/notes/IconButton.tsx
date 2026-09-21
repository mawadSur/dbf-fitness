import { Platform } from 'react-native';

import { useOptionalTheme } from '../../theme/ThemeProvider';
import { hitSlopFor, Icon, minTouchTarget, PressableBase, type IconName } from '../ui';

export type IconButtonProps = {
  /** The accessible name — mandatory, because there is no visible text. */
  label: string;
  icon: IconName;
  onPress: () => void;
  disabled?: boolean;
  tone?: 'default' | 'danger';
  testID?: string;
};

/**
 * A square, icon-only control sized to the platform's minimum touch target.
 *
 * The checklist editor's reorder buttons: an arrow is the whole point (a word would double the row's
 * width), so the icon carries the meaning on screen and `label` carries it to a screen reader.
 *
 * Listed under `uiRequests`: `Button` has no icon-only form yet.
 */
export function IconButton({ label, icon, onPress, disabled = false, tone = 'default', testID }: IconButtonProps) {
  const { colors, tokens } = useOptionalTheme();
  const target = minTouchTarget(Platform.OS);

  return (
    <PressableBase
      testID={testID}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      hitSlop={hitSlopFor(target, Platform.OS)}
      android_ripple={{ color: colors.bgSoft, borderless: true }}
      pressFeedback={disabled ? 'none' : 0.6}
      // Layout NEVER goes in a style callback — see `PressableBase`.
      style={{
        width: target,
        height: target,
        borderRadius: tokens.radii.md,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: disabled ? 0.35 : 1,
      }}
    >
      <Icon name={icon} size={20} color={tone === 'danger' ? colors.danger : colors.textSecondary} />
    </PressableBase>
  );
}
