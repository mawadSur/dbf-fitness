import { render, screen } from '@testing-library/react-native';

import { SOLE_COACH_AVATAR } from '../../features/coaching/coachPhotos';
import { INCLUDING_HIDDEN } from '../ui/testing';
import { Avatar, AVATAR_SIZE } from './Avatar';

describe('Avatar', () => {
  it('draws initials when there is no photo', async () => {
    await render(<Avatar name="Coach Dana Reyes" />);
    expect(screen.getByTestId('avatar-initials', INCLUDING_HIDDEN)).toBeTruthy();
    expect(screen.getByText('DR', INCLUDING_HIDDEN)).toBeTruthy();
    expect(screen.queryByTestId('avatar-image', INCLUDING_HIDDEN)).toBeNull();
  });

  it('draws the photo, clipped to the same circle, instead of the initials', async () => {
    await render(<Avatar name="Coach Haleem" size="lg" photo={SOLE_COACH_AVATAR} />);
    const disc = screen.getByTestId('avatar-photo', INCLUDING_HIDDEN);
    expect(disc.props.style).toMatchObject({
      width: AVATAR_SIZE.lg,
      height: AVATAR_SIZE.lg,
      borderRadius: AVATAR_SIZE.lg / 2,
      overflow: 'hidden',
    });
    expect(screen.getByTestId('avatar-image', INCLUDING_HIDDEN).props.source).toBe(SOLE_COACH_AVATAR);
    expect(screen.queryByText('CH', INCLUDING_HIDDEN)).toBeNull();
  });

  it('stays decorative: hidden from screen readers either way', async () => {
    await render(<Avatar name="Coach Haleem" photo={SOLE_COACH_AVATAR} />);
    expect(screen.queryByTestId('avatar-photo')).toBeNull();
    const disc = screen.getByTestId('avatar-photo', INCLUDING_HIDDEN);
    expect(disc.props.accessibilityElementsHidden).toBe(true);
    expect(disc.props.importantForAccessibility).toBe('no-hide-descendants');
  });
});
