import { fireEvent, screen } from '@testing-library/react-native';
import type { ComponentProps } from 'react';

import {
  SEGMENT_HEIGHT,
  SegmentedControl,
  segmentAccessibilityProps,
  segmentGroupAccessibilityProps,
} from './SegmentedControl';
import { BOTH_THEMES, colorsFor, INCLUDING_HIDDEN, pressableStyle, renderInTheme } from './testing';

type View3D = 'coach3d' | 'video' | 'photo';

const OPTIONS = [
  { value: 'coach3d' as const, label: '3D Coach' },
  { value: 'video' as const, label: 'MoveKit Video' },
  { value: 'photo' as const, label: 'Coach Photo' },
];

async function setup(
  overrides: Partial<ComponentProps<typeof SegmentedControl<View3D>>> = {},
  scheme: 'light' | 'dark' = 'light',
) {
  const onChange = jest.fn();
  await renderInTheme(
    <SegmentedControl<View3D>
      options={OPTIONS}
      value="coach3d"
      onChange={onChange}
      accessibilityLabel="How to view this exercise"
      testID="seg"
      {...overrides}
    />,
    scheme,
  );
  return { onChange };
}

describe('SegmentedControl', () => {
  it('renders one segment per option', async () => {
    await setup();
    for (const option of OPTIONS) {
      expect(screen.getByTestId(`seg-${option.value}`)).toBeTruthy();
    }
  });

  it('reports the selected segment to assistive tech', async () => {
    await setup();
    expect(screen.getByTestId('seg-coach3d').props.accessibilityState).toMatchObject({
      selected: true,
      disabled: false,
    });
    expect(screen.getByTestId('seg-video').props.accessibilityState).toMatchObject({
      selected: false,
    });
  });

  it('names the group so the three options are not announced loose', async () => {
    await setup();
    expect(screen.getByTestId('seg').props.accessibilityLabel).toBe('How to view this exercise');
  });

  it('calls onChange for a segment that is not already selected', async () => {
    const { onChange } = await setup();
    await fireEvent.press(screen.getByTestId('seg-video'));
    expect(onChange).toHaveBeenCalledWith('video');
  });

  it('does not re-fire for the segment that is already selected', async () => {
    const { onChange } = await setup();
    await fireEvent.press(screen.getByTestId('seg-coach3d'));
    expect(onChange).not.toHaveBeenCalled();
  });

  it('ignores a press on a disabled segment', async () => {
    const { onChange } = await setup({
      options: [OPTIONS[0], { ...OPTIONS[1], disabled: true }, OPTIONS[2]],
    });
    const segment = screen.getByTestId('seg-video');
    expect(segment.props.accessibilityState).toMatchObject({ disabled: true });
    await fireEvent.press(segment);
    expect(onChange).not.toHaveBeenCalled();
  });

  it('keeps a disabled segment visible, so the control does not reflow between exercises', async () => {
    await setup({ options: [OPTIONS[0], { ...OPTIONS[1], disabled: true }, OPTIONS[2]] });
    // All three still mounted: a MoveKit clip the member does not own is shown
    // as unavailable rather than silently removed.
    expect(screen.getAllByRole('button')).toHaveLength(3);
  });

  it.each(BOTH_THEMES)('fills the selected segment with the cta colour in %s', async (scheme) => {
    await setup({}, scheme);
    expect(pressableStyle(screen.getByTestId('seg-coach3d')).backgroundColor).toBe(
      colorsFor(scheme).cta,
    );
  });

  it.each(BOTH_THEMES)('leaves unselected segments transparent in %s', async (scheme) => {
    await setup({}, scheme);
    expect(pressableStyle(screen.getByTestId('seg-video')).backgroundColor).toBe('transparent');
  });

  it.each(BOTH_THEMES)(
    'takes the disabled PAIR rather than fading the segment in %s',
    async (scheme) => {
      await setup({ options: [OPTIONS[0], { ...OPTIONS[1], disabled: true }, OPTIONS[2]] }, scheme);
      const style = pressableStyle(screen.getByTestId('seg-video'));
      expect(style.backgroundColor).toBe(colorsFor(scheme).disabledBg);
      // No blanket alpha: a disabled segment must not read as a paler selected one.
      expect(style.opacity).toBeUndefined();
    },
  );

  it('carries its box styles on its own host node, not only on a child', async () => {
    await setup();
    // The Android bug `PressableBase` exists to stop: layout written inside a
    // style CALLBACK is dropped, so these keys have to be on the node itself.
    const style = pressableStyle(screen.getByTestId('seg-coach3d'));
    expect(style.flexDirection).toBe('row');
    expect(style.alignItems).toBe('center');
    expect(style.minHeight).toBe(SEGMENT_HEIGHT - 6);
  });

  it('renders an icon when an option asks for one', async () => {
    await setup({ options: [{ ...OPTIONS[0], icon: 'play' }, OPTIONS[1], OPTIONS[2]] });
    expect(screen.getByTestId('icon-play', INCLUDING_HIDDEN)).toBeTruthy();
  });

  it('sizes segments to their labels when fullWidth is off', async () => {
    await setup({ fullWidth: false });
    expect(pressableStyle(screen.getByTestId('seg-coach3d')).flex).toBe(0);
    expect(pressableStyle(screen.getByTestId('seg')).alignSelf).toBe('flex-start');
  });

  it('stretches the track when fullWidth is on', async () => {
    await setup();
    expect(pressableStyle(screen.getByTestId('seg-coach3d')).flex).toBe(1);
    expect(pressableStyle(screen.getByTestId('seg')).alignSelf).toBe('stretch');
  });

  it('is one step above a filter chip, so it reads as a primary control', () => {
    expect(SEGMENT_HEIGHT).toBe(36);
  });

  describe('platform accessibility split', () => {
    // Web drops `aria-selected` from `role="button"`, so a web segment has to
    // be a `tab` for the current choice to be announced at all. Asserted on the
    // pure helper so neither platform needs a second render.
    it('gives web a tab that can carry the selected state', () => {
      const props = segmentAccessibilityProps('web', {
        label: '3D Coach',
        selected: true,
        disabled: false,
      });
      expect(props.role).toBe('tab');
      expect(props['aria-selected']).toBe(true);
      expect(props.accessibilityState).toMatchObject({ selected: true });
    });

    it('gives web a tablist for the group', () => {
      expect(segmentGroupAccessibilityProps('web', { label: 'View' })).toMatchObject({
        role: 'tablist',
        'aria-label': 'View',
      });
    });

    it('keeps the native button role VoiceOver and TalkBack already announce', () => {
      const props = segmentAccessibilityProps('ios', {
        label: '3D Coach',
        selected: true,
        disabled: false,
      });
      expect(props.accessibilityRole).toBe('button');
      expect(props.accessibilityLabel).toBe('3D Coach');
      expect(props.role).toBeUndefined();
    });

    it('marks a disabled segment disabled on both platforms', () => {
      expect(
        segmentAccessibilityProps('web', { label: 'Video', selected: false, disabled: true }),
      ).toMatchObject({ 'aria-disabled': true });
      expect(
        segmentAccessibilityProps('android', { label: 'Video', selected: false, disabled: true }),
      ).toMatchObject({ accessibilityState: { disabled: true } });
    });
  });
});
