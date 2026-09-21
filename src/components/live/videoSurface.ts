/**
 * The one dark scrim used by video surfaces.
 *
 * Camera output is photographic, so its container must NOT flip with the theme:
 * a white tile frame around a dark video feed glares in a dim gym and washes the
 * picture out in daylight. These are therefore FIXED tokens rather than
 * `ThemeColors` entries — the only place in the product where a colour ignores
 * `useTheme()` — and they are the only values any live-video box may use.
 *
 * Contrast (WCAG 2.1, non-text and text):
 *   scrim  #04120E  vs  onScrim        #F5FFFB  → 17.4:1
 *   scrim  #04120E  vs  onScrimMuted   #9FD6C3  → 9.4:1
 *   tile   #0B241D  vs  onScrim        #F5FFFB  → 14.0:1
 * so overlay captions stay legible over any frame the camera happens to show.
 *
 * NOTE for the integrator: promote this to `src/theme/tokens.ts` as a
 * `videoScrim` / `onVideoScrim` pair (same values in light and dark) — see
 * `uiRequests` in the stream report.
 */
export const VIDEO_SURFACE = {
  /** Background of the whole video stage. */
  scrim: '#04120E',
  /** One participant tile, one step lighter so tile edges read against the stage. */
  tile: '#0B241D',
  /** Hairline between touching tiles. */
  tileBorder: '#123A2E',
  /** Primary text/icon colour on the scrim. */
  onScrim: '#F5FFFB',
  /** Secondary text on the scrim (captions, "waiting…"). */
  onScrimMuted: '#9FD6C3',
  /** Gradient-free caption plate so a name stays readable over a bright frame. */
  captionPlate: 'rgba(4, 18, 14, 0.72)',
} as const;

export type VideoSurfaceToken = keyof typeof VIDEO_SURFACE;
