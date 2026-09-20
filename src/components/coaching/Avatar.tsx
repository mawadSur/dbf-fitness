import { View } from 'react-native';

import { useOptionalTheme } from '../../theme/ThemeProvider';
import { Text } from '../ui';
import { initialOf } from './coachCardState';

export const AVATAR_SIZE = { sm: 40, md: 48, lg: 64 } as const;

export type AvatarProps = {
  name: string;
  size?: keyof typeof AVATAR_SIZE;
};

/**
 * A person's first initial on a brand-tinted disc.
 *
 * Purely decorative — the name it stands for is always spelled out beside it — so it is hidden
 * from screen readers rather than read out as a lone letter (design system §9).
 *
 * Local to this stream; a shared avatar is a `uiRequests` candidate.
 */
export function Avatar({ name, size = 'md' }: AvatarProps) {
  const { colors } = useOptionalTheme();
  const px = AVATAR_SIZE[size];

  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{
        width: px,
        height: px,
        borderRadius: px / 2,
        backgroundColor: colors.bgSoft,
        borderWidth: 1,
        borderColor: colors.borderSoft,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Text role={size === 'lg' ? 'h2' : 'h3'} tone="secondary">
        {initialOf(name)}
      </Text>
    </View>
  );
}
