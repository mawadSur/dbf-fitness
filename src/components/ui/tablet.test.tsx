/**
 * iPad layouts (2.0.0 keeps the legacy listing's iPad device family).
 *
 * The app is portrait-only and full-screen on iPad, so the widths that matter
 * are the portrait ones: 820pt (11-inch) and 1024pt (13-inch). On both, the
 * readable column must stay a centred 640pt while the backgrounds stay
 * full-bleed, and nothing sized from the window may lay out for more than the
 * column actually holds.
 */
import { screen } from '@testing-library/react-native';
import { Text as RNText } from 'react-native';

import { CallControlsBar } from '../live/CallControlsBar';
import { ExercisePictogram, HERO_FRAME_MAX_SIZE, HERO_MAX_WIDTH } from '../exercises/ExercisePictogram';
import { FixedFooter } from './FixedFooter';
import { CONTENT_MAX_WIDTH, contentColumnWidth, footerColumnWidth } from './layout';
import { ScreenHeader } from './ScreenHeader';
import { ScreenShell } from './ScreenShell';
import {
  flattenStyle,
  INCLUDING_HIDDEN,
  metricsWith,
  mockWindowDimensions,
  renderWithInsets,
} from './testing';

jest.mock('../../features/exercises/photos', () => ({
  exercisePhotos: {},
  getExercisePhotos: () => undefined,
}));

const IPADS = [
  { device: '11-inch iPad', width: 820, height: 1180 },
  { device: '13-inch iPad', width: 1024, height: 1366 },
] as const;

const IPAD_INSETS = { top: 24, bottom: 20 };

function renderOnIpad(ui: React.ReactElement, width: number, height: number) {
  mockWindowDimensions({ width, height, scale: 2 });
  return renderWithInsets(ui, { metrics: metricsWith(IPAD_INSETS, { width, height }) });
}

const styleOf = (testID: string) => flattenStyle(screen.getByTestId(testID, INCLUDING_HIDDEN).props.style);
/** Style of the first host child of `testID` — the capped column inside a full-bleed box. */
const firstChildStyle = (testID: string) =>
  flattenStyle((screen.getByTestId(testID).children[0] as { props: { style?: unknown } }).props.style);

describe.each(IPADS)('$device portrait ($width x $height)', ({ width, height }) => {
  afterEach(() => jest.restoreAllMocks());

  it('caps the scrolling content at a centred 640 column with the tablet gutter inside it', async () => {
    await renderOnIpad(
      <ScreenShell testID="shell" header={<ScreenHeader title="Today" />}>
        <RNText>Body</RNText>
      </ScreenShell>,
      width,
      height,
    );
    const content = flattenStyle(screen.getByTestId('shell-scroll').props.contentContainerStyle);
    expect(content.maxWidth).toBe(CONTENT_MAX_WIDTH);
    expect(content.width).toBe('100%');
    expect(content.alignSelf).toBe('center');
    expect(content.paddingHorizontal).toBe(24);

    const header = styleOf('shell-header');
    expect(header.maxWidth).toBe(CONTENT_MAX_WIDTH);
    expect(header.alignSelf).toBe('center');

    // The background is the shell itself: full-bleed, never capped.
    expect(styleOf('shell').maxWidth).toBeUndefined();
  });

  it('caps a non-scrolling (list) shell the same way', async () => {
    await renderOnIpad(
      <ScreenShell testID="shell" scroll={false}>
        <RNText>List</RNText>
      </ScreenShell>,
      width,
      height,
    );
    const column = firstChildStyle('shell');
    expect(column.maxWidth).toBe(CONTENT_MAX_WIDTH);
    expect(column.alignSelf).toBe('center');
  });

  it('keeps the footer bar full-bleed but its controls in the 640 column', async () => {
    await renderOnIpad(
      <FixedFooter testID="footer">
        <RNText>Save</RNText>
      </FixedFooter>,
      width,
      height,
    );
    expect(styleOf('footer').maxWidth).toBeUndefined();
    const column = firstChildStyle('footer');
    expect(column.maxWidth).toBe(CONTENT_MAX_WIDTH);
    expect(column.alignSelf).toBe('center');
  });

  it('lays the call controls out for the capped footer row, all three abreast', async () => {
    await renderOnIpad(
      <CallControlsBar
        muted={false}
        cameraOff={false}
        onToggleMute={jest.fn()}
        onToggleCamera={jest.fn()}
        onLeave={jest.fn()}
      />,
      width,
      height,
    );
    expect(styleOf('call-controls-row').flexDirection).toBe('row');
    expect(screen.getByTestId('call-controls-leave')).toBeTruthy();
  });

  it('caps the exercise hero and keeps a single frame from filling the column', async () => {
    await renderOnIpad(<ExercisePictogram name="Plank Hold" variant="hero" />, width, height);
    expect(styleOf('exercise-pictogram-hero').maxWidth).toBe(HERO_MAX_WIDTH);
    const cell = styleOf('exercise-pictogram-cell-0');
    expect(cell.maxWidth).toBe(HERO_FRAME_MAX_SIZE);
    expect(cell.aspectRatio).toBe(1);
  });

  it('measures window-derived sizes against the column, not the window', () => {
    expect(contentColumnWidth(width)).toBe(592);
    expect(contentColumnWidth(width, false)).toBe(640);
    expect(footerColumnWidth(width)).toBe(640);
  });
});

describe('column widths on phones (unchanged by the iPad caps)', () => {
  it('is the window minus both 16pt gutters', () => {
    expect(contentColumnWidth(390)).toBe(358);
    expect(contentColumnWidth(360)).toBe(328);
    expect(footerColumnWidth(390)).toBe(358);
  });

  it('survives a zero or non-finite width', () => {
    expect(contentColumnWidth(0)).toBe(0);
    expect(contentColumnWidth(Number.NaN)).toBe(0);
    expect(footerColumnWidth(-1)).toBe(0);
  });
});
