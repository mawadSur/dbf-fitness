import { Image, View, type ImageSourcePropType } from 'react-native';

import { useOptionalTheme } from '../../theme/ThemeProvider';
import { initialsOf, Text } from '../ui';

export const AVATAR_SIZE = { sm: 40, md: 48, lg: 64 } as const;

export type AvatarProps = {
  name: string;
  size?: keyof typeof AVATAR_SIZE;
  /**
   * A bundled photo to show instead of the initials. Only the sole coach has one today — pass
   * `coachPhotoFor(id, soleCoachId)` from `src/features/coaching/coachPhotos`, which is
   * `undefined` for everybody else, so members and other coaches keep their initials.
   */
  photo?: ImageSourcePropType;
};

/**
 * A person's photo or, far more often, their initials on a brand-tinted disc.
 *
 * Two letters from `initialsOf`, the same rule the group roster uses, with a leading honorific
 * dropped: the seeded coaches are "Coach Dana Reyes" and "Coach Marcus Bell", so a first-letter
 * avatar drew "C" for both and the picker's avatars distinguished nobody.
 *
 * With `photo`, the same disc (same size, same hairline border, same soft fill behind it while
 * the image decodes) is clipped to a circle around the image instead. Layout around the avatar
 * therefore never shifts between the two forms.
 *
 * Purely decorative either way — the name it stands for is always spelled out beside it — so it
 * is hidden from screen readers rather than read out as two letters or as "image" (design
 * system §9).
 */
export function Avatar({ name, size = 'md', photo }: AvatarProps) {
  const { colors } = useOptionalTheme();
  const px = AVATAR_SIZE[size];

  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      testID={photo ? 'avatar-photo' : 'avatar-initials'}
      style={{
        width: px,
        height: px,
        borderRadius: px / 2,
        backgroundColor: colors.bgSoft,
        borderWidth: 1,
        borderColor: colors.borderSoft,
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
      }}
    >
      {photo ? (
        <Image
          source={photo}
          testID="avatar-image"
          accessible={false}
          resizeMode="cover"
          style={{ width: '100%', height: '100%', borderRadius: px / 2 }}
        />
      ) : (
        <Text role={size === 'lg' ? 'h2' : 'h3'} tone="secondary">
          {initialsOf(name)}
        </Text>
      )}
    </View>
  );
}
